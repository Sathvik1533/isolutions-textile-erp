"""Fork-safe HTTP client, circuit breaker, and EdDSA-only JWKS cache for calling services/auth."""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from django.conf import settings

from core.identity.breaker import CircuitBreaker, CircuitOpen
from core.problems import Problem

AUTH_HTTP_TIMEOUT_SECONDS = 0.5
log = logging.getLogger("core.auth_client")

_client_lock = threading.Lock()
_client: httpx.Client | None = None
_client_pid: int | None = None
_test_client_override: httpx.Client | None = None

auth_breaker = CircuitBreaker("auth-introspect", failures=3, reset_after=5.0)


def get_auth_client() -> httpx.Client:
    """Return a lazily initialized, per-PID httpx.Client (fork-safe under gunicorn preload_app)."""
    if _test_client_override is not None:
        return _test_client_override
    global _client, _client_pid
    pid = os.getpid()
    with _client_lock:
        if _client is None or _client_pid != pid:
            base_url = getattr(settings, "AUTH_BASE_URL", "http://auth:8000")
            _client = httpx.Client(base_url=base_url, timeout=AUTH_HTTP_TIMEOUT_SECONDS)
            _client_pid = pid
        return _client


def set_auth_client_for_tests(client: httpx.Client | None) -> None:
    global _test_client_override
    _test_client_override = client


def reset_runtime_for_tests(*, client: httpx.Client | None = None) -> None:
    global _client, _client_pid, _test_client_override
    with _client_lock:
        if _client is not None:
            _client.close()
        _client = None
        _client_pid = None
    _test_client_override = client
    auth_breaker.reset()
    jwks.clear()


def call_auth(method: str, path: str, request_id: str, **kwargs: Any) -> httpx.Response:
    """Bounded call: 0.5 s timeout, zero automatic retries, circuit breaker. Failure -> 503 AUTH_UNAVAILABLE."""

    def _do_call() -> httpx.Response:
        client = get_auth_client()
        token = getattr(settings, "SERVICE_TOKEN_FROM_CORE", "")
        response = client.request(
            method,
            path,
            timeout=AUTH_HTTP_TIMEOUT_SECONDS,
            headers={
                "X-Service-Token": token,
                "X-Request-ID": request_id,
            },
            **kwargs,
        )
        if response.status_code >= 500 or response.status_code in (401, 403):
            log.warning(
                "auth service rejected or errored",
                extra={"status": response.status_code, "path": path, "request_id": request_id},
            )
            raise httpx.HTTPStatusError("auth unavailable", request=response.request, response=response)
        return response

    try:
        return auth_breaker.call(_do_call)
    except (CircuitOpen, httpx.HTTPError, httpx.InvalidURL) as exc:
        log.warning(
            "auth service call failed",
            extra={"error": type(exc).__name__, "path": path, "request_id": request_id},
        )
        raise Problem(503, "AUTH_UNAVAILABLE") from None


class JwksCache:
    """Public Ed25519 keys from services/auth. Unknown kid triggers at most one refetch per JWKS_MIN_REFETCH."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.keys: dict[str, Ed25519PublicKey] = {}
        self.fetched_at: float = 0.0
        self.last_attempt: float = 0.0

    def clear(self) -> None:
        self.keys = {}
        self.fetched_at = 0.0
        self.last_attempt = 0.0

    def _refresh(self, request_id: str) -> None:
        self.last_attempt = time.monotonic()
        response = call_auth("GET", "/internal/v1/jwks", request_id)
        if response.status_code != 200:
            raise Problem(503, "AUTH_UNAVAILABLE")
        try:
            payload: Any = response.json()
            if not isinstance(payload, dict) or not isinstance(payload.get("keys"), list):
                raise ValueError("malformed jwks payload")
            keys: dict[str, Ed25519PublicKey] = {}
            for jwk in payload["keys"]:
                if not isinstance(jwk, dict):
                    raise ValueError("invalid jwk entry")
                kid = jwk.get("kid")
                if (
                    not isinstance(kid, str)
                    or not kid
                    or kid in keys
                    or "d" in jwk
                    or jwk.get("alg") != "EdDSA"
                    or jwk.get("kty") != "OKP"
                    or jwk.get("crv") != "Ed25519"
                    or jwk.get("use") != "sig"
                ):
                    raise ValueError("invalid signing key")
                key = jwt.PyJWK(jwk).key
                if not isinstance(key, Ed25519PublicKey):
                    raise TypeError("unexpected key type")
                keys[kid] = key
            if not keys:
                raise ValueError("no signing keys")
        except (ValueError, KeyError, TypeError, AttributeError, jwt.PyJWTError):
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        self.keys = keys
        self.fetched_at = self.last_attempt

    def key_for(self, kid: str, request_id: str) -> Ed25519PublicKey:
        cfg = settings.AUTH_CONTRACT
        # Serialize publication so a slow older response cannot restore retired keys or extend expired cache.
        with self._lock:
            now = time.monotonic()
            expired = not self.keys or (now - self.fetched_at) >= cfg["JWKS_TTL"]
            unknown_refetch = kid not in self.keys and (now - self.last_attempt) >= cfg["JWKS_MIN_REFETCH"]
            if expired or unknown_refetch:
                self._refresh(request_id)
            if kid not in self.keys:
                raise Problem(401, "AUTH_TOKEN_INVALID")
            return self.keys[kid]


jwks = JwksCache()
