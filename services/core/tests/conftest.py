"""Shared test fixtures for core identity, JWT verifier, permissions, and resilience tests."""

from __future__ import annotations

import secrets
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from django.test import override_settings
from django.test.client import Client

from tests.auth_harness import FakeAuthServer


def problem(response: Any, status: int, code: str) -> dict[str, Any]:
    """Assert RFC 9457 problem+json contract and ensure zero internal leakage."""
    assert response.status_code == status, (response.status_code, response.content)
    content_type = response.headers.get("Content-Type", "")
    assert content_type.startswith("application/problem+json"), content_type
    body = response.json()
    assert body["code"] == code and body["status"] == status
    assert body["request_id"]
    assert response.headers.get("X-Request-ID") == body["request_id"]
    raw_text = response.content.decode("utf-8", errors="replace")
    assert "Traceback" not in raw_text
    assert "psycopg" not in raw_text
    assert "select " not in raw_text.lower()
    return dict(body)


@pytest.fixture
def env(transactional_db: Any, settings: Any) -> Iterator[SimpleNamespace]:
    from core.identity import runtime
    from core.identity.models import Grant, IdentityUser, Membership, Tenant

    core_to_auth_token = f"core-to-auth-{secrets.token_hex(8)}"
    auth_to_core_token = f"auth-to-core-{secrets.token_hex(8)}"
    settings.SERVICE_TOKEN_FROM_CORE = core_to_auth_token
    settings.SERVICE_TOKEN_FROM_AUTH = auth_to_core_token

    fake_auth = FakeAuthServer(service_token=core_to_auth_token)
    runtime.reset_runtime_for_tests(client=fake_auth.client())

    ta = Tenant.objects.create(site="site-a", name="Tenant A")
    tb = Tenant.objects.create(site="site-b", name="Tenant B")

    people: dict[str, IdentityUser] = {}
    for username, ref, tenant, grant in [
        ("clerk", "U1", ta, True),
        ("viewer", "U2", ta, False),
        ("other", "U9", tb, True),
    ]:
        user = IdentityUser.objects.create(site=tenant.site, erp_user_ref=ref, display_name=username)
        Membership.objects.create(user=user, tenant=tenant)
        if grant:
            Grant.objects.create(user=user, tenant=tenant, permission="reports.view")
        people[username] = user

    test_client = Client()

    def tokens(username: str = "clerk") -> dict[str, Any]:
        u = people[username]
        u.refresh_from_db()
        tid = str(ta.pk if u.site == "site-a" else tb.pk)
        return fake_auth.create_session(str(u.pk), tid, cep=u.credential_epoch, pep=u.permission_epoch)

    def api(
        access: str,
        path: str = "/api/v1/test-grants/",
        headers: dict[str, str] | None = None,
        method: str = "get",
    ) -> Any:
        req_headers = {"Authorization": f"Bearer {access}", **(headers or {})}
        return getattr(test_client, method)(path, headers=req_headers)

    def mint(username: str = "clerk", kid: str | None = None, **overrides: Any) -> str:
        u = people[username]
        tid = str(ta.pk if u.site == "site-a" else tb.pk)
        return fake_auth.mint_token(str(u.pk), tid, kid=kid, **overrides)

    def internal_post(path: str, payload: dict[str, Any], headers: dict[str, str] | None = None) -> Any:
        req_headers = {"X-Service-Token": auth_to_core_token, **(headers or {})}
        return test_client.post(path, data=payload, content_type="application/json", headers=req_headers)

    def internal_get(path: str, headers: dict[str, str] | None = None) -> Any:
        req_headers = {"X-Service-Token": auth_to_core_token, **(headers or {})}
        return test_client.get(path, headers=req_headers)

    def failing_auth_client() -> httpx.Client:
        def boom(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("auth service down", request=request)

        return httpx.Client(transport=httpx.MockTransport(boom), base_url="http://auth")

    with override_settings(ROOT_URLCONF="tests.urls_auth"):
        yield SimpleNamespace(
            client=test_client,
            auth=fake_auth,
            tokens=tokens,
            api=api,
            mint=mint,
            internal_post=internal_post,
            internal_get=internal_get,
            failing_auth_client=failing_auth_client,
            people=people,
            ta=ta,
            tb=tb,
            core_to_auth_token=core_to_auth_token,
            auth_to_core_token=auth_to_core_token,
        )

    runtime.reset_runtime_for_tests()
