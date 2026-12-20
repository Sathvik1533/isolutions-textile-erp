"""T13d: scheduled sync, against a REAL PostgreSQL (docs/briefs/T13D.md rows 1 to 7). Written BEFORE the code.

Received connector events (T13c slice 2) are applied by the T13a engine on a schedule, per tenant, bounded, locked and
with a recorded status. Synthetic data only.
"""

import itertools
import logging
from typing import Any

import psycopg
import pytest

from aisync.sync import ingest, schedule
from aisync.sync.registry import MapperRegistry
from tests import test_sync_db
from tests.test_ingest_db import _batch, _event, _InvoiceMapper, _site

db = test_sync_db.db  # the shared real-database fixture


def _receive(
    db: str, site: str, tenant: str, stream: str, events: list[dict[str, Any]], frm: str | None = None
) -> None:
    batch = ingest.BatchIn.model_validate(_batch(site, stream, frm, events[-1]["position"], events))
    ingest.receive(db, ingest.Site(site, tenant), batch)


def _tenant_with(db: str, n: int) -> str:
    site, tenant, _secret = _site(db)
    _receive(db, site, tenant, "outbox", [_event(site, "outbox", i) for i in range(1, n + 1)])
    return tenant


def _registry() -> MapperRegistry:
    registry = MapperRegistry()
    registry.register(_InvoiceMapper())
    return registry


def _applied(db: str, tenant: str) -> list[str]:
    with psycopg.connect(db) as conn:
        rows = conn.execute(
            "SELECT record_key FROM aisync.sync_records WHERE tenant_id = %s ORDER BY record_key", (tenant,)
        ).fetchall()
    return [r[0] for r in rows]


def _status(db: str, tenant: str) -> tuple[int, Any, str | None] | None:
    with psycopg.connect(db) as conn:
        row = conn.execute(
            "SELECT position, last_run_at, last_error FROM aisync.sync_checkpoints "
            "WHERE tenant_id = %s AND source = %s",
            (tenant, ingest.IngestedSource.source),
        ).fetchone()
    return None if row is None else (row[0], row[1], row[2])


# ---------------------------------------------------------------- 1: due tenants
def test_due_tenants(db: str) -> None:
    pending = _tenant_with(db, 2)
    done = _tenant_with(db, 1)
    assert schedule.run_tenant(db, done, _registry()).status == "caught_up"
    site, control_only, _ = _site(db)
    _receive(
        db, site, control_only, "ct:Party", [_event(site, "ct:Party", 1, event_type="stream.rebuild", entity_id="")]
    )
    _site_only, empty, _ = _site(db)
    due = schedule.due_tenants(db)
    assert pending in due
    assert {done, control_only, empty}.isdisjoint(due)
    assert due == sorted(due)


# ---------------------------------------------------------------- 2: applies and catches up
def test_run_applies_received_records_and_catches_up(db: str) -> None:
    tenant = _tenant_with(db, 5)
    run = schedule.run_tenant(db, tenant, _registry(), batch_size=2)
    assert (run.status, run.applied, run.batches, run.error) == ("caught_up", 5, 3, None)
    assert _applied(db, tenant) == ["DOC-1", "DOC-2", "DOC-3", "DOC-4", "DOC-5"]
    position, last_run_at, last_error = _status(db, tenant) or (None, None, "missing")
    assert position and last_run_at is not None and last_error is None
    again = schedule.run_tenant(db, tenant, _registry(), batch_size=2)
    assert (again.status, again.applied, again.batches) == ("caught_up", 0, 1)
    assert tenant not in schedule.due_tenants(db)


# ---------------------------------------------------------------- 3: budget
def test_budget_ends_a_run_and_the_next_continues(db: str) -> None:
    tenant = _tenant_with(db, 5)
    ticks = itertools.count(0, 25)  # every clock read is 25 s later: the 40 s budget ends after the second batch
    run = schedule.run_tenant(db, tenant, _registry(), batch_size=2, clock=lambda: float(next(ticks)))
    assert (run.status, run.applied, run.batches) == ("budget", 4, 2)
    assert tenant in schedule.due_tenants(db)
    capped = _tenant_with(db, 3)
    assert schedule.run_tenant(db, capped, _registry(), batch_size=1, max_batches=2).status == "budget"
    assert _applied(db, capped) == ["DOC-1", "DOC-2"]
    rest = schedule.run_tenant(db, tenant, _registry(), batch_size=2)
    assert (rest.status, rest.applied) == ("caught_up", 1)
    assert len(_applied(db, tenant)) == 5


# ---------------------------------------------------------------- 4: no mapping
def test_missing_mapping_blocks_without_skipping(db: str) -> None:
    tenant = _tenant_with(db, 2)
    run = schedule.run_tenant(db, tenant, schedule.live_registry())
    assert run.status == "blocked"
    assert run.error is not None and "schema version 1" in run.error
    status = _status(db, tenant)
    assert status is not None and status[0] == 0 and status[2] == run.error  # checkpoint unmoved, reason recorded
    assert _applied(db, tenant) == []
    assert tenant in schedule.due_tenants(db)
    resumed = schedule.run_tenant(db, tenant, _registry())
    assert (resumed.status, resumed.applied) == ("caught_up", 2)
    assert (_status(db, tenant) or (0, None, "x"))[2] is None


# ---------------------------------------------------------------- 5: one run per tenant
def test_concurrent_run_is_busy(db: str) -> None:
    tenant = _tenant_with(db, 2)
    with psycopg.connect(db, autocommit=True) as holder:
        holder.execute("SELECT pg_advisory_lock(hashtextextended(%s, 0))", (schedule.lock_key(tenant),))
        run = schedule.run_tenant(db, tenant, _registry())
        assert (run.status, run.applied) == ("busy", 0)
        assert _applied(db, tenant) == []
        other = _tenant_with(db, 1)
        assert schedule.run_tenant(db, other, _registry()).status == "caught_up"  # the lock is per tenant
    assert schedule.run_tenant(db, tenant, _registry()).status == "caught_up"  # released with its connection


# ---------------------------------------------------------------- 6: database failure
def test_database_failure_gives_up_and_records(db: str, monkeypatch: pytest.MonkeyPatch) -> None:
    tenant = _tenant_with(db, 2)
    calls: list[int] = []
    waits: list[float] = []

    def down(*_a: Any, **_k: Any) -> Any:
        calls.append(1)
        raise psycopg.OperationalError("connection refused")

    monkeypatch.setattr(schedule, "sync_batch", down)
    run = schedule.run_tenant(db, tenant, _registry(), sleep=waits.append)
    assert (run.status, run.error) == ("failed", "database unavailable")
    assert len(calls) == 5 and len(waits) == 4  # retried with backoff, then gave up
    assert all(0 <= w <= 30 for w in waits)
    status = _status(db, tenant)
    assert status is not None and status[0] == 0 and status[2] == "database unavailable"
    monkeypatch.undo()
    assert schedule.run_tenant(db, tenant, _registry()).status == "caught_up"


# ---------------------------------------------------------------- 7: logging
def test_error_change_logged_once(db: str, caplog: pytest.LogCaptureFixture) -> None:
    tenant = _tenant_with(db, 1)
    with caplog.at_level(logging.INFO, logger="aisync.sync"):
        for _ in range(3):
            schedule.run_tenant(db, tenant, schedule.live_registry())
        blocked = [r for r in caplog.records if r.getMessage() == "sync blocked or failed"]
        assert len(blocked) == 1
        assert blocked[0].tenant_id == tenant  # type: ignore[attr-defined]
        schedule.run_tenant(db, tenant, _registry())
        assert [r.getMessage() for r in caplog.records].count("sync recovered") == 1
