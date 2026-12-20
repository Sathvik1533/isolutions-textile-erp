"""Session lifecycle: no account enumeration, refresh rotation & reuse, concurrency, logout, idle & absolute."""

from __future__ import annotations

import asyncio
import dataclasses
import uuid

import httpx
import jwt
import pytest

from tests.conftest import AuthHarness, assert_problem

pytestmark = pytest.mark.anyio


async def test_no_account_enumeration_across_all_invalid_login_reasons(auth_harness: AuthHarness) -> None:
    wrong = assert_problem(await auth_harness.login(password="wrong-password"), 401, "AUTH_INVALID_CREDENTIALS")
    unknown = assert_problem(await auth_harness.login(username="nobody"), 401, "AUTH_INVALID_CREDENTIALS")

    # Inactive user (locked_user in core)
    inactive = assert_problem(await auth_harness.login(username="locked_user"), 401, "AUTH_INVALID_CREDENTIALS")

    # Soft-deleted user
    auth_harness.core_dir.users["viewer"].is_deleted = True
    soft_deleted = assert_problem(await auth_harness.login(username="viewer"), 401, "AUTH_INVALID_CREDENTIALS")

    # No active membership
    auth_harness.core_dir.users["manager"].has_membership = False
    no_membership = assert_problem(await auth_harness.login(username="manager"), 401, "AUTH_INVALID_CREDENTIALS")

    # Hard-deleted user
    auth_harness.core_dir.users["admin"].hard_deleted = True
    hard_deleted = assert_problem(await auth_harness.login(username="admin"), 401, "AUTH_INVALID_CREDENTIALS")

    def strip_rid(body: dict[str, object]) -> dict[str, object]:
        return {k: v for k, v in body.items() if k != "request_id"}

    expected = strip_rid(wrong)
    for other in (unknown, inactive, soft_deleted, no_membership, hard_deleted):
        assert strip_rid(other) == expected


async def test_deleted_and_inactive_users_rejected_with_401_on_refresh(auth_harness: AuthHarness) -> None:
    t1 = await auth_harness.tokens("clerk")
    auth_harness.core_dir.users["clerk"].is_deleted = True
    assert_problem(await auth_harness.refresh(t1["refresh"]), 401, "AUTH_SESSION_ENDED")

    t2 = await auth_harness.tokens("viewer")
    auth_harness.core_dir.users["viewer"].hard_deleted = True
    assert_problem(await auth_harness.refresh(t2["refresh"]), 401, "AUTH_SESSION_ENDED")

    t3 = await auth_harness.tokens("manager")
    auth_harness.core_dir.users["manager"].is_active = False
    assert_problem(await auth_harness.refresh(t3["refresh"]), 401, "AUTH_SESSION_ENDED")


async def test_refresh_rotates_and_reuse_revokes_entire_family(auth_harness: AuthHarness) -> None:
    t1 = await auth_harness.tokens()
    r2 = await auth_harness.refresh(t1["refresh"])
    assert r2.status_code == 200
    assert r2.headers.get("cache-control") == "no-store"
    t2 = r2.json()
    assert t2["refresh"] != t1["refresh"]

    r3 = await auth_harness.refresh(t2["refresh"])
    assert r3.status_code == 200
    t3 = r3.json()
    assert (await auth_harness.introspect(t3["access"])).json()["active"] is True

    # Stolen old token replayed -> 401, revokes whole device session, audits refresh_reuse_detected
    assert_problem(await auth_harness.refresh(t1["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert_problem(await auth_harness.refresh(t3["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert (await auth_harness.introspect(t3["access"])).json() == {"active": False}
    assert auth_harness.pg("SELECT count(*) FROM authsvc.audit_event WHERE event = 'refresh_reuse_detected'") == [(1,)]


async def test_twenty_concurrent_duplicate_refreshes_yield_one_winner_and_revoke_family(
    auth_harness: AuthHarness,
) -> None:
    t = await auth_harness.tokens()
    gate = asyncio.Event()

    async def worker() -> httpx.Response:
        await gate.wait()
        return await auth_harness.refresh(t["refresh"])

    tasks = [asyncio.create_task(worker()) for _ in range(20)]
    await asyncio.sleep(0.05)
    gate.set()
    responses = await asyncio.gather(*tasks)

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [200] + [401] * 19

    winner = next(r for r in responses if r.status_code == 200).json()
    for dup in (r for r in responses if r.status_code == 401):
        assert_problem(dup, 401, "AUTH_SESSION_ENDED")

    # Winner's successor and access token are also revoked because reuse was detected!
    assert (await auth_harness.introspect(winner["access"])).json() == {"active": False}
    assert_problem(await auth_harness.refresh(winner["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert auth_harness.pg("SELECT count(*) FROM authsvc.refresh_token") == [(2,)]
    assert auth_harness.pg("SELECT count(*) FROM authsvc.audit_event WHERE event = 'refresh_reuse_detected'")[0][0] >= 1


async def test_logout_current_device_only_and_logout_all(auth_harness: AuthHarness) -> None:
    a = await auth_harness.tokens(device_label="phone")
    b = await auth_harness.tokens(device_label="tablet")

    out = await auth_harness.client.post("/api/v1/auth/logout", json={"refresh": a["refresh"]})
    assert out.status_code == 204
    assert (await auth_harness.introspect(a["access"])).json() == {"active": False}
    assert_problem(await auth_harness.refresh(a["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert (await auth_harness.introspect(b["access"])).json()["active"] is True

    # Logout-all revokes remaining active sessions for user
    c = await auth_harness.tokens(device_label="web")
    out_all = await auth_harness.client.post("/api/v1/auth/logout-all", json={"refresh": b["refresh"]})
    assert out_all.status_code == 204
    assert (await auth_harness.introspect(b["access"])).json() == {"active": False}
    assert (await auth_harness.introspect(c["access"])).json() == {"active": False}

    # Missing or already-revoked session on logout-all -> 401 AUTH_SESSION_ENDED
    assert_problem(
        await auth_harness.client.post("/api/v1/auth/logout-all", json={"refresh": b["refresh"]}),
        401,
        "AUTH_SESSION_ENDED",
    )


async def test_internal_revoke_all_is_idempotent(auth_harness: AuthHarness) -> None:
    a = await auth_harness.tokens()
    b = await auth_harness.tokens()
    uid = auth_harness.core_dir.users["clerk"].user_id
    headers = {"X-Service-Token": auth_harness.config.service_token_from_core, "X-Request-ID": "revoke123456"}

    r1 = await auth_harness.client.post(
        f"/internal/v1/users/{uid}/revoke-all",
        headers=headers,
        json={"reason": "credential_changed", "event_id": "evt-1"},
    )
    assert r1.status_code == 200 and r1.json() == {"revoked": 2}
    assert (await auth_harness.introspect(a["access"])).json() == {"active": False}
    assert (await auth_harness.introspect(b["access"])).json() == {"active": False}

    r2 = await auth_harness.client.post(
        f"/internal/v1/users/{uid}/revoke-all",
        headers=headers,
        json={"reason": "credential_changed", "event_id": "evt-1"},
    )
    assert r2.status_code == 200 and r2.json() == {"revoked": 0}


async def test_introspect_validates_owner_tenant_and_cep(auth_harness: AuthHarness) -> None:
    t = await auth_harness.tokens()
    claims = jwt.decode(t["access"], options={"verify_signature": False})
    headers = {"X-Service-Token": auth_harness.config.service_token_from_core, "X-Request-ID": "check1234567"}

    for bad in [
        {**claims, "sub": str(uuid.uuid4())},
        {**claims, "tid": str(uuid.uuid4())},
        {**claims, "cep": claims["cep"] + 1},
    ]:
        r = await auth_harness.client.post(
            "/internal/v1/sessions/introspect",
            headers=headers,
            json={"sid": bad["sid"], "uid": bad["sub"], "tid": bad["tid"], "cep": bad["cep"], "touch": True},
        )
        assert r.status_code == 200 and r.json() == {"active": False}


async def test_idle_timeout_throttled_touch_and_non_sliding_refresh_or_poll(auth_harness: AuthHarness) -> None:
    auth_harness.app.state.config = dataclasses.replace(
        auth_harness.app.state.config,
        idle_timeout_seconds=3,
        touch_throttle_seconds=1,
    )
    auth_harness.app.state.store.config = auth_harness.app.state.config

    t = await auth_harness.tokens()
    initial = auth_harness.pg("SELECT last_activity_at FROM authsvc.device_session")[0][0]

    # Throttled: immediate 5 foreground touches do not write DB
    for _ in range(5):
        assert (await auth_harness.introspect(t["access"], touch=True)).json()["active"] is True
    assert auth_harness.pg("SELECT last_activity_at FROM authsvc.device_session")[0][0] == initial

    # Background polling (touch=False) and refresh never extend idle
    await asyncio.sleep(1.6)
    assert (await auth_harness.introspect(t["access"], touch=False)).json()["active"] is True
    r = await auth_harness.refresh(t["refresh"])
    assert r.status_code == 200
    assert auth_harness.pg("SELECT last_activity_at FROM authsvc.device_session")[0][0] == initial

    await asyncio.sleep(1.7)
    # 3.3s elapsed > 3s idle -> expired
    assert (await auth_harness.introspect(r.json()["access"], touch=True)).json() == {"active": False}
    assert_problem(await auth_harness.refresh(r.json()["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert auth_harness.pg("SELECT revoke_reason FROM authsvc.device_session")[0][0] == "idle"


async def test_foreground_touch_after_throttle_extends_idle(auth_harness: AuthHarness) -> None:
    auth_harness.app.state.config = dataclasses.replace(
        auth_harness.app.state.config,
        idle_timeout_seconds=3,
        touch_throttle_seconds=1,
    )
    auth_harness.app.state.store.config = auth_harness.app.state.config

    t = await auth_harness.tokens()
    initial = auth_harness.pg("SELECT last_activity_at FROM authsvc.device_session")[0][0]
    await asyncio.sleep(1.5)
    assert (await auth_harness.introspect(t["access"], touch=True)).json()["active"] is True
    updated = auth_harness.pg("SELECT last_activity_at FROM authsvc.device_session")[0][0]
    assert updated > initial

    await asyncio.sleep(1.8)  # 3.3s since login, 1.8s since touch (< 3s)
    assert (await auth_harness.introspect(t["access"], touch=True)).json()["active"] is True


async def test_absolute_lifetime_cannot_be_extended(auth_harness: AuthHarness) -> None:
    auth_harness.app.state.config = dataclasses.replace(
        auth_harness.app.state.config,
        absolute_lifetime_seconds=2,
    )
    auth_harness.app.state.store.config = auth_harness.app.state.config

    t = await auth_harness.tokens()
    await asyncio.sleep(2.2)
    assert_problem(await auth_harness.refresh(t["refresh"]), 401, "AUTH_SESSION_EXPIRED")
    assert auth_harness.pg("SELECT revoke_reason FROM authsvc.device_session")[0][0] == "absolute_lifetime"
