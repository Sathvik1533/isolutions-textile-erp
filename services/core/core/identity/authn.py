"""Django verifies auth-service access tokens. It never issues, refreshes, or stores tokens (ADR-37).

Every protected request checks:
  1. Authorization header bounds & whitespace + EdDSA signature (JWKS), typ, iss, single-string aud, claims, exp/nbf
  2. Live session state via POST /internal/v1/sessions/introspect (0.5 s timeout, zero retries, circuit breaker)
  3. Live Django identity: active, not deleted, matching credential_epoch, active tenant membership
"""

from __future__ import annotations

import time
import uuid
from typing import Any

import jwt
import psycopg
import psycopg_pool
from django.conf import settings
from django.db import DatabaseError
from rest_framework.authentication import BaseAuthentication
from rest_framework.request import Request

from core.identity import runtime
from core.identity.models import IdentityUser, Membership
from core.problems import Problem, request_id_of

REQUIRED_CLAIMS = ["iss", "aud", "sub", "tid", "sid", "cep", "pep", "iat", "nbf", "exp", "jti"]
MAX_AUTHORIZATION_HEADER_BYTES = 8192
AUTH_DB_ERRORS = (DatabaseError, psycopg.OperationalError, psycopg_pool.PoolTimeout)


def verify_token(raw: str, request_id: str) -> dict[str, Any]:
    cfg = settings.AUTH_CONTRACT
    try:
        header = jwt.get_unverified_header(raw)
    except jwt.PyJWTError:
        raise Problem(401, "AUTH_TOKEN_INVALID") from None
    if header.get("alg") != "EdDSA" or header.get("typ") != "at+jwt":
        raise Problem(401, "AUTH_TOKEN_INVALID")
    kid = header.get("kid")
    if not isinstance(kid, str) or not kid:
        raise Problem(401, "AUTH_TOKEN_INVALID")
    key = runtime.jwks.key_for(kid, request_id)
    try:
        claims = jwt.decode(
            raw,
            key,
            algorithms=["EdDSA"],
            audience=cfg["AUDIENCE"],
            issuer=cfg["ISSUER"],
            leeway=cfg["LEEWAY"],
            options={"require": REQUIRED_CLAIMS, "strict_aud": True},
        )
        if type(claims.get("aud")) is not str or claims["aud"] != cfg["AUDIENCE"]:
            raise ValueError("aud must be a single matching string")
        if not isinstance(claims.get("jti"), str) or not claims["jti"]:
            raise ValueError("invalid jti")
        uuid.UUID(claims["sub"])
        uuid.UUID(claims["tid"])
        uuid.UUID(claims["sid"])
        if any(type(claims[k]) is not int for k in ("cep", "pep", "iat", "nbf", "exp")):
            raise ValueError("invalid numeric claim")
        # Leeway applies ONLY to iat/nbf; exp is a hard ceiling and must never be extended by clock leeway.
        if not 0 < (claims["exp"] - claims["iat"]) <= cfg["ACCESS_TTL"] or time.time() >= claims["exp"]:
            raise ValueError("invalid access lifetime")
    except (jwt.PyJWTError, ValueError, TypeError, OverflowError, AttributeError):
        raise Problem(401, "AUTH_TOKEN_INVALID") from None
    return dict(claims)


def verify_session(claims: dict[str, Any], request_id: str, activity: bool) -> None:
    expected = {"uid": claims["sub"], "tid": claims["tid"], "cep": claims["cep"]}
    response = runtime.call_auth(
        "POST",
        "/internal/v1/sessions/introspect",
        request_id,
        json={**expected, "sid": claims["sid"], "touch": activity},
    )
    if response.status_code != 200:
        raise Problem(503, "AUTH_UNAVAILABLE")
    try:
        body: Any = response.json()
    except ValueError:
        raise Problem(503, "AUTH_UNAVAILABLE") from None
    if not isinstance(body, dict) or type(body.get("active")) is not bool:
        raise Problem(503, "AUTH_UNAVAILABLE")
    if not body["active"]:
        raise Problem(401, "AUTH_SESSION_ENDED")
    if type(body.get("cep")) is not int or not expected.keys() <= body.keys():
        raise Problem(503, "AUTH_UNAVAILABLE")
    if any(body[k] != value for k, value in expected.items()):
        raise Problem(401, "AUTH_SESSION_ENDED")


class AuthServiceJWTAuthentication(BaseAuthentication):
    def authenticate_header(self, request: Request) -> str:
        return 'Bearer realm="api"'

    def authenticate(self, request: Request) -> tuple[IdentityUser, dict[str, Any]] | None:
        header = request.META.get("HTTP_AUTHORIZATION", "")
        if not header:
            return None
        if (
            not isinstance(header, str)
            or len(header.encode("utf-8", errors="replace")) > MAX_AUTHORIZATION_HEADER_BYTES
        ):
            raise Problem(401, "AUTH_TOKEN_INVALID")
        scheme, sep, raw = header.partition(" ")
        if scheme.lower() != "bearer" or not sep or not raw or any(ch.isspace() for ch in raw):
            raise Problem(401, "AUTH_TOKEN_INVALID")

        rid = request_id_of(request)
        claims = verify_token(raw, rid)
        view = (getattr(request, "parser_context", None) or {}).get("view")
        activity = not getattr(view, "background", False)
        verify_session(claims, rid, activity)

        try:
            user = IdentityUser.objects.filter(pk=claims["sub"], is_active=True, is_deleted=False).first()
            if user is None or user.credential_epoch != claims["cep"]:
                raise Problem(401, "AUTH_SESSION_ENDED")
            if not Membership.objects.filter(user=user, tenant_id=claims["tid"], is_active=True).exists():
                raise Problem(401, "AUTH_SESSION_ENDED")
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None

        tenant_uuid = uuid.UUID(claims["tid"])
        request.tenant_id = tenant_uuid
        raw_request = getattr(request, "_request", None)
        if raw_request is not None:
            raw_request._identity_permission_epoch = user.permission_epoch
        return user, claims
