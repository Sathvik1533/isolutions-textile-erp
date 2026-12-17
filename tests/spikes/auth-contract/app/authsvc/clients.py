"""Outbound calls from the auth service: ERP credential verifier (mock) and Django identity contract (HTTP)."""
import hmac

import httpx

from .breaker import CircuitBreaker, CircuitOpen
from .config import settings
from .problems import Problem


class VerifierUnavailable(Exception):
    pass


class MockErpVerifier:
    """Dev-only stand-in for the Desktop ERP verifier reached through the connector relay.
    Passwords exist only here (as the ERP would hold them); the cloud never stores them."""

    def __init__(self) -> None:
        self.users: dict[str, tuple[str, str, str]] = {}  # username -> (password, erp_user_ref, site)
        self.down = False

    def verify(self, username: str, password: str) -> dict | None:
        if self.down:
            raise VerifierUnavailable()
        entry = self.users.get(username.lower())
        expected = entry[0] if entry else "x" * len(password or "x")  # same work whether or not the user exists
        if not hmac.compare_digest(expected.encode(), (password or "").encode()) or entry is None:
            return None
        return {"erp_user_ref": entry[1], "site": entry[2]}


verifier = MockErpVerifier()
core_breaker = CircuitBreaker("core")
core_http: httpx.Client | None = None  # tests inject a client; production: httpx.Client(base_url=..., timeout=0.5)


def _core(method: str, path: str, request_id: str, **kwargs) -> httpx.Response:
    def call():
        r = core_http.request(method, path, headers={"X-Service-Token": settings.service_token,
                                                    "X-Request-ID": request_id}, timeout=0.5, **kwargs)
        if r.status_code >= 500:
            raise httpx.HTTPStatusError("core unavailable", request=r.request, response=r)
        return r
    try:
        return core_breaker.call(call)
    except (CircuitOpen, httpx.HTTPError):
        raise Problem(503, "AUTH_UNAVAILABLE")


def resolve_identity(erp_user_ref: str, site: str, request_id: str) -> dict | None:
    r = _core("POST", "/internal/v1/identity/resolve", request_id, json={"erp_user_ref": erp_user_ref, "site": site})
    return r.json() if r.status_code == 200 else None


def identity_state(user_id, tenant_id, request_id: str) -> dict:
    r = _core("GET", f"/internal/v1/identity/users/{user_id}", request_id, params={"tenant": str(tenant_id)})
    return r.json() if r.status_code == 200 else {"active": False}
