"""T13a slice 2: reconcile our copy with the source's state as of the saved checkpoint.

Both sides stream in byte order of (entity, record_key) and are merge-walked, so memory stays bounded however many
records there are. Per entity we report counts, deletes and a deterministic SHA-256 checksum; across records we count
missing, extra and mismatched ones and keep a few samples. The stored run holds counts and checksums only, never
record keys or field values.
"""

import hashlib
import json
from collections.abc import Callable, Iterable, Iterator, Mapping
from dataclasses import dataclass
from typing import Literal

import psycopg

from aisync.sync.contracts import CanonicalRecord

SAMPLE_LIMIT = 50


@dataclass(frozen=True)
class Totals:
    count: int
    deleted: int
    checksum: str


@dataclass(frozen=True)
class Drift:
    kind: Literal["missing", "extra", "mismatch"]
    entity: str
    record_key: str


@dataclass(frozen=True)
class ReconcileReport:
    tenant_id: str
    source: str
    position: int
    source_totals: Mapping[str, Totals]
    sink_totals: Mapping[str, Totals]
    missing: int
    extra: int
    mismatched: int
    samples: tuple[Drift, ...]

    @property
    def matched(self) -> bool:
        return self.missing == self.extra == self.mismatched == 0


def _line(record: CanonicalRecord) -> bytes:
    fields = json.dumps(dict(record.fields), sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    deleted = "true" if record.deleted else "false"
    return f"{record.record_key}\x1f{record.version}\x1f{deleted}\x1f{fields}\n".encode()


class _Side:
    def __init__(self) -> None:
        self.entities: dict[str, tuple[int, int, hashlib._Hash]] = {}

    def add(self, record: CanonicalRecord, line: bytes) -> None:
        count, deleted, digest = self.entities.get(record.entity, (0, 0, hashlib.sha256()))
        digest.update(line)
        self.entities[record.entity] = (count + 1, deleted + record.deleted, digest)

    def totals(self) -> dict[str, Totals]:
        return {e: Totals(c, d, h.hexdigest()) for e, (c, d, h) in sorted(self.entities.items())}


def _ordered(records: Iterable[CanonicalRecord]) -> Iterator[CanonicalRecord]:
    previous: tuple[bytes, bytes] | None = None
    for record in records:
        key = (record.entity.encode(), record.record_key.encode())  # byte order, the same as COLLATE "C"
        if previous is not None and key <= previous:
            raise ValueError("source records must be sorted by (entity, record_key) without duplicates")
        previous = key
        yield record


def _key(record: CanonicalRecord) -> tuple[bytes, bytes]:
    return record.entity.encode(), record.record_key.encode()


def _compare(
    tenant_id: str, source: str, position: int, src: Iterator[CanonicalRecord], snk: Iterator[CanonicalRecord]
) -> ReconcileReport:
    source_side, sink_side = _Side(), _Side()
    counts = {"missing": 0, "extra": 0, "mismatch": 0}
    samples: list[Drift] = []

    def note(kind: Literal["missing", "extra", "mismatch"], record: CanonicalRecord) -> None:
        counts[kind] += 1
        if len(samples) < SAMPLE_LIMIT:
            samples.append(Drift(kind, record.entity, record.record_key))

    s, k = next(src, None), next(snk, None)
    while s is not None or k is not None:
        if s is not None and (k is None or _key(s) < _key(k)):
            source_side.add(s, _line(s))
            note("missing", s)
            s = next(src, None)
        elif k is not None and (s is None or _key(k) < _key(s)):
            sink_side.add(k, _line(k))
            note("extra", k)
            k = next(snk, None)
        elif s is not None and k is not None:
            s_line, k_line = _line(s), _line(k)
            source_side.add(s, s_line)
            sink_side.add(k, k_line)
            if s_line != k_line:
                note("mismatch", s)
            s, k = next(src, None), next(snk, None)
    return ReconcileReport(
        tenant_id,
        source,
        position,
        source_side.totals(),
        sink_side.totals(),
        counts["missing"],
        counts["extra"],
        counts["mismatch"],
        tuple(samples),
    )


def _overall(totals: Mapping[str, Totals]) -> str:
    lines = "".join(f"{entity}\x1f{t.count}\x1f{t.checksum}\n" for entity, t in totals.items())
    return hashlib.sha256(lines.encode()).hexdigest()


def reconcile(
    database_url: str,
    *,
    tenant_id: str,
    source: str,
    expected: Callable[[int], Iterable[CanonicalRecord]],
) -> ReconcileReport:
    """Compare our copy with `expected(position)`: the source's mapped state as of our saved checkpoint, sorted by
    (entity, record_key). One REPEATABLE READ snapshot, so a sync running at the same time cannot skew the result."""
    with psycopg.connect(database_url) as conn:
        conn.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
        row = conn.execute(
            "SELECT position FROM aisync.sync_checkpoints WHERE tenant_id = %s AND source = %s", (tenant_id, source)
        ).fetchone()
        position = 0 if row is None else int(row[0])
        with conn.cursor(name="reconcile_sink") as cursor:  # server-side cursor: rows arrive in bounded chunks
            cursor.itersize = 2000
            cursor.execute(
                """
                SELECT entity, record_key, version, deleted, fields FROM aisync.sync_records
                WHERE tenant_id = %s AND source = %s
                ORDER BY entity COLLATE "C", record_key COLLATE "C"
                """,
                (tenant_id, source),
            )
            sink = (CanonicalRecord(e, k, v, d, f) for e, k, v, d, f in cursor)
            report = _compare(tenant_id, source, position, _ordered(expected(position)), sink)
        conn.execute(
            """
            INSERT INTO aisync.sync_reconcile_runs (tenant_id, source, position, source_count, sink_count,
                missing, extra, mismatched, source_checksum, sink_checksum)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                tenant_id,
                source,
                position,
                sum(t.count for t in report.source_totals.values()),
                sum(t.count for t in report.sink_totals.values()),
                report.missing,
                report.extra,
                report.mismatched,
                _overall(report.source_totals),
                _overall(report.sink_totals),
            ),
        )
    return report
