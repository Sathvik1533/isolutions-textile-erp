"""T13a slice 2: reconciliation between the source's state and our copy, against a REAL PostgreSQL.

Each test uses its own tenant id. Synthetic data only (DECISIONS #66).
"""

import hashlib
import uuid
from collections.abc import Callable, Iterable
from typing import Any

import psycopg
import pytest

from aisync.sync.contracts import CanonicalRecord, SourceEvent
from aisync.sync.engine import PostgresSink, sync_batch
from aisync.sync.reconcile import SAMPLE_LIMIT, reconcile
from aisync.sync.registry import MapperRegistry
from tests import test_sync_db
from tests.sync_fake import SOURCE, FakeSource, MapperV1, MapperV2, expected_records, make_stream

db = test_sync_db.db  # the shared real-database fixture


def _tenant() -> str:
    return f"t13r-{uuid.uuid4().hex[:12]}"


def _sync(db: str, tenant: str, source: FakeSource, batch_size: int = 500, once: bool = False) -> None:
    registry = MapperRegistry()
    registry.register(MapperV1())
    registry.register(MapperV2())
    while True:
        result = sync_batch(
            db, tenant_id=tenant, adapter=source, registry=registry, sink=PostgresSink(), batch_size=batch_size
        )
        if once or result.processed == 0:
            return


def _source_state(events: list[SourceEvent]) -> Callable[[int], list[CanonicalRecord]]:
    return lambda position: expected_records(events, position)


def _runs(db: str, tenant: str) -> list[tuple[Any, ...]]:
    with psycopg.connect(db) as conn:
        return conn.execute(
            "SELECT position, source_count, sink_count, missing, extra, mismatched, source_checksum, sink_checksum "
            "FROM aisync.sync_reconcile_runs WHERE tenant_id=%s AND source=%s ORDER BY id",
            (tenant, SOURCE),
        ).fetchall()


def test_clean_sync_reconciles_exactly_and_records_the_run(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=21)
    _sync(db, tenant, FakeSource({tenant: events}))
    report = reconcile(db, tenant_id=tenant, source=SOURCE, expected=_source_state(events))
    assert report.matched and report.samples == ()
    assert report.position == events[-1].position
    assert report.source_totals == report.sink_totals and report.source_totals["invoice"].count == 40
    deleted = sum(1 for r in expected_records(events, report.position) if r.deleted)
    assert report.sink_totals["invoice"].deleted == deleted
    (run,) = _runs(db, tenant)
    assert run[:6] == (report.position, 40, 40, 0, 0, 0) and run[6] == run[7]


def test_reconciles_against_the_source_as_of_the_checkpoint_not_its_latest_state(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=22)
    _sync(db, tenant, FakeSource({tenant: events}), batch_size=25, once=True)
    report = reconcile(db, tenant_id=tenant, source=SOURCE, expected=_source_state(events))
    assert report.position == 25 and report.matched
    # Comparing with the latest source state instead is drift by design: the sync is behind.
    behind = reconcile(db, tenant_id=tenant, source=SOURCE, expected=lambda _: expected_records(events, 10**9))
    assert not behind.matched and behind.missing == 15


def test_drift_is_counted_by_kind_with_samples(db: str) -> None:
    tenant, events = _tenant(), make_stream(seed=23)
    _sync(db, tenant, FakeSource({tenant: events}))
    with psycopg.connect(db) as conn:  # the owner tampers with our copy behind the engine's back
        conn.execute(
            'UPDATE aisync.sync_records SET fields = fields || \'{"amount": "1.00"}\' '
            "WHERE tenant_id=%s AND record_key='INV-0003'",
            (tenant,),
        )
        conn.execute("DELETE FROM aisync.sync_records WHERE tenant_id=%s AND record_key='INV-0005'", (tenant,))
        conn.execute(
            "INSERT INTO aisync.sync_records (tenant_id, source, entity, record_key, version, deleted, fields, "
            "mapping_version) VALUES (%s, %s, 'invoice', 'INV-9999', 1, false, '{}', 'fake-v1')",
            (tenant, SOURCE),
        )
    report = reconcile(db, tenant_id=tenant, source=SOURCE, expected=_source_state(events))
    assert not report.matched
    assert (report.missing, report.extra, report.mismatched) == (1, 1, 1)
    assert {(d.kind, d.record_key) for d in report.samples} == {
        ("mismatch", "INV-0003"),
        ("missing", "INV-0005"),
        ("extra", "INV-9999"),
    }
    assert report.source_totals["invoice"].checksum != report.sink_totals["invoice"].checksum
    assert _runs(db, tenant)[-1][3:6] == (1, 1, 1)


def test_samples_are_capped_but_counts_are_exact(db: str) -> None:
    tenant = _tenant()
    many = [
        CanonicalRecord("invoice", f"INV-{n:05d}", 1, False, {"amount": "1.00", "status": "open"}) for n in range(300)
    ]
    report = reconcile(db, tenant_id=tenant, source=SOURCE, expected=lambda _: many)
    assert report.missing == 300 and len(report.samples) == SAMPLE_LIMIT


def test_checksum_is_deterministic_and_matches_an_independent_calculation(db: str) -> None:
    tenant = _tenant()
    records = [
        CanonicalRecord("invoice", "A-1", 2, False, {"status": "open", "amount": "10.50"}),
        CanonicalRecord("invoice", "A-2", 1, True, {"amount": "0.00", "status": "deleted"}),
    ]
    first = reconcile(db, tenant_id=tenant, source=SOURCE, expected=lambda _: records)
    second = reconcile(db, tenant_id=tenant, source=SOURCE, expected=lambda _: records)
    lines = (
        'A-1\x1f2\x1ffalse\x1f{"amount":"10.50","status":"open"}\n'
        'A-2\x1f1\x1ftrue\x1f{"amount":"0.00","status":"deleted"}\n'
    )
    golden = hashlib.sha256(lines.encode()).hexdigest()
    assert first.source_totals["invoice"].checksum == second.source_totals["invoice"].checksum == golden


@pytest.mark.parametrize(
    "keys",
    [["INV-2", "INV-1"], ["INV-1", "INV-1"]],
    ids=["unsorted", "duplicate"],
)
def test_source_records_must_be_sorted_and_unique(db: str, keys: list[str]) -> None:
    records = [CanonicalRecord("invoice", k, 1, False, {}) for k in keys]
    with pytest.raises(ValueError, match="sorted"):
        reconcile(db, tenant_id=_tenant(), source=SOURCE, expected=lambda _: records)


def test_other_tenants_rows_are_never_counted(db: str) -> None:
    a, b = _tenant(), _tenant()
    events_a, events_b = make_stream(seed=24), make_stream(seed=25, documents=60)
    _sync(db, a, FakeSource({a: events_a}))
    _sync(db, b, FakeSource({b: events_b}))
    report = reconcile(db, tenant_id=a, source=SOURCE, expected=_source_state(events_a))
    assert report.matched and report.sink_totals["invoice"].count == 40


def test_mixed_case_and_punctuated_keys_compare_in_the_same_order_on_both_sides(db: str) -> None:
    # PostgreSQL's default collation can order "a-2" before "A-1"; the merge needs byte order on both sides.
    tenant = _tenant()
    keys = sorted(["a-2", "A-1", "B.3", "b_4", "Z/9", "0:1"])
    records = [CanonicalRecord("invoice", k, 1, False, {"amount": "1.00"}) for k in keys]
    with psycopg.connect(db) as conn:
        for r in records:
            PostgresSink().apply(conn, tenant, SOURCE, "fake-v1", r)
    report = reconcile(db, tenant_id=tenant, source=SOURCE, expected=lambda _: records)
    assert report.matched, report.samples


def test_runtime_role_may_record_runs_but_never_change_them(db: str) -> None:
    def can(privilege: str) -> bool:
        with psycopg.connect(db) as conn:
            row = conn.execute(
                "SELECT has_table_privilege('aisync_app', 'aisync.sync_reconcile_runs', %s)", (privilege,)
            ).fetchone()
        return bool(row and row[0])

    assert can("SELECT") and can("INSERT")
    assert not any(can(p) for p in ("UPDATE", "DELETE", "TRUNCATE"))
    tenant = _tenant()
    reconcile(db, tenant_id=tenant, source=SOURCE, expected=lambda _: [])
    with psycopg.connect(db) as conn, conn.transaction(), pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute("SET LOCAL ROLE aisync_app")
        conn.execute("DELETE FROM aisync.sync_reconcile_runs WHERE tenant_id=%s", (tenant,))


def test_large_source_streams_without_loading_everything(db: str) -> None:
    tenant = _tenant()

    def big(_: int) -> Iterable[CanonicalRecord]:
        return (CanonicalRecord("invoice", f"K-{n:07d}", 1, False, {"amount": "1.00"}) for n in range(20_000))

    report = reconcile(db, tenant_id=tenant, source=SOURCE, expected=big)
    assert report.missing == 20_000 and report.source_totals["invoice"].count == 20_000
