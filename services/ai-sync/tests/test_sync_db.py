"""T13a slice 1 acceptance against a REAL PostgreSQL (docs/briefs/T13A.md rows 1 to 7 and the real-world list).

Each test uses its own tenant id, so tests never see each other's rows. In CI a missing database fails the job.
"""

import multiprocessing
import os
import random
import signal
import threading
import uuid
from collections.abc import Callable, Iterator, Sequence
from typing import Any

import psycopg
import pytest

from aisync.db import ensure_schema
from aisync.sync.contracts import CanonicalRecord, SourceEvent
from aisync.sync.engine import BatchResult, PostgresSink, SourceOrderError, sync_batch
from aisync.sync.registry import MapperRegistry, UnknownMappingError
from aisync.sync.retry import run_with_retries
from tests.sync_fake import SOURCE, FakeSource, MapperV1, MapperV2, expected_state, make_stream

URL = os.environ.get("DATABASE_URL", "")


@pytest.fixture(scope="module")
def db() -> Iterator[str]:
    if not URL:
        pytest.fail("DATABASE_URL is not set: real-database tests require PostgreSQL in every environment")
    try:
        with psycopg.connect(URL, connect_timeout=3, autocommit=True) as conn:
            conn.execute("CREATE SCHEMA IF NOT EXISTS aisync")
            conn.execute(
                "DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aisync_app') "
                "THEN CREATE ROLE aisync_app NOLOGIN; END IF; END $$"
            )
            conn.execute("GRANT USAGE ON SCHEMA aisync TO aisync_app")
    except psycopg.OperationalError as exc:
        pytest.fail(f"PostgreSQL is required: {type(exc).__name__}")
    ensure_schema(URL)
    yield URL


def _tenant() -> str:
    return f"t13a-{uuid.uuid4().hex[:12]}"


def _registry(*mappers: object) -> MapperRegistry:
    registry = MapperRegistry()
    for mapper in mappers or (MapperV1(), MapperV2()):
        registry.register(mapper)  # type: ignore[arg-type]
    return registry


def _run(db: str, tenant: str, source: FakeSource, batch_size: int = 500, **kwargs: object) -> BatchResult:
    return sync_batch(
        db,
        tenant_id=tenant,
        adapter=source,
        registry=_registry(),
        sink=PostgresSink(),
        batch_size=batch_size,
        **kwargs,  # type: ignore[arg-type]
    )


def _drain(db: str, tenant: str, source: FakeSource, batch_size: int = 500) -> list[BatchResult]:
    results = []
    while True:
        result = _run(db, tenant, source, batch_size)
        results.append(result)
        if result.processed == 0:
            return results


def _state(db: str, tenant: str) -> dict[str, tuple[int, bool]]:
    with psycopg.connect(db) as conn:
        rows = conn.execute(
            "SELECT record_key, version, deleted FROM aisync.sync_records WHERE tenant_id=%s AND source=%s",
            (tenant, SOURCE),
        ).fetchall()
    return {key: (version, deleted) for key, version, deleted in rows}


def _one(db: str, sql: str, *params: object) -> Any:
    with psycopg.connect(db) as conn:
        row = conn.execute(sql, params).fetchone()
    assert row is not None
    return row[0]


def _checkpoint(db: str, tenant: str) -> int:
    with psycopg.connect(db) as conn:
        row = conn.execute(
            "SELECT position FROM aisync.sync_checkpoints WHERE tenant_id=%s AND source=%s", (tenant, SOURCE)
        ).fetchone()
    return 0 if row is None else int(row[0])


def _claims(db: str, tenant: str) -> int:
    return int(
        _one(
            db,
            "SELECT count(*) FROM aisync.idempotency_claims WHERE tenant_id=%s AND task_name=%s",
            tenant,
            f"sync:{SOURCE}",
        )
    )


def _quarantine(db: str, tenant: str) -> list[tuple[int, str]]:
    with psycopg.connect(db) as conn:
        rows = conn.execute(
            "SELECT position, reason FROM aisync.sync_quarantine WHERE tenant_id=%s ORDER BY position", (tenant,)
        ).fetchall()
    return [(int(p), str(r)) for p, r in rows]


# Row 1: unknown (source, schema_version) is refused; progress before it is kept, nothing past it is applied.
def test_unknown_schema_version_stops_the_sync_before_that_record(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=1)
    first_v2 = next(e.position for e in events if e.schema_version == 2)
    source = FakeSource({tenant: events})
    with pytest.raises(UnknownMappingError):
        sync_batch(
            db, tenant_id=tenant, adapter=source, registry=_registry(MapperV1()), sink=PostgresSink(), batch_size=5000
        )
    assert _checkpoint(db, tenant) == first_v2 - 1  # stopped exactly before the unknown version
    with pytest.raises(UnknownMappingError):  # and it keeps refusing, it never skips ahead
        sync_batch(db, tenant_id=tenant, adapter=source, registry=_registry(MapperV1()), sink=PostgresSink())
    assert _checkpoint(db, tenant) == first_v2 - 1
    _drain(db, tenant, source)  # control: with the v2 mapping registered, the rest syncs
    assert _state(db, tenant) == expected_state(events)


# Row 2: crash at any point resumes with each record applied exactly once.
@pytest.mark.parametrize("point", ["before_apply", "after_apply", "after_checkpoint"])
def test_crash_at_any_point_resumes_exactly_once(db: str, point: str) -> None:
    tenant, events = _tenant(), make_stream(seed=2)
    source = FakeSource({tenant: events})

    def crash(at: str) -> None:
        if at == point:
            raise RuntimeError(f"simulated crash at {at}")

    with pytest.raises(RuntimeError):
        _run(db, tenant, source, fault=crash)
    assert _checkpoint(db, tenant) == 0 and _state(db, tenant) == {} and _claims(db, tenant) == 0
    _drain(db, tenant, source)
    assert _state(db, tenant) == expected_state(events)
    assert _claims(db, tenant) == len({(e.record_key, e.version) for e in events})


def _killed_child(url: str, tenant: str, seed: int, point: str) -> None:
    def die(at: str) -> None:
        if at == point:
            os.kill(os.getpid(), signal.SIGKILL)

    sync_batch(
        url,
        tenant_id=tenant,
        adapter=FakeSource({tenant: make_stream(seed=seed)}),
        registry=_registry(),
        sink=PostgresSink(),
        fault=die,
    )


@pytest.mark.parametrize("point", ["after_apply", "after_checkpoint"])
def test_sigkill_mid_batch_leaves_nothing_half_done(db: str, point: str) -> None:
    tenant = _tenant()
    child = multiprocessing.get_context("spawn").Process(target=_killed_child, args=(db, tenant, 3, point))
    child.start()
    child.join(60)
    assert child.exitcode == -signal.SIGKILL  # really killed, not a clean exit
    assert _checkpoint(db, tenant) == 0 and _state(db, tenant) == {}
    events = make_stream(seed=3)
    _drain(db, tenant, FakeSource({tenant: events}))
    assert _state(db, tenant) == expected_state(events)


# Row 3: out-of-order and duplicate events give one effect; the checkpoint never moves backwards.
def test_out_of_order_and_duplicates_give_the_newest_version_once(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=4)
    assert _has_out_of_order(events)  # the stream really sends an older version after a newer one
    source = FakeSource({tenant: events})
    results = _drain(db, tenant, source, batch_size=17)
    assert _state(db, tenant) == expected_state(events)
    assert sum(r.applied for r in results) < len(events)  # duplicates and stale versions caused no effect
    assert _checkpoint(db, tenant) == events[-1].position
    assert _run(db, tenant, source).processed == 0  # a rerun finds nothing new


def test_an_older_version_seen_for_the_first_time_after_a_newer_one_does_not_overwrite(db: str) -> None:
    tenant = _tenant()
    v3 = SourceEvent(1, 1, "invoice", "INV-0001", 3, "upsert", {"amount": "30.00", "status": "revised"})
    v2 = SourceEvent(2, 1, "invoice", "INV-0001", 2, "upsert", {"amount": "20.00", "status": "revised"})
    gone = SourceEvent(3, 1, "invoice", "INV-0002", 2, "delete", {"amount": "0.00", "status": "deleted"})
    late = SourceEvent(4, 1, "invoice", "INV-0002", 1, "upsert", {"amount": "5.00", "status": "open"})
    result = _run(db, tenant, FakeSource({tenant: [v3, v2, gone, late]}))
    assert (result.applied, result.duplicate) == (2, 2)
    assert _state(db, tenant) == {"INV-0001": (3, False), "INV-0002": (2, True)}  # no resurrection after delete
    assert (
        _one(
            db,
            "SELECT fields->>'amount' FROM aisync.sync_records WHERE tenant_id=%s AND record_key=%s",
            tenant,
            "INV-0001",
        )
        == "30.00"
    )


def test_the_database_refuses_to_move_a_checkpoint_backwards(db: str) -> None:
    tenant = _tenant()
    _drain(db, tenant, FakeSource({tenant: make_stream(seed=5)}))
    with psycopg.connect(db) as conn, pytest.raises(psycopg.errors.RaiseException):
        conn.execute("UPDATE aisync.sync_checkpoints SET position = position - 1 WHERE tenant_id=%s", (tenant,))
    with psycopg.connect(db) as conn:  # control: moving forward is allowed
        conn.execute("UPDATE aisync.sync_checkpoints SET position = position + 1 WHERE tenant_id=%s", (tenant,))


def test_a_source_that_goes_back_in_position_is_refused(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=6)[:5]
    broken = [*events[:3], events[1]]  # position 2 again after 3
    with pytest.raises(SourceOrderError):
        _run(db, tenant, FakeSource({tenant: broken}))
    assert _checkpoint(db, tenant) == 0  # the whole batch rolled back


def test_same_version_with_different_content_is_quarantined_not_applied(db: str) -> None:
    tenant = _tenant()
    a = SourceEvent(1, 1, "invoice", "INV-0001", 1, "upsert", {"amount": "10.00", "status": "open"})
    b = SourceEvent(2, 1, "invoice", "INV-0001", 1, "upsert", {"amount": "99.00", "status": "open"})
    result = _run(db, tenant, FakeSource({tenant: [a, b]}))
    assert (result.applied, result.quarantined) == (1, 1)
    assert [r for _p, r in _quarantine(db, tenant)] == ["conflict: same version with different content"]
    assert _one(db, "SELECT fields->>'amount' FROM aisync.sync_records WHERE tenant_id=%s", tenant) == "10.00"


# Row 4: invalid records are quarantined with a reason, the batch continues, the counts add up.
def test_invalid_records_are_quarantined_and_counts_equal_input(db: str) -> None:
    tenant = _tenant()
    events = [
        SourceEvent(1, 1, "invoice", "INV-0001", 1, "upsert", {"amount": "10.00", "status": "open"}),
        SourceEvent(2, 1, "invoice", "INV-0002", 1, "upsert", {"amount": "ten", "status": "open"}),
        SourceEvent(3, 1, "invoice", "INV-١٢٣", 1, "upsert", {"amount": "5.00", "status": "open"}),
        SourceEvent(4, 1, "invoice", "INV-0004\n", 1, "upsert", {"amount": "5.00", "status": "open"}),
        SourceEvent(5, 1, "invoice", "INV-0001", 1, "upsert", {"amount": "10.00", "status": "open"}),
        SourceEvent(6, 1, "invoice", "INV-0006", 1, "upsert", {"amount": "6.00", "status": "open"}),
    ]
    result = _run(db, tenant, FakeSource({tenant: events}))
    assert (result.applied, result.duplicate, result.rejected, result.quarantined) == (2, 1, 3, 0)
    assert result.processed == len(events)
    assert [p for p, _r in _quarantine(db, tenant)] == [2, 3, 4]
    assert all(r.startswith("rejected: ") for _p, r in _quarantine(db, tenant))
    assert _checkpoint(db, tenant) == 6  # never stuck on a bad record, never past data silently


# Row 5 (database half): a record whose apply fails every time is quarantined once; the batch moves on.
class PoisonSink(PostgresSink):
    def __init__(self, poison: str) -> None:
        self.poison = poison

    def apply(
        self, conn: psycopg.Connection, tenant_id: str, source: str, mapping_version: str, record: CanonicalRecord
    ) -> bool:
        if record.record_key == self.poison:
            conn.execute("SELECT 1/0")  # a real database error inside the record's savepoint
        return super().apply(conn, tenant_id, source, mapping_version, record)


def test_a_poison_record_is_quarantined_and_does_not_block_the_batch(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=7)[:10]
    result = sync_batch(
        db, tenant_id=tenant, adapter=FakeSource({tenant: events}), registry=_registry(), sink=PoisonSink("INV-0003")
    )
    assert result.quarantined == 1 and result.applied == 9
    assert _quarantine(db, tenant)[0][1].startswith("apply failed: ")
    assert "INV-0003" not in _state(db, tenant) and _checkpoint(db, tenant) == 10


def test_database_down_mid_batch_retries_then_applies_once(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=8)
    source, failures = FakeSource({tenant: events}), [2]

    def flaky(at: str) -> None:
        if at == "after_apply" and failures[0] > 0:
            failures[0] -= 1
            raise psycopg.OperationalError("connection lost")

    run_with_retries(
        lambda: _run(db, tenant, source, fault=flaky), max_attempts=4, sleep=lambda _s: None, rng=random.Random(1)
    )
    assert failures == [0]
    _drain(db, tenant, source)
    assert _state(db, tenant) == expected_state(events)


# Row 6: the runtime role cannot delete checkpoints or rewrite the quarantine.
def test_runtime_role_grants(db: str) -> None:
    def can(table: str, privilege: str) -> bool:
        return bool(_one(db, "SELECT has_table_privilege('aisync_app', %s, %s)", f"aisync.{table}", privilege))

    assert all(can("sync_checkpoints", p) for p in ("SELECT", "INSERT", "UPDATE"))
    assert not can("sync_checkpoints", "DELETE") and not can("sync_checkpoints", "TRUNCATE")
    assert can("sync_quarantine", "SELECT") and can("sync_quarantine", "INSERT")
    assert not any(can("sync_quarantine", p) for p in ("UPDATE", "DELETE", "TRUNCATE"))
    assert not can("sync_records", "DELETE") and not can("sync_records", "TRUNCATE")
    with psycopg.connect(db) as conn:
        for statement in (
            "DELETE FROM aisync.sync_checkpoints",
            "UPDATE aisync.sync_quarantine SET reason='x'",
            "DELETE FROM aisync.sync_quarantine",
        ):
            with conn.transaction(), pytest.raises(psycopg.errors.InsufficientPrivilege):
                conn.execute("SET LOCAL ROLE aisync_app")
                conn.execute(statement)


# Row 7 and the real-world list: tenants never collide; 20 workers on one tenant apply each record once.
def test_two_tenants_with_the_same_source_ids_never_collide(db: str) -> None:
    a, b = _tenant(), _tenant()
    events_a, events_b = make_stream(seed=9), make_stream(seed=10)  # same INV-xxxx keys, different content
    source = FakeSource({a: events_a, b: events_b})
    threads = [threading.Thread(target=_drain, args=(db, t, source)) for t in (a, b)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert _state(db, a) == expected_state(events_a) and _state(db, b) == expected_state(events_b)


def test_twenty_concurrent_workers_on_one_tenant_apply_each_record_once(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=11, documents=200)
    source, errors = FakeSource({tenant: events}), []

    def worker() -> None:
        try:
            _drain(db, tenant, source, batch_size=50)
        except Exception as exc:  # noqa: BLE001  collected so a thread failure fails the test
            errors.append(exc)

    threads = [threading.Thread(target=worker) for _ in range(20)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == []
    assert _state(db, tenant) == expected_state(events)
    assert _claims(db, tenant) == len({(e.record_key, e.version) for e in events})


def test_huge_and_empty_batches(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=12, documents=2000)
    source = FakeSource({tenant: events})
    results = _drain(db, tenant, source, batch_size=500)
    assert results[-1] == BatchResult(start=events[-1].position, end=events[-1].position)  # empty batch: no-op
    assert all(r.processed <= 500 for r in results)
    assert sum(r.processed for r in results) == len(events)
    assert _state(db, tenant) == expected_state(events)


def _has_out_of_order(events: Sequence[SourceEvent]) -> bool:
    newest: dict[str, int] = {}
    late = False
    for e in events:
        late = late or e.version < newest.get(e.record_key, 0)
        newest[e.record_key] = max(e.version, newest.get(e.record_key, 0))
    return late


def _positions(events: Sequence[SourceEvent]) -> list[int]:
    return [e.position for e in events]


def test_the_fake_stream_is_deterministic_and_covers_every_case() -> None:
    events: Callable[[], list[SourceEvent]] = lambda: make_stream(seed=99)  # noqa: E731
    assert events() == events()
    statuses = {e.data.get("status") for e in events()}
    assert {"open", "revised", "cancelled", "deleted"} <= statuses
    assert _has_out_of_order(events())
    assert {e.schema_version for e in events()} == {1, 2}
    assert _positions(events()) == list(range(1, len(events()) + 1))
    keys = [(e.record_key, e.version, e.op) for e in events()]
    assert len(keys) > len(set(keys))  # exact duplicates are present
