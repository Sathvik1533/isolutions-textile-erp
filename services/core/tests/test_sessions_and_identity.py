"""Django session checks, identity events, outbox delivery, synthetic seed guard, and real-world inputs."""

from __future__ import annotations

import threading
from typing import Any

import pytest
from django.core.management import CommandError, call_command

from tests.conftest import problem


def _send_event(env: Any, kind: str, username: str = "clerk", event_id: str = "evt-1") -> Any:
    u = env.people[username]
    return env.internal_post(
        "/internal/v1/identity/events",
        {"event_id": event_id, "type": kind, "erp_user_ref": u.erp_user_ref, "site": u.site},
    )


def test_soft_deleted_user_rejected_without_500(env):
    from core.identity.models import IdentityUser

    t = env.tokens()
    u = env.people["clerk"]
    IdentityUser.objects.filter(pk=u.pk).update(is_deleted=True)

    problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_SESSION_ENDED")
    res_resolve = env.internal_post("/internal/v1/identity/resolve", {"erp_user_ref": "U1", "site": "site-a"})
    assert res_resolve.status_code == 404
    state = env.internal_get(f"/internal/v1/identity/users/{u.pk}?tenant={env.ta.pk}")
    assert state.status_code == 200 and state.json() == {"active": False}


def test_hard_deleted_user_row_is_401_not_500(env):
    from core.identity.models import IdentityUser

    t = env.tokens()
    u = env.people["clerk"]
    IdentityUser.objects.filter(pk=u.pk).delete()

    problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_SESSION_ENDED")
    state = env.internal_get(f"/internal/v1/identity/users/{u.pk}?tenant={env.ta.pk}")
    assert state.status_code == 200 and state.json() == {"active": False}


def test_inactive_user_rejected(env):
    from core.identity.models import IdentityUser

    t = env.tokens()
    u = env.people["clerk"]
    IdentityUser.objects.filter(pk=u.pk).update(is_active=False)

    problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_SESSION_ENDED")
    res_resolve = env.internal_post("/internal/v1/identity/resolve", {"erp_user_ref": "U1", "site": "site-a"})
    assert res_resolve.status_code == 404
    state = env.internal_get(f"/internal/v1/identity/users/{u.pk}?tenant={env.ta.pk}")
    assert state.status_code == 200 and state.json() == {"active": False}


def test_erp_password_change_ends_all_sessions_and_is_idempotent(env):
    from core.identity.models import IdentityUser

    a, b = env.tokens(), env.tokens()
    r = _send_event(env, "credential_changed")
    assert r.status_code == 200
    assert r.json() == {"accepted": True, "duplicate": False}
    for t in (a, b):
        problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_SESSION_ENDED")

    # Fresh session created with updated credential_epoch succeeds
    u = IdentityUser.objects.get(pk=env.people["clerk"].pk)
    assert u.credential_epoch == 2
    fresh = env.tokens()
    assert env.api(fresh["access"], "/api/v1/me").status_code == 200

    # Idempotent replay does not bump credential_epoch again
    dup = _send_event(env, "credential_changed")
    assert dup.status_code == 200 and dup.json() == {"accepted": True, "duplicate": True}
    u.refresh_from_db()
    assert u.credential_epoch == 2


def test_password_change_while_auth_service_down_still_blocks_and_queues_outbox(env):
    from core.identity import runtime
    from core.identity.models import IdentityOutbox
    from core.identity.views import deliver_outbox

    t = env.tokens()
    env.auth.revoke_down = True
    r = _send_event(env, "credential_changed")
    assert r.status_code == 200 and r.json() == {"accepted": True, "duplicate": False}

    # Django's credential_epoch already rejects old tokens immediately
    problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_SESSION_ENDED")
    assert IdentityOutbox.objects.filter(delivered_at__isnull=True).count() == 1

    # Auth recovers -> deliver_outbox drains the pending revocation
    env.auth.revoke_down = False
    runtime.auth_breaker.reset()
    assert deliver_outbox("retry0000001") == 1
    assert IdentityOutbox.objects.filter(delivered_at__isnull=True).count() == 0
    assert len(env.auth.revocations) == 1


def test_deactivation_event_blocks_resolve_and_existing_tokens(env):
    t = env.tokens()
    r = _send_event(env, "deactivated")
    assert r.status_code == 200 and r.json() == {"accepted": True, "duplicate": False}
    problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_SESSION_ENDED")
    res_resolve = env.internal_post("/internal/v1/identity/resolve", {"erp_user_ref": "U1", "site": "site-a"})
    assert res_resolve.status_code == 404


def test_concurrent_duplicate_identity_events_applied_once(env):
    import httpx
    from django.core.wsgi import get_wsgi_application
    from django.db import connections

    from core.identity.models import IdentityOutbox

    connections.close_all()  # return main-thread setup connection to psycopg_pool
    wsgi_app = get_wsgi_application()
    u = env.people["clerk"]
    payload = {
        "event_id": "evt-race-1",
        "type": "credential_changed",
        "erp_user_ref": u.erp_user_ref,
        "site": u.site,
    }
    barrier = threading.Barrier(20)
    responses: list[Any] = []
    lock = threading.Lock()

    def worker() -> None:
        with httpx.Client(transport=httpx.WSGITransport(app=wsgi_app), base_url="http://core") as wsgi_client:
            barrier.wait(timeout=5)
            res = wsgi_client.post(
                "/internal/v1/identity/events",
                json=payload,
                headers={"X-Service-Token": env.auth_to_core_token},
            )
            with lock:
                responses.append(res)

    threads = [threading.Thread(target=worker) for _ in range(20)]
    for th in threads:
        th.start()
    for th in threads:
        th.join()

    assert len(responses) == 20
    assert all(r.status_code == 200 for r in responses)
    duplicates = [r.json()["duplicate"] for r in responses]
    assert duplicates.count(False) == 1
    assert duplicates.count(True) == 19
    u.refresh_from_db()
    assert u.credential_epoch == 2
    assert IdentityOutbox.objects.filter(event_id="evt-race-1").count() == 1


def test_foreground_me_touches_and_background_sync_does_not(env):
    t = env.tokens()
    assert env.api(t["access"], "/api/v1/sync-status/").status_code == 200
    assert env.auth.recorded_introspect_payloads[-1]["touch"] is False

    assert env.api(t["access"], "/api/v1/me").status_code == 200
    assert env.auth.recorded_introspect_payloads[-1]["touch"] is True


def test_real_world_unicode_whitespace_and_hostile_identity_inputs(env):
    from core.identity.models import IdentityUser, Membership

    # Regional Gujarati / Devanagari / Arabic-Indic display names and refs work cleanly
    unicode_user = IdentityUser.objects.create(
        site="site-a",
        erp_user_ref="U_રમેશ_१२३",
        display_name="રમેશ પટેલ ١٢٣",
    )
    Membership.objects.create(user=unicode_user, tenant=env.ta)
    ok = env.internal_post("/internal/v1/identity/resolve", {"erp_user_ref": "U_રમેશ_१२३", "site": "site-a"})
    assert ok.status_code == 200 and ok.json()["user_id"] == str(unicode_user.pk)

    # Hostile 100 KB inputs and trailing newlines are rejected cleanly with 400 VALIDATION_ERROR
    for bad_payload in (
        {"erp_user_ref": "U1\n", "site": "site-a"},
        {"erp_user_ref": "x" * 100_000, "site": "site-a"},
        {"erp_user_ref": "", "site": "site-a"},
        {"erp_user_ref": 123, "site": "site-a"},
    ):
        problem(env.internal_post("/internal/v1/identity/resolve", bad_payload), 400, "VALIDATION_ERROR")

    problem(
        env.internal_post(
            "/internal/v1/identity/events",
            {"event_id": "e" * 150, "type": "credential_changed", "erp_user_ref": "U1", "site": "site-a"},
        ),
        400,
        "VALIDATION_ERROR",
    )
    problem(
        env.internal_post(
            "/internal/v1/identity/events",
            {"event_id": "evt-bad", "type": "unknown_event", "erp_user_ref": "U1", "site": "site-a"},
        ),
        400,
        "VALIDATION_ERROR",
    )


@pytest.mark.django_db
def test_seed_t04_synthetic_command_is_environment_guarded_and_idempotent(monkeypatch):
    from core.identity.models import IdentityUser, Membership, Tenant

    # Negative: staging and production must refuse BEFORE touching DB
    for bad_env in ("staging", "production", ""):
        monkeypatch.setenv("APP_ENV", bad_env)
        with pytest.raises(CommandError, match=r"local.*ci|APP_ENV"):
            call_command("seed_t04_synthetic")

    # Control: ci/local seeds synthetic users idempotently
    monkeypatch.setenv("APP_ENV", "ci")
    call_command("seed_t04_synthetic")
    call_command("seed_t04_synthetic")  # second run is idempotent

    assert Tenant.objects.filter(site="site-a").exists()
    assert Tenant.objects.filter(site="site-b").exists()
    clerk = IdentityUser.objects.get(site="site-a", erp_user_ref="U1")
    locked = IdentityUser.objects.get(site="site-a", erp_user_ref="U5")
    other = IdentityUser.objects.get(site="site-b", erp_user_ref="U9")
    assert clerk.is_active is True and clerk.is_deleted is False
    assert locked.is_active is False
    assert other.is_active is True
    assert Membership.objects.filter(user=clerk, is_active=True).exists()
