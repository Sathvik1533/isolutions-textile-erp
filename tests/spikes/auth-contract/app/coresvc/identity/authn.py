"""Django verifies auth-service access tokens. It never issues, refreshes or stores tokens (ADR-37).

Every protected request:
  1. signature (EdDSA public key by kid), iss, aud, exp/nbf, required claims
  2. session still alive: auth service checks PostgreSQL and records throttled foreground activity
  3. Django's own identity: user active, not deleted, credential epoch matches, tenant membership active
"""
import time
import uuid

import jwt
from django.conf import settings
from rest_framework.authentication import BaseAuthentication

from . import runtime
from .models import IdentityUser, Membership
from .problems import Problem, request_id_of

REQUIRED_CLAIMS = ["iss", "aud", "sub", "tid", "sid", "cep", "pep", "iat", "nbf", "exp", "jti"]


def verify_token(raw: str, request_id: str) -> dict:
    cfg = settings.AUTH_CONTRACT
    try:
        header = jwt.get_unverified_header(raw)
    except jwt.PyJWTError:
        raise Problem(401, "AUTH_TOKEN_INVALID")
    if header.get("alg") != "EdDSA" or header.get("typ") != "at+jwt":  # blocks alg=none and HS256 confusion
        raise Problem(401, "AUTH_TOKEN_INVALID")
    kid = header.get("kid")
    if not isinstance(kid, str) or not kid:
        raise Problem(401, "AUTH_TOKEN_INVALID")
    key = runtime.jwks.key_for(kid, request_id)
    try:
        claims = jwt.decode(raw, key, algorithms=["EdDSA"], audience=cfg["AUDIENCE"], issuer=cfg["ISSUER"],
                            leeway=cfg["LEEWAY"], options={"require": REQUIRED_CLAIMS, "strict_aud": True})
        uuid.UUID(claims["sub"]), uuid.UUID(claims["tid"]), uuid.UUID(claims["sid"])
        if any(type(claims[k]) is not int for k in ("cep", "pep", "iat", "nbf", "exp")):
            raise ValueError("invalid numeric claim")
        if not 0 < claims["exp"] - claims["iat"] <= cfg["ACCESS_TTL"] or time.time() >= claims["exp"]:
            raise ValueError("invalid access lifetime")
    except (jwt.PyJWTError, ValueError, TypeError, OverflowError, AttributeError):
        raise Problem(401, "AUTH_TOKEN_INVALID")
    return claims


def verify_session(claims: dict, request_id: str, activity: bool) -> None:
    expected = {"uid": claims["sub"], "tid": claims["tid"], "cep": claims["cep"]}
    response = runtime.call_auth("POST", "/internal/v1/sessions/introspect", request_id,
                                 json={**expected, "sid": claims["sid"], "touch": activity})
    if response.status_code != 200:
        raise Problem(503, "AUTH_UNAVAILABLE")
    try:
        body = response.json()
    except ValueError:
        raise Problem(503, "AUTH_UNAVAILABLE")
    if not isinstance(body, dict) or type(body.get("active")) is not bool:
        raise Problem(503, "AUTH_UNAVAILABLE")
    if not body["active"]:
        raise Problem(401, "AUTH_SESSION_ENDED")
    if type(body.get("cep")) is not int or not expected.keys() <= body.keys():
        raise Problem(503, "AUTH_UNAVAILABLE")
    if any(body[k] != value for k, value in expected.items()):
        raise Problem(401, "AUTH_SESSION_ENDED")


class AuthServiceJWTAuthentication(BaseAuthentication):
    def authenticate_header(self, request) -> str:
        return 'Bearer realm="api"'  # makes DRF answer 401 (not 403) for missing credentials

    def authenticate(self, request):
        header = request.META.get("HTTP_AUTHORIZATION", "")
        if not header:
            return None
        scheme, _, raw = header.partition(" ")
        if scheme.lower() != "bearer" or not raw.strip():
            raise Problem(401, "AUTH_TOKEN_INVALID")
        rid = request_id_of(request)
        claims = verify_token(raw.strip(), rid)
        view = (request.parser_context or {}).get("view")
        activity = not getattr(view, "background", False)
        verify_session(claims, rid, activity)
        user = IdentityUser.objects.filter(pk=claims["sub"], is_active=True, is_deleted=False).first()
        if user is None or user.credential_epoch != claims["cep"]:
            raise Problem(401, "AUTH_SESSION_ENDED")
        if not Membership.objects.filter(user=user, tenant_id=claims["tid"], is_active=True).exists():
            raise Problem(401, "AUTH_SESSION_ENDED")
        request.tenant_id = uuid.UUID(claims["tid"])  # tenant comes from the verified token, never a client header
        return user, claims
