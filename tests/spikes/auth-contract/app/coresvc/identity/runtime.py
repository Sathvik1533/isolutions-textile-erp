"""Clients Django uses to reach the auth service. Tests swap these; no auth-service code is imported."""
import threading
import time

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from django.conf import settings

from .breaker import CircuitBreaker, CircuitOpen
from .problems import Problem

auth_http: httpx.Client | None = None  # production: httpx.Client(base_url=AUTH_URL, timeout=0.5)
auth_breaker = CircuitBreaker("auth-introspect")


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
        self._lock = threading.Lock()
        self.clear()

    def clear(self) -> None:
        self.keys: dict = {}
        self.fetched_at = 0.0
        self.last_attempt = 0.0

    def _refresh(self, request_id: str) -> None:
        self.last_attempt = time.monotonic()
        response = call_auth("GET", "/internal/v1/jwks", request_id)
        if response.status_code != 200:
            raise Problem(503, "AUTH_UNAVAILABLE")
        try:
            keys = {}
            for jwk in response.json()["keys"]:
                kid = jwk["kid"]
                if (not isinstance(kid, str) or not kid or kid in keys or "d" in jwk
                        or jwk["alg"] != "EdDSA" or jwk["kty"] != "OKP"
                        or jwk["crv"] != "Ed25519" or jwk["use"] != "sig"):
                    raise ValueError("invalid signing key")
                key = jwt.PyJWK(jwk).key
                if not isinstance(key, Ed25519PublicKey):
                    raise TypeError("unexpected key type")
                keys[kid] = key
            if not keys:
                raise ValueError("no signing keys")
        except (ValueError, KeyError, TypeError, AttributeError, jwt.PyJWTError):
            raise Problem(503, "AUTH_UNAVAILABLE")
        self.keys, self.fetched_at = keys, self.last_attempt

    def key_for(self, kid: str, request_id: str):
        cfg = settings.AUTH_CONTRACT
        # Serialize publication so a slow older response cannot restore retired keys.
        with self._lock:
            now = time.monotonic()
            if (not self.keys or now - self.fetched_at >= cfg["JWKS_TTL"]
                    or (kid not in self.keys and now - self.last_attempt >= cfg["JWKS_MIN_REFETCH"])):
                self._refresh(request_id)
            if kid not in self.keys:
                raise Problem(401, "AUTH_TOKEN_INVALID")
            return self.keys[kid]


jwks = JwksCache()
