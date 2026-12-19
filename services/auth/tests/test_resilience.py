"""Outages & resilience: Valkey is only a cache, PG/Core/Verifier outages fail closed with 503."""

from __future__ import annotations

from unittest import mock

import jwt
import pytest
from sqlalchemy.exc import OperationalError

from authsvc.verifier import VerifierUnavailable
from tests.conftest import AuthHarness, assert_problem

pytestmark = pytest.mark.anyio


async def test_valkey_down_does_not_block_login_or_introspection(auth_harness: AuthHarness) -> None:
    await auth_harness.valkey_down()
    t = await auth_harness.tokens()
    for _ in range(5):
        assert (await auth_harness.introspect(t["access"])).json()["active"] is True


async def test_valkey_data_loss_is_not_a_logout(auth_harness: AuthHarness) -> None:
    t = await auth_harness.tokens()
    await auth_harness.valkey.flushdb()
    assert (await auth_harness.introspect(t["access"])).json()["active"] is True
    assert (await auth_harness.refresh(t["refresh"])).status_code == 200


async def test_revoked_while_valkey_down_is_not_resurrected_and_replays_on_recovery(
    auth_harness: AuthHarness,
) -> None:
    t = await auth_harness.tokens()
    sid = jwt.decode(t["access"], options={"verify_signature": False})["sid"]
    assert await auth_harness.valkey.exists(f"auth:sess:{sid}")

    await auth_harness.valkey_down()
    assert (await auth_harness.client.post("/api/v1/auth/logout", json={"refresh": t["refresh"]})).status_code == 204
    assert auth_harness.pg("SELECT count(*) FROM authsvc.pending_cache_invalidation") == [(1,)]
    assert await auth_harness.valkey.exists(f"auth:sess:{sid}")

    assert_problem(await auth_harness.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert (await auth_harness.introspect(t["access"])).json() == {"active": False}

    await auth_harness.valkey_up()
    assert (await auth_harness.introspect(t["access"])).json() == {"active": False}
    assert await auth_harness.app.state.store.replay_invalidations() == 1
    assert auth_harness.pg("SELECT count(*) FROM authsvc.pending_cache_invalidation") == [(0,)]
    assert not await auth_harness.valkey.exists(f"auth:sess:{sid}")


async def test_warm_cache_cannot_override_pg_revocation_idle_or_absolute_expiry(
    auth_harness: AuthHarness,
) -> None:
    t = await auth_harness.tokens()
    sid = jwt.decode(t["access"], options={"verify_signature": False})["sid"]
    assert await auth_harness.valkey.exists(f"auth:sess:{sid}")

    # 12h absolute limit reached in PG even while Valkey key is warm
    auth_harness.pg("UPDATE authsvc.device_session SET created_at = now() - interval '12 hours'")
    assert (await auth_harness.introspect(t["access"])).json() == {"active": False}

    # 15m idle limit reached in PG even while Valkey key is warm
    t2 = await auth_harness.tokens()
    sid2 = jwt.decode(t2["access"], options={"verify_signature": False})["sid"]
    assert await auth_harness.valkey.exists(f"auth:sess:{sid2}")
    auth_harness.pg(
        "UPDATE authsvc.device_session SET last_activity_at = now() - interval '15 minutes' WHERE sid = %s", (sid2,)
    )
    assert (await auth_harness.introspect(t2["access"])).json() == {"active": False}


async def test_erp_verifier_down_or_timeout_is_503(auth_harness: AuthHarness) -> None:
    auth_harness.verifier.down = True
    body = assert_problem(await auth_harness.login(), 503, "AUTH_VERIFIER_UNAVAILABLE")
    assert body["retryable"] is True

    auth_harness.verifier.down = False
    with mock.patch.object(auth_harness.verifier, "verify", side_effect=VerifierUnavailable("timeout")):
        body2 = assert_problem(await auth_harness.login(), 503, "AUTH_VERIFIER_UNAVAILABLE")
        assert body2["retryable"] is True


async def test_core_down_or_rejected_service_token_or_bad_json_is_503(auth_harness: AuthHarness) -> None:
    t = await auth_harness.tokens()

    # Core unreachable during login -> 503 AUTH_UNAVAILABLE
    auth_harness.core_dir.down = True
    assert_problem(await auth_harness.login(), 503, "AUTH_UNAVAILABLE")

    # Core down during refresh -> 503 AUTH_UNAVAILABLE
    assert_problem(await auth_harness.refresh(t["refresh"]), 503, "AUTH_UNAVAILABLE")

    # Core rejects service token -> 503 AUTH_UNAVAILABLE (never 401!)
    auth_harness.core_dir.down = False
    auth_harness.app.state.core_breaker.reset()
    auth_harness.core_dir.expected_service_token = "other-token"
    assert_problem(await auth_harness.login(), 503, "AUTH_UNAVAILABLE")

    # Malformed JSON from core -> 503 AUTH_UNAVAILABLE
    auth_harness.core_dir.expected_service_token = auth_harness.config.service_token_from_auth
    auth_harness.app.state.core_breaker.reset()
    auth_harness.core_dir.force_status = 200
    auth_harness.core_dir.force_raw_body = b"<html>bad</html>"
    assert_problem(await auth_harness.login(), 503, "AUTH_UNAVAILABLE")


async def test_known_refresh_replay_still_revokes_even_when_core_is_down(auth_harness: AuthHarness) -> None:
    t1 = await auth_harness.tokens()
    t2 = (await auth_harness.refresh(t1["refresh"])).json()
    auth_harness.core_dir.down = True

    # t1 was already used (used_at IS NOT NULL), so replay revokes family without needing Core!
    assert_problem(await auth_harness.refresh(t1["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert (await auth_harness.introspect(t2["access"])).json() == {"active": False}
    assert auth_harness.pg("SELECT count(*) FROM authsvc.audit_event WHERE event = 'refresh_reuse_detected'") == [(1,)]


async def test_database_unavailable_or_timeout_maps_to_503_never_500(auth_harness: AuthHarness) -> None:
    t = await auth_harness.tokens()
    engine_cls = type(auth_harness.app.state.engine)

    with mock.patch.object(
        engine_cls,
        "begin",
        side_effect=OperationalError("stmt", {}, Exception("pg down")),
    ):
        assert_problem(await auth_harness.introspect(t["access"]), 503, "AUTH_UNAVAILABLE")
        assert_problem(await auth_harness.login(), 503, "AUTH_UNAVAILABLE")

    with mock.patch.object(
        engine_cls,
        "connect",
        side_effect=OperationalError("stmt", {}, Exception("pg down")),
    ):
        assert_problem(await auth_harness.refresh(t["refresh"]), 503, "AUTH_UNAVAILABLE")

    with mock.patch.object(
        engine_cls,
        "connect",
        side_effect=TimeoutError("pool timeout"),
    ):
        assert_problem(await auth_harness.refresh(t["refresh"]), 503, "AUTH_UNAVAILABLE")


async def test_request_id_propagates_to_core_and_audit_log(auth_harness: AuthHarness) -> None:
    r = await auth_harness.client.post(
        "/api/v1/auth/login",
        headers={"X-Request-ID": "trace12345abc"},
        json={"username": "clerk", "password": "correct-horse-1"},
    )
    assert r.status_code == 200
    assert r.headers["X-Request-ID"] == "trace12345abc"
    assert auth_harness.pg("SELECT request_id FROM authsvc.audit_event WHERE event = 'login'") == [("trace12345abc",)]


async def test_unexpected_exception_returns_sanitized_500_without_secrets(auth_harness: AuthHarness) -> None:
    with mock.patch.object(
        auth_harness.verifier,
        "verify",
        side_effect=RuntimeError("password=hunter2 signing_key=SECRETKEY99"),
    ):
        r = await auth_harness.login()
    body = assert_problem(r, 500, "INTERNAL_ERROR")
    assert "hunter2" not in r.text
    assert "SECRETKEY99" not in r.text
    assert body["retryable"] is False
