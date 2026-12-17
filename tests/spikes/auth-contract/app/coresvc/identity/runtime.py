"""Clients Django uses to reach the auth service and Valkey. Tests swap these; no auth-service code is imported."""
import time

import httpx
import jwt
import redis
from django.conf import settings

from .breaker import CircuitBreaker, CircuitOpen
from .problems import Problem

auth_http: httpx.Client | None = None  # production: httpx.Client(base_url=AUTH_URL, timeout=0.5)
auth_breaker = CircuitBreaker("auth-introspect")
valkey_breaker = CircuitBreaker("valkey")
_valkey: redis.Redis | None = None


def valkey() -> redis.Redis:
    global _valkey
    if _valkey is None:
        _valkey = redis.Redis.from_url(settings.AUTH_CONTRACT["VALKEY_URL"], socket_timeout=0.2,
                                       socket_connect_timeout=0.2)
    return _valkey


def set_valkey_url(url: str) -> None:
    global _valkey
    settings.AUTH_CONTRACT["VALKEY_URL"] = url
    _valkey = None
    valkey_breaker.reset()


def call_auth(method: str, path: str, request_id: str, **kwargs) -> httpx.Response:
    """Bounded call: 0.5 s timeout, no automatic retry, circuit breaker. Failure -> 503 for the user."""
    def call():
        r = auth_http.request(method, path, timeout=0.5, headers={
            "X-Service-Token": settings.AUTH_CONTRACT["SERVICE_TOKEN"], "X-Request-ID": request_id}, **kwargs)
        if r.status_code >= 500:
            raise httpx.HTTPStatusError("auth unavailable", request=r.request, response=r)
        return r
    try:
        return auth_breaker.call(call)
    except (CircuitOpen, httpx.HTTPError):
        raise Problem(503, "AUTH_UNAVAILABLE")


class JwksCache:
    """Public keys from the auth service. Unknown kid triggers at most one refetch per JWKS_MIN_REFETCH seconds."""

    def __init__(self) -> None:
        self.clear()

    def clear(self) -> None:
        self.keys: dict = {}
        self.fetched_at = 0.0
        self.last_attempt = 0.0

    def _refresh(self, request_id: str, required: bool) -> None:
        self.last_attempt = time.monotonic()
        try:
            data = call_auth("GET", "/internal/v1/jwks", request_id).json()
            keys = {}
            for jwk in data.get("keys", []):
                if "d" in jwk or jwk.get("alg") != "EdDSA":  # never accept private material or other algorithms
                    continue
                keys[jwk["kid"]] = jwt.PyJWK(jwk).key
            self.keys, self.fetched_at = keys, time.monotonic()
        except Problem:
            if required:
                raise  # no usable keys at all -> 503
            # keep the previous keys; tokens they signed expire within 5 minutes anyway

    def key_for(self, kid, request_id: str):
        cfg = settings.AUTH_CONTRACT
        now = time.monotonic()
        if not self.keys or now - self.fetched_at > cfg["JWKS_TTL"]:
            self._refresh(request_id, required=not self.keys)
        if kid not in self.keys and time.monotonic() - self.last_attempt > cfg["JWKS_MIN_REFETCH"]:
            self._refresh(request_id, required=False)
        if kid not in self.keys:
            raise Problem(401, "AUTH_TOKEN_INVALID")
        return self.keys[kid]


jwks = JwksCache()
