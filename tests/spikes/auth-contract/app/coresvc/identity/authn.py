"""Django verifies auth-service access tokens. It never issues, refreshes or stores tokens (ADR-37).

Every protected request:
  1. signature (EdDSA public key by kid), iss, aud, exp/nbf, required claims
  2. session still alive: Valkey cache, or the auth service (PostgreSQL) when Valkey is down or misses
  3. Django's own identity: user active, not deleted, credential epoch matches, tenant membership active
  4. throttled activity touch (skipped for background requests)
"""
import time
import uuid

import jwt
import redis
from django.conf import settings
from rest_framework.authentication import BaseAuthentication

from . import runtime
from .breaker import CircuitOpen
from .models import IdentityUser, Membership
from .problems import Problem, request_id_of

REQUIRED_CLAIMS = ["iss", "aud", "sub", "tid", "sid", "cep", "pep", "iat", "nbf", "exp", "jti"]

# Extend the TTL only if the key exists (atomic): an expired or revoked session can never be recreated here.
TOUCH_SCRIPT = """
if redis.call('exists', KEYS[1]) == 1 then
  redis.call('hset', KEYS[1], 'last', ARGV[1])
  redis.call('expire', KEYS[1], ARGV[2])
  return 1
end
return 0
"""


def verify_token(raw: str, request_id: str) -> dict:
    cfg = settings.AUTH_CONTRACT
    try:
        header = jwt.get_unverified_header(raw)
    except jwt.PyJWTError:
        raise Problem(401, "AUTH_TOKEN_INVALID")
    if header.get("alg") != "EdDSA" or header.get("typ") != "at+jwt":  # blocks alg=none and HS256 confusion
        raise Problem(401, "AUTH_TOKEN_INVALID")
    key = runtime.jwks.key_for(header.get("kid"), request_id)
    try:
        claims = jwt.decode(raw, key, algorithms=["EdDSA"], audience=cfg["AUDIENCE"], issuer=cfg["ISSUER"],
                            leeway=cfg["LEEWAY"], options={"require": REQUIRED_CLAIMS, "strict_aud": True})
        uuid.UUID(claims["sub"]), uuid.UUID(claims["tid"]), uuid.UUID(claims["sid"])
        if not isinstance(claims["cep"], int) or not isinstance(claims["pep"], int):
            raise ValueError("epoch type")
    except (jwt.PyJWTError, ValueError, TypeError, AttributeError):
        raise Problem(401, "AUTH_TOKEN_INVALID")
    return claims


class SessionCheck:
    def __init__(self, claims: dict, request_id: str) -> None:
        self.claims, self.request_id = claims, request_id
        self.key = f"auth:sess:{claims['sid']}"
        self.cached: dict | None = None

    def verify(self, activity: bool) -> None:
        c = self.claims
        try:
            raw = runtime.valkey_breaker.call(lambda: runtime.valkey().hgetall(self.key))
        except (CircuitOpen, redis.RedisError):
            raw = None  # Valkey down: use the authoritative fallback
        if raw:
            data = {k.decode(): v.decode() for k, v in raw.items()}
            if data.get("uid") != c["sub"] or int(data.get("cep", -1)) != c["cep"]:
                raise Problem(401, "AUTH_SESSION_ENDED")
            self.cached = data
            return
        # Cache miss is not a logout (D10): ask the auth service, which reads PostgreSQL.
        r = runtime.call_auth("POST", "/internal/v1/sessions/introspect", self.request_id,
                              json={"sid": c["sid"], "uid": c["sub"], "touch": activity})
        body = r.json() if r.status_code == 200 else {"active": False}
        if r.status_code == 401:  # our service credential was rejected: configuration fault, fail closed
            raise Problem(503, "AUTH_UNAVAILABLE")
        if not body.get("active") or body.get("uid") != c["sub"] or body.get("cep") != c["cep"]:
            raise Problem(401, "AUTH_SESSION_ENDED")

    def touch(self) -> None:
        """At most one write per session per throttle period; best effort (failure only shortens the session)."""
        if self.cached is None:
            return
        idle, throttle = int(self.cached["idle"]), int(self.cached["throttle"])
        try:
            ttl = runtime.valkey_breaker.call(lambda: runtime.valkey().ttl(self.key))
            if 0 < ttl < idle - throttle:
                runtime.valkey_breaker.call(
                    lambda: runtime.valkey().eval(TOUCH_SCRIPT, 1, self.key, int(time.time()), idle))
        except (CircuitOpen, redis.RedisError):
            pass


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
        session = SessionCheck(claims, rid)
        session.verify(activity)
        user = IdentityUser.objects.filter(pk=claims["sub"], is_active=True, is_deleted=False).first()
        if user is None or user.credential_epoch != claims["cep"]:
            raise Problem(401, "AUTH_SESSION_ENDED")
        if not Membership.objects.filter(user=user, tenant_id=claims["tid"], is_active=True).exists():
            raise Problem(401, "AUTH_SESSION_ENDED")
        if activity:
            session.touch()
        request.tenant_id = uuid.UUID(claims["tid"])  # tenant comes from the verified token, never a client header
        return user, claims
