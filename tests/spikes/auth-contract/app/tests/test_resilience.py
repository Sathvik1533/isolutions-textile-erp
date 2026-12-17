"""Outages: Valkey is only a cache (D10); bounded fallbacks; 503 when authorization cannot be established."""
import time

import httpx
import jwt
import psycopg
import pytest
from authsvc import clients as auth_clients
from authsvc import store
from authsvc.config import settings as auth_settings
from coresvc.identity import runtime, views

from .conftest import failing_client, problem


def sid_of(t):
    return jwt.decode(t["access"], options={"verify_signature": False})["sid"]


def test_valkey_down_does_not_block_authoritative_checks(env):
    t = env.tokens()
    env.auth_valkey_down()
    for _ in range(5):
        assert env.api(t["access"]).status_code == 200


def test_valkey_data_loss_is_not_a_logout(env):
    t = env.tokens()
    env.valkey.flushdb()                                    # Valkey restarted without its data
    assert env.api(t["access"]).status_code == 200
    assert env.refresh(t["refresh"]).status_code == 200


def test_valkey_and_auth_service_down_is_503(env):
    t = env.tokens()
    env.auth_valkey_down()
    runtime.auth_http = failing_client("http://auth")
    body = problem(env.api(t["access"]), 503, "AUTH_UNAVAILABLE")
    assert body["retryable"] is True


def test_cold_jwks_and_auth_down_is_503(env):
    t = env.tokens()
    runtime.jwks.clear()
    runtime.auth_http = failing_client("http://auth")
    problem(env.api(t["access"]), 503, "AUTH_UNAVAILABLE")


def test_revoked_while_valkey_down_is_not_resurrected(env):
    t = env.tokens()
    env.auth_valkey_down()                                  # auth cannot reach Valkey; the stale key survives
    assert env.auth.post("/api/v1/auth/logout", json={"refresh": t["refresh"]}).status_code == 204
    assert env.pg("select count(*) from auth.pending_cache_invalidation")[0][0] == 1
    assert env.valkey.exists(f"auth:sess:{sid_of(t)}")
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    env.auth_valkey_up()
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    assert store.replay_invalidations() == 1
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    assert not env.valkey.exists(f"auth:sess:{sid_of(t)}")  # introspection never recreates a revoked session


def test_revoked_session_with_valkey_down_everywhere(env):
    t = env.tokens()
    env.auth.post("/api/v1/auth/logout", json={"refresh": t["refresh"]})
    env.auth_valkey_down()
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")


def test_idle_expiry_during_valkey_outage(env):
    auth_settings.idle_seconds, auth_settings.touch_throttle = 2, 1
    t = env.tokens()
    env.auth_valkey_down()
    time.sleep(2.5)
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    env.auth_valkey_up()
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")  # stays logged out after recovery


def test_login_works_while_valkey_down(env):
    env.auth_valkey_down()
    t = env.tokens()
    assert env.api(t["access"]).status_code == 200


def test_erp_verifier_down_is_503(env):
    auth_clients.verifier.down = True
    body = problem(env.login(), 503, "AUTH_VERIFIER_UNAVAILABLE")
    assert body["retryable"] is True


def test_django_down_during_login_is_503(env):
    auth_clients.core_http = failing_client("http://core")
    problem(env.login(), 503, "AUTH_UNAVAILABLE")


def test_login_rate_limit(env):
    auth_settings.login_limit = 3
    for _ in range(3):
        problem(env.login(password="wrong-password"), 401, "AUTH_INVALID_CREDENTIALS")
    r = env.login()                                          # even the right password is blocked now
    problem(r, 429, "AUTH_RATE_LIMITED")
    assert int(r.headers["Retry-After"]) >= 1


def test_login_rate_limit_without_valkey(env):
    auth_settings.login_limit = 2
    env.auth_valkey_down()
    for _ in range(2):
        env.login(password="wrong-password")
    problem(env.login(), 429, "AUTH_RATE_LIMITED")           # bounded in-process fallback still limits


def test_unexpected_errors_are_sanitized_500(env, monkeypatch):
    t = env.tokens()
    def broken(*a, **k):
        raise RuntimeError("password=hunter2 host=db.internal")
    monkeypatch.setattr(views.ReportList, "get", broken)
    r = problem(env.api(t["access"]), 500, "INTERNAL_ERROR")
    assert "hunter2" not in str(r)
    monkeypatch.setattr(auth_clients.verifier, "verify", broken)
    r2 = env.login()
    problem(r2, 500, "INTERNAL_ERROR")
    assert "hunter2" not in r2.text


def test_request_id_flows_from_client_through_auth_to_django(env):
    r = env.auth.post("/api/v1/auth/login", headers={"X-Request-ID": "trace12345abc"},
                      json={"username": "clerk", "password": "correct-horse-1"})
    assert r.headers["X-Request-ID"] == "trace12345abc"
    assert env.pg("select request_id from auth.audit_event where event = 'login'")[0][0] == "trace12345abc"


def test_warm_cache_cannot_replace_auth(env):
    t = env.tokens()
    assert env.api(t["access"]).status_code == 200
    runtime.auth_http = failing_client("http://auth")
    problem(env.api(t["access"]), 503, "AUTH_UNAVAILABLE")
    problem(env.api(t["access"], "/api/v1/sync-status/"), 503, "AUTH_UNAVAILABLE")


def test_warm_cache_cannot_extend_absolute_limit(env):
    t = env.tokens()
    env.pg("update auth.device_session set created_at = now() - interval '12 hours' returning sid")
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")


def test_warm_cache_cannot_extend_idle_limit(env):
    t = env.tokens()
    env.pg("update auth.device_session set last_activity_at = now() - interval '15 minutes' returning sid")
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")

def test_database_unavailable_fails_closed(env, monkeypatch):
    t = env.tokens()

    def unavailable():
        raise psycopg.OperationalError("unavailable")

    monkeypatch.setattr(store, "db", unavailable)
    problem(env.api(t["access"]), 503, "AUTH_UNAVAILABLE")
    problem(env.refresh(t["refresh"]), 503, "AUTH_UNAVAILABLE")


@pytest.mark.parametrize("body", [None, {"active": "true"}, {"active": True}])
def test_invalid_introspection_fails_closed(env, monkeypatch, body):
    t = env.tokens()
    assert env.api(t["access"]).status_code == 200
    monkeypatch.setattr(runtime, "call_auth", lambda *a, **kw: httpx.Response(200, json=body))
    problem(env.api(t["access"]), 503, "AUTH_UNAVAILABLE")
