"""T19 slice 1 acceptance: credit ledger and reservations (docs/briefs/T19.md, 10 rows). Written BEFORE the code.

Everything runs against tenant A's real database through the runtime role, like the rest of the suite.
"""

from __future__ import annotations

import contextlib
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from django.db import close_old_connections, connections

from tests.conftest import problem


@pytest.fixture
def led(org: Any) -> Any:
    from core.billing import ledger

    org.ledger = ledger
    org.tid = org.ta.pk
    ledger.grant(org.tid, "trial", 20, "trial")
    return org


def task() -> str:
    return f"task-{uuid.uuid4().hex[:12]}"


def wallet(led: Any) -> tuple[int, int, int]:
    b = led.ledger.balance(led.tid)
    return b.credits, b.reserved, b.available


def entries(led: Any, kind: str) -> list[int]:
    from core.billing.models import CreditEntry

    return list(CreditEntry.objects.using(led.db).filter(kind=kind).values_list("credits", flat=True))


# ---------------------------------------------------------------- 1: trial once
def test_trial_grant_is_stored_once(led):
    assert led.ledger.grant(led.tid, "trial", 20, "trial") is False
    assert wallet(led) == (20, 0, 20)
    assert entries(led, "trial") == [20]
    with pytest.raises(ValueError):
        led.ledger.grant(led.tid, "trial", 25, "trial")  # a replay with other credits is a bug, never silent
    assert wallet(led) == (20, 0, 20)


# ---------------------------------------------------------------- 2: reserve, then commit
def test_reserve_holds_and_commit_charges_once(led):
    t = task()
    held = led.ledger.reserve(led.tid, t, 3, user_id=led.clerk.pk)
    assert (held.task_id, held.credits, held.state) == (t, 3, "held")
    assert wallet(led) == (20, 3, 17)
    assert led.ledger.commit(led.tid, t).state == "committed"
    assert wallet(led) == (17, 0, 17)
    assert entries(led, "charge") == [-3]


# ---------------------------------------------------------------- 3: release and the conflicts
def test_release_returns_credits_and_settled_reservations_do_not_flip(led):
    t, u = task(), task()
    led.ledger.reserve(led.tid, t, 5, user_id=led.clerk.pk)
    assert led.ledger.release(led.tid, t).state == "released"
    assert led.ledger.release(led.tid, t).state == "released"  # repeat is harmless
    assert wallet(led) == (20, 0, 20)
    with pytest.raises(led.ledger.ReservationConflict):
        led.ledger.commit(led.tid, t)

    led.ledger.reserve(led.tid, u, 2, user_id=led.clerk.pk)
    led.ledger.commit(led.tid, u)
    assert led.ledger.commit(led.tid, u).state == "committed"  # repeat is harmless
    with pytest.raises(led.ledger.ReservationConflict):
        led.ledger.release(led.tid, u)
    assert entries(led, "charge") == [-2]
    with pytest.raises(led.ledger.ReservationNotFound):
        led.ledger.commit(led.tid, task())


# ---------------------------------------------------------------- 4: idempotent reserve
def test_same_task_reserves_once(led):
    t = task()
    first = led.ledger.reserve(led.tid, t, 4, user_id=led.clerk.pk)
    again = led.ledger.reserve(led.tid, t, 4, user_id=led.clerk.pk)
    assert again.id == first.id
    assert wallet(led) == (20, 4, 16)
    with pytest.raises(led.ledger.ReservationConflict):
        led.ledger.reserve(led.tid, t, 5, user_id=led.clerk.pk)


# ---------------------------------------------------------------- 5: not enough credits
def test_not_enough_credits_holds_nothing(led):
    led.ledger.reserve(led.tid, task(), 18, user_id=led.clerk.pk)
    with pytest.raises(led.ledger.InsufficientCredits):
        led.ledger.reserve(led.tid, task(), 3, user_id=led.clerk.pk)
    assert wallet(led) == (20, 18, 2)
    assert led.ledger.reserve(led.tid, task(), 2, user_id=led.clerk.pk).state == "held"


# ---------------------------------------------------------------- 6: concurrency
def _parallel(fn: Any, n: int) -> list[Any]:
    def run(i: int) -> Any:
        close_old_connections()
        try:
            return fn(i)
        except Exception as exc:  # noqa: BLE001 - the outcome per thread is what the test counts
            return exc
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=n) as pool:
        return list(pool.map(run, range(n)))


def test_parallel_reservations_never_overspend_and_parallel_commits_charge_once(led):
    ledger, tid, user = led.ledger, led.tid, led.clerk.pk
    results = _parallel(lambda i: ledger.reserve(tid, f"par-{i:04d}", 3, user_id=user), 20)
    held = [r for r in results if not isinstance(r, Exception)]
    refused = [r for r in results if isinstance(r, Exception)]
    assert len(held) == 6
    assert all(isinstance(r, ledger.InsufficientCredits) for r in refused)
    assert wallet(led) == (20, 18, 2)

    one = held[0].task_id
    results = _parallel(lambda i: ledger.commit(tid, one), 20)
    assert not [r for r in results if isinstance(r, Exception)]
    assert entries(led, "charge") == [-3]


def test_two_reservations_racing_for_the_last_credits_cannot_both_win(led, monkeypatch):
    """Deterministic race: each reserve pauses after reading the balance until the other has read it too (or 1 s).

    With the per-tenant lock the second cannot read until the first has committed, so it sees 5 left and is refused.
    """
    ledger, tid, user = led.ledger, led.tid, led.clerk.pk
    gate, real = threading.Barrier(2), ledger._balance

    def paused(db, tenant_id):
        b = real(db, tenant_id)
        with contextlib.suppress(threading.BrokenBarrierError):
            gate.wait(timeout=1)
        return b

    with monkeypatch.context() as m:  # scoped: the env fixture's own patches must stay
        m.setattr(ledger, "_balance", paused)
        results = _parallel(lambda i: ledger.reserve(tid, f"race-{i:04d}", 15, user_id=user), 2)
    assert sorted(type(r).__name__ for r in results) == ["InsufficientCredits", "Reservation"]
    assert wallet(led) == (20, 15, 5)


# ---------------------------------------------------------------- 7: abandoned reservations
def test_expired_reservations_are_released_by_the_sweep(led):
    stale, fresh, done = task(), task(), task()
    led.ledger.reserve(led.tid, stale, 2, user_id=led.clerk.pk, ttl=timedelta(minutes=1))
    led.ledger.reserve(led.tid, fresh, 2, user_id=led.clerk.pk, ttl=timedelta(hours=1))
    led.ledger.reserve(led.tid, done, 2, user_id=led.clerk.pk, ttl=timedelta(minutes=1))
    led.ledger.commit(led.tid, done)

    assert led.ledger.release_expired(led.tid, now=datetime.now(UTC) + timedelta(minutes=5)) == 1
    assert wallet(led) == (18, 2, 16)
    with pytest.raises(led.ledger.ReservationConflict):
        led.ledger.commit(led.tid, stale)
    assert led.ledger.commit(led.tid, fresh).state == "committed"


# ---------------------------------------------------------------- 8: append-only and row-level security
def test_ledger_is_append_only_and_both_tables_force_row_level_security(led):
    role = led.env.tenant_dbs["site-a"]["role"]
    with connections[led.db].cursor() as c:

        def can(table: str, privilege: str) -> bool:
            c.execute("SELECT has_table_privilege(%s, %s, %s)", [role, table, privilege])
            return bool(c.fetchone()[0])

        assert can("billing_creditentry", "INSERT") and can("billing_creditentry", "SELECT")
        assert not can("billing_creditentry", "UPDATE") and not can("billing_creditentry", "DELETE")
        assert not can("billing_creditentry", "TRUNCATE")
        assert can("billing_reservation", "UPDATE") and not can("billing_reservation", "DELETE")
        c.execute(
            "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class "
            "WHERE relname IN ('billing_creditentry', 'billing_reservation') ORDER BY relname"
        )
        assert c.fetchall() == [("billing_creditentry", True, True), ("billing_reservation", True, True)]


# ---------------------------------------------------------------- 9: wallet endpoint
def test_wallet_endpoint_shows_the_tenants_own_credits(led):
    led.ledger.reserve(led.tid, task(), 5, user_id=led.clerk.pk)
    r = led.call(led.token(led.env.people["viewer"]), "get", "/api/v1/billing/wallet")
    assert r.status_code == 200, r.content
    assert r.json() == {"credits": 20, "reserved": 5, "available": 15}
    assert r.headers["Cache-Control"] == "no-store"

    other = led.call(led.token(led.other, led.tb), "get", "/api/v1/billing/wallet")
    assert other.json() == {"credits": 0, "reserved": 0, "available": 0}
    problem(led.env.client.get("/api/v1/billing/wallet"), 401, "AUTH_REQUIRED")


# ---------------------------------------------------------------- 10: bad inputs
@pytest.mark.parametrize(
    ("call", "args"),
    [
        ("reserve", ("task-ok-0001", 0)),
        ("reserve", ("task-ok-0001", -1)),
        ("reserve", ("task-ok-0001", 10_001)),
        ("reserve", ("task-ok-0001", True)),
        ("reserve", ("a b", 1)),
        ("reserve", ("x", 1)),
        ("reserve", ("t" * 65, 1)),
        ("grant", ("bonus", 5, "ref-0001")),
        ("grant", ("charge", -5, "ref-0001")),
        ("grant", ("charge", 5, "ref-0001")),
        ("grant", ("trial", -5, "ref-0001")),
        ("grant", ("adjustment", 0, "ref-0001")),
        ("grant", ("top_up", 5, "")),
    ],
)
def test_bad_inputs_are_refused(led, call, args):
    fn = getattr(led.ledger, call)
    with pytest.raises(ValueError):
        if call == "reserve":
            fn(led.tid, *args, user_id=led.clerk.pk)
        else:
            fn(led.tid, *args)
    assert wallet(led) == (20, 0, 20)
