"""Session lifecycle: deleted/inactive users, rotation, reuse, concurrency, logout, ERP password change, idle."""
import threading
import time

from authsvc import app as auth_module
from authsvc.config import settings as auth_settings
from coresvc.identity import runtime
from coresvc.identity.models import IdentityOutbox, IdentityUser
from fastapi.testclient import TestClient

from .conftest import failing_client, problem


def event(env, kind, username="clerk", event_id="evt-1"):
    u = env.people[username]
    return env.core.post("/internal/v1/identity/events", headers={"X-Service-Token": auth_settings.service_token},
                         json={"event_id": event_id, "type": kind, "erp_user_ref": u.erp_user_ref, "site": u.site})


# ---------- PR #3 regressions carried over: never a 500 for deleted or inactive users ----------
def test_soft_deleted_user(env):
    t = env.tokens()
    IdentityUser.objects.filter(pk=env.people["clerk"].pk).update(is_deleted=True)
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")
    problem(env.login(), 401, "AUTH_INVALID_CREDENTIALS")


def test_hard_deleted_user_row_is_401_not_500(env):
    t = env.tokens()
    IdentityUser.objects.filter(pk=env.people["clerk"].pk).delete()
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")


def test_inactive_user(env):
    t = env.tokens()
    IdentityUser.objects.filter(pk=env.people["clerk"].pk).update(is_active=False)
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")
    problem(env.login(), 401, "AUTH_INVALID_CREDENTIALS")


def test_no_account_enumeration(env):
    wrong = problem(env.login(password="wrong-password"), 401, "AUTH_INVALID_CREDENTIALS")
    unknown = problem(env.login(username="nobody"), 401, "AUTH_INVALID_CREDENTIALS")
    IdentityUser.objects.filter(pk=env.people["viewer"].pk).update(is_active=False)
    inactive = problem(env.login(username="viewer"), 401, "AUTH_INVALID_CREDENTIALS")
    strip = lambda b: {k: v for k, v in b.items() if k != "request_id"}
    assert strip(wrong) == strip(unknown) == strip(inactive)


# ---------- rotation, reuse detection, concurrent refresh ----------
def test_refresh_rotates(env):
    t = env.tokens()
    r = env.refresh(t["refresh"])
    assert r.status_code == 200 and r.json()["refresh"] != t["refresh"]
    assert env.api(r.json()["access"]).status_code == 200


def test_reuse_after_successor_used_revokes_session(env):
    t = env.tokens()
    t2 = env.refresh(t["refresh"]).json()
    t3 = env.refresh(t2["refresh"]).json()
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")      # stolen old token replayed
    problem(env.refresh(t3["refresh"]), 401, "AUTH_SESSION_ENDED")     # whole family revoked
    problem(env.api(t3["access"]), 401, "AUTH_SESSION_ENDED")          # and the session in Django
    assert env.pg("select count(*) from auth.audit_event where event = 'refresh_reuse_detected'")[0][0] == 1


def test_immediate_replay_from_second_client_ends_session(env):
    t = env.tokens()
    first = env.refresh(t["refresh"]).json()
    with TestClient(auth_module.app, base_url="http://auth") as other:
        duplicate = other.post("/api/v1/auth/refresh", json={"refresh": t["refresh"]})
    problem(duplicate, 401, "AUTH_SESSION_ENDED")
    problem(env.api(first["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.refresh(first["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert env.pg("select count(*) from auth.audit_event where event = 'refresh_reuse_detected'") == [(1,)]


def test_concurrent_refresh_has_one_winner_then_revokes_family(env):
    t = env.tokens()
    results, barrier = [], threading.Barrier(2)

    def worker():
        with TestClient(auth_module.app, base_url="http://auth") as client:
            barrier.wait(timeout=5)
            results.append(client.post("/api/v1/auth/refresh", json={"refresh": t["refresh"]}))

    threads = [threading.Thread(target=worker) for _ in range(2)]
    [th.start() for th in threads]
    [th.join() for th in threads]
    assert sorted(r.status_code for r in results) == [200, 401]
    winner, duplicate = sorted(results, key=lambda r: r.status_code)
    problem(duplicate, 401, "AUTH_SESSION_ENDED")
    problem(env.api(winner.json()["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.refresh(winner.json()["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert env.pg("select count(*) from auth.refresh_token") == [(2,)]


# ---------- logout ----------
def test_logout_current_device_only(env):
    a, b = env.tokens(device_label="phone"), env.tokens(device_label="tablet")
    assert env.auth.post("/api/v1/auth/logout", json={"refresh": a["refresh"]}).status_code == 204
    problem(env.api(a["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.refresh(a["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert env.api(b["access"]).status_code == 200


def test_logout_all_devices(env):
    a, b = env.tokens(), env.tokens()
    assert env.auth.post("/api/v1/auth/logout-all", json={"refresh": a["refresh"]}).status_code == 204
    problem(env.api(a["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.api(b["access"]), 401, "AUTH_SESSION_ENDED")


# ---------- global invalidation from the Desktop ERP ----------
def test_erp_password_change_ends_all_sessions(env):
    a, b = env.tokens(), env.tokens()
    r = event(env, "credential_changed")
    assert r.status_code == 200 and r.json() == {"accepted": True, "duplicate": False}
    for t in (a, b):
        problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
        problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert env.api(env.tokens()["access"]).status_code == 200            # new login works
    assert event(env, "credential_changed").json()["duplicate"] is True     # idempotent replay
    assert IdentityUser.objects.get(pk=env.people["clerk"].pk).credential_epoch == 2


def test_password_change_while_auth_service_down(env):
    t = env.tokens()
    runtime.auth_http = failing_client("http://auth")
    assert event(env, "credential_changed").status_code == 200
    runtime.auth_http = TestClient(auth_module.app, base_url="http://auth")
    runtime.auth_breaker.reset()
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")   # Django's own epoch closes the gap at once
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")  # refresh re-checks identity
    from coresvc.identity.views import deliver_outbox
    assert IdentityOutbox.objects.filter(delivered_at__isnull=True).count() == 1
    assert deliver_outbox("retry0000001") == 1                   # retried later (Celery in production)


def test_deactivation_event_blocks_login(env):
    t = env.tokens()
    event(env, "deactivated")
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.login(), 401, "AUTH_INVALID_CREDENTIALS")


# ---------- 15-minute idle (scaled down to seconds) ----------
def test_idle_timeout_logs_out(env):
    auth_settings.idle_seconds, auth_settings.touch_throttle = 2, 1
    t = env.tokens()
    time.sleep(2.5)
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_ENDED")
    assert env.pg("select revoke_reason from auth.device_session")[0][0] == "idle"


def test_user_activity_extends_idle(env):
    auth_settings.idle_seconds, auth_settings.touch_throttle = 3, 1
    t = env.tokens()
    time.sleep(1.6)
    assert env.api(t["access"]).status_code == 200   # real activity
    time.sleep(2.0)                                  # 3.6 s after login, 2.0 s after activity
    assert env.api(t["access"]).status_code == 200


def test_background_polling_and_refresh_do_not_extend_idle(env):
    auth_settings.idle_seconds, auth_settings.touch_throttle = 3, 1
    t = env.tokens()
    time.sleep(1.6)
    assert env.api(t["access"], "/api/v1/sync-status/").status_code == 200
    r = env.refresh(t["refresh"])
    assert r.status_code == 200
    time.sleep(2.0)
    problem(env.api(r.json()["access"]), 401, "AUTH_SESSION_ENDED")


def test_activity_writes_are_throttled(env):
    t = env.tokens()
    query = "select last_activity_at from auth.device_session"
    initial = env.pg(query)
    for _ in range(5):
        assert env.api(t["access"]).status_code == 200
    assert env.pg(query) == initial
    env.pg("update auth.device_session set last_activity_at = now() - interval '61 seconds' returning sid")
    assert env.api(t["access"]).status_code == 200
    assert env.pg(query) > initial


def test_absolute_session_lifetime(env):
    auth_settings.absolute_session = 2
    t = env.tokens()
    time.sleep(2.3)
    problem(env.refresh(t["refresh"]), 401, "AUTH_SESSION_EXPIRED")


class SpikeClient:
    """One synthetic client per device session. Production mobile storage belongs to T04."""

    def __init__(self, pair, send):
        self.pair = pair
        self.send = send
        self.lock = threading.Lock()

    def refresh_once(self, expired_access):
        with self.lock:
            if self.pair is None:
                return None  # reauthentication required
            if self.pair["access"] == expired_access:
                raw = self.pair["refresh"]
                self.pair = None  # never retry an uncertain rotation, even after a timeout
                response = self.send(raw)
                if response.status_code != 200:
                    return None
                self.pair = response.json()
            return self.pair["access"]


def test_client_single_flight_on_resume(env):
    from concurrent.futures import ThreadPoolExecutor

    pair = env.tokens()
    client = SpikeClient(pair, env.refresh)
    barrier = threading.Barrier(4)

    def resume():
        barrier.wait(timeout=5)
        return client.refresh_once(pair["access"])

    with ThreadPoolExecutor(max_workers=4) as pool:
        calls = [pool.submit(resume) for _ in range(4)]
        access = {call.result() for call in calls}
    assert len(access) == 1 and pair["access"] not in access
    assert env.api(access.pop()).status_code == 200
    assert env.pg("select count(*) from auth.refresh_token") == [(2,)]


def test_client_lost_response_requires_new_login(env):
    import pytest

    def lose_response(raw):
        assert env.refresh(raw).status_code == 200
        raise TimeoutError

    pair = env.tokens()
    client = SpikeClient(pair, lose_response)
    with pytest.raises(TimeoutError):
        client.refresh_once(pair["access"])
    assert client.pair is None
    assert client.refresh_once(pair["access"]) is None
    assert env.pg("select count(*) from auth.audit_event where event = 'refresh_reuse_detected'") == [(0,)]
    assert env.api(env.tokens()["access"]).status_code == 200
