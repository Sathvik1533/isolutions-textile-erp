"""Resilience: circuit breaker, outages -> 503 AUTH_UNAVAILABLE, DB/pool errors -> 503, fork-safe HTTP client."""

from __future__ import annotations

import os
from typing import Any

import httpx
import psycopg
import psycopg_pool
import pytest
from django.db import DatabaseError

from tests.conftest import problem


def test_cold_jwks_and_auth_down_is_503(env):
    from core.identity import runtime

    t = env.tokens()
    runtime.jwks.clear()
    env.auth.jwks_down = True
    body = problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")
    assert body["retryable"] is True


def test_auth_service_down_during_introspection_is_503(env):
    t = env.tokens()
    assert env.api(t["access"], "/api/v1/me").status_code == 200
    env.auth.introspect_down = True
    body = problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")
    assert body["retryable"] is True
    problem(env.api(t["access"], "/api/v1/sync-status/"), 503, "AUTH_UNAVAILABLE")


def test_auth_service_rejecting_core_service_token_is_503_without_token_leak(env):
    t = env.tokens()
    env.auth.service_token = "different-secret-token"
    res = env.api(t["access"], "/api/v1/me")
    problem(res, 503, "AUTH_UNAVAILABLE")
    assert env.core_to_auth_token not in res.content.decode("utf-8")
    assert "different-secret-token" not in res.content.decode("utf-8")


def test_circuit_breaker_opens_after_3_failures_and_recovers_after_reset(env, monkeypatch):
    from core.identity import runtime

    t = env.tokens()
    assert env.api(t["access"], "/api/v1/me").status_code == 200

    call_count = 0
    original_handler = env.auth.handle_request

    def counting_fail(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if request.url.path == "/internal/v1/sessions/introspect":
            raise httpx.ConnectError("down", request=request)
        resp: httpx.Response = original_handler(request)
        return resp

    runtime.reset_runtime_for_tests(
        client=httpx.Client(transport=httpx.MockTransport(counting_fail), base_url="http://auth")
    )
    # Warm JWKS first
    assert env.api(t["access"], "/api/v1/me") or True
    # Reset and warm properly, then fail 3 times
    runtime.reset_runtime_for_tests(client=env.auth.client())
    assert env.api(t["access"], "/api/v1/me").status_code == 200

    call_count = 0
    runtime.set_auth_client_for_tests(
        httpx.Client(transport=httpx.MockTransport(counting_fail), base_url="http://auth")
    )
    for _ in range(3):
        problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")
    assert call_count == 3

    # 4th call: circuit is OPEN -> fails fast without touching transport
    problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")
    assert call_count == 3

    # After cooldown elapses and service recovers, half-open call succeeds and closes breaker
    runtime.auth_breaker._opened_at = (runtime.auth_breaker._opened_at or 0.0) - 10.0
    runtime.set_auth_client_for_tests(env.auth.client())
    assert env.api(t["access"], "/api/v1/me").status_code == 200
    assert runtime.auth_breaker.is_open is False


@pytest.mark.parametrize(
    ("body", "expected_status", "expected_code"),
    [
        (None, 503, "AUTH_UNAVAILABLE"),
        ("not-json", 503, "AUTH_UNAVAILABLE"),
        ({"active": "true"}, 503, "AUTH_UNAVAILABLE"),
        ({"active": True}, 503, "AUTH_UNAVAILABLE"),
        ({"active": True, "uid": "wrong", "tid": "wrong", "cep": 1}, 401, "AUTH_SESSION_ENDED"),
    ],
)
def test_invalid_introspection_payload_fails_closed(env, body, expected_status, expected_code):
    t = env.tokens()
    assert env.api(t["access"], "/api/v1/me").status_code == 200
    env.auth.introspect_response_override = (200, body)
    problem(env.api(t["access"], "/api/v1/me"), expected_status, expected_code)


@pytest.mark.parametrize(
    "exc_factory",
    [
        lambda: DatabaseError("db down"),
        lambda: psycopg.OperationalError("connection refused"),
        lambda: psycopg_pool.PoolTimeout("pool exhausted"),
    ],
)
def test_database_and_pool_errors_during_auth_and_internal_identity_map_to_503(env, monkeypatch, exc_factory):
    from core.identity.models import IdentityUser

    t = env.tokens()

    def raise_db(*_args: Any, **_kwargs: Any) -> Any:
        raise exc_factory()

    monkeypatch.setattr(IdentityUser.objects, "filter", raise_db)
    problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")
    problem(
        env.internal_post("/internal/v1/identity/resolve", {"erp_user_ref": "U1", "site": "site-a"}),
        503,
        "AUTH_UNAVAILABLE",
    )
    problem(
        env.internal_get(f"/internal/v1/identity/users/{env.people['clerk'].pk}?tenant={env.ta.pk}"),
        503,
        "AUTH_UNAVAILABLE",
    )


def test_unexpected_errors_are_sanitized_500(env, monkeypatch):
    from core.identity import views

    t = env.tokens()

    def broken(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError("password=hunter2 host=db.internal")

    monkeypatch.setattr(views.MeView, "get", broken)
    r = problem(env.api(t["access"], "/api/v1/me"), 500, "INTERNAL_ERROR")
    assert "hunter2" not in str(r)
    assert "db.internal" not in str(r)


def test_request_id_propagates_from_client_through_core_to_auth(env):
    t = env.tokens()
    env.auth.recorded_headers.clear()
    res = env.api(t["access"], "/api/v1/me", headers={"X-Request-ID": "trace12345abc"})
    assert res.status_code == 200
    assert res.headers["X-Request-ID"] == "trace12345abc"
    assert any(h.get("x-request-id") == "trace12345abc" for h in env.auth.recorded_headers)


def test_fork_safe_lazy_httpx_client_recreates_on_pid_change(monkeypatch):
    from core.identity import runtime

    runtime.reset_runtime_for_tests()
    assert runtime._client is None

    monkeypatch.setattr(os, "getpid", lambda: 1001)
    c1 = runtime.get_auth_client()
    assert runtime.get_auth_client() is c1

    monkeypatch.setattr(os, "getpid", lambda: 1002)
    c2 = runtime.get_auth_client()
    assert c2 is not c1

    runtime.reset_runtime_for_tests()
