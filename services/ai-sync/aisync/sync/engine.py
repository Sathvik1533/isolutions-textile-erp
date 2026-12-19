"""Incremental sync loop (T13a slice 1): one bounded batch per call, all in ONE transaction.

The (tenant, source) checkpoint row is locked FOR UPDATE, so concurrent workers on the same tenant and source run one
after another; each record's claim, its effect and the checkpoint commit together, so a crash at any point leaves either
the whole batch or nothing. Each record runs in a savepoint: a record that fails to apply is quarantined with a reason
and the batch moves on, never past data silently.
"""

import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass

import psycopg
from psycopg.types.json import Jsonb

from aisync.db import DB_CONNECT_TIMEOUT_SECONDS
from aisync.idempotency import require_tenant_id
from aisync.sync.contracts import CanonicalRecord, Rejection, Sink, SourceAdapter, SourceEvent, validate_record
from aisync.sync.registry import MapperRegistry, UnknownMappingError

MAX_BATCH = 5000


class SourceOrderError(RuntimeError):
    """The source returned a position that does not increase: the batch is refused and rolled back."""


@dataclass
class BatchResult:
    start: int
    end: int
    applied: int = 0
    duplicate: int = 0  # already applied, or an older version than the one stored
    rejected: int = 0  # failed mapping or the canonical schema; quarantined
    quarantined: int = 0  # failed to apply, or same version with different content; quarantined

    @property
    def processed(self) -> int:
        return self.applied + self.duplicate + self.rejected + self.quarantined


class PostgresSink:
    """Synthetic sink for slice 1: canonical records in aisync.sync_records. The newest version wins; deletes stay
    as tombstones so a late older version cannot bring a record back."""

    def apply(
        self, conn: psycopg.Connection, tenant_id: str, source: str, mapping_version: str, record: CanonicalRecord
    ) -> bool:
        row = conn.execute(
            """
            INSERT INTO aisync.sync_records
                (tenant_id, source, entity, record_key, version, deleted, fields, mapping_version)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (tenant_id, source, entity, record_key) DO UPDATE SET
                version = EXCLUDED.version, deleted = EXCLUDED.deleted, fields = EXCLUDED.fields,
                mapping_version = EXCLUDED.mapping_version, updated_at = now()
            WHERE aisync.sync_records.version < EXCLUDED.version
            RETURNING 1
            """,
            (
                tenant_id,
                source,
                record.entity,
                record.record_key,
                record.version,
                record.deleted,
                Jsonb(dict(record.fields)),
                mapping_version,
            ),
        ).fetchone()
        return row is not None


def _digest(*parts: str) -> str:
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()


def _quarantine(conn: psycopg.Connection, tenant: str, source: str, event: SourceEvent, reason: str) -> None:
    # shortcut: stores the source payload; real ERP data needs the privacy review of DECISIONS #50 before T13b
    conn.execute(
        """
        INSERT INTO aisync.sync_quarantine (tenant_id, source, position, entity, record_key, reason, payload)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            tenant,
            source,
            event.position,
            event.entity[:128],
            event.record_key[:256],
            reason[:500],
            Jsonb(json.loads(json.dumps(dict(event.data), default=str))),
        ),
    )


def sync_batch(
    database_url: str,
    *,
    tenant_id: str,
    adapter: SourceAdapter,
    registry: MapperRegistry,
    sink: Sink,
    batch_size: int = 500,
    fault: Callable[[str], None] | None = None,  # test seam: called at "before_apply", "after_apply", ...
) -> BatchResult:
    tenant = require_tenant_id(tenant_id)
    if not 1 <= batch_size <= MAX_BATCH:
        raise ValueError(f"batch_size must be between 1 and {MAX_BATCH}")
    source, hit = adapter.source, fault or (lambda _point: None)
    stop: UnknownMappingError | None = None
    with psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn, conn.transaction():
        conn.execute(
            "INSERT INTO aisync.sync_checkpoints (tenant_id, source, position) VALUES (%s, %s, 0) "
            "ON CONFLICT DO NOTHING",
            (tenant, source),
        )
        row = conn.execute(
            "SELECT position FROM aisync.sync_checkpoints WHERE tenant_id = %s AND source = %s FOR UPDATE",
            (tenant, source),
        ).fetchone()
        if row is None:
            raise RuntimeError("checkpoint row missing after insert")
        result = BatchResult(start=int(row[0]), end=int(row[0]))
        for event in adapter.fetch(tenant, result.start, batch_size)[:batch_size]:
            if event.position <= result.end:
                raise SourceOrderError(f"position {event.position} does not follow {result.end}")
            try:
                mapper = registry.get(source, event.schema_version)
            except UnknownMappingError as exc:
                stop = exc  # keep the progress made so far, never go past this record
                break
            try:
                mapped = mapper.map(event)
            except Exception as exc:  # noqa: BLE001  a mapper bug is quarantined, never skipped silently
                mapped = Rejection(f"mapper error: {type(exc).__name__}")
            reason = mapped.reason if isinstance(mapped, Rejection) else validate_record(mapped)
            if reason is not None or isinstance(mapped, Rejection):
                _quarantine(conn, tenant, source, event, f"rejected: {reason}")
                result.rejected += 1
                result.end = event.position
                continue
            hit("before_apply")
            outcome = _apply_once(conn, tenant, source, mapper.mapping_version, mapped, sink)
            if outcome in ("applied", "duplicate"):
                setattr(result, outcome, getattr(result, outcome) + 1)
            else:
                _quarantine(conn, tenant, source, event, outcome)
                result.quarantined += 1
            result.end = event.position
        hit("after_apply")
        if result.end > result.start:
            conn.execute(
                "UPDATE aisync.sync_checkpoints SET position = %s, updated_at = now() "
                "WHERE tenant_id = %s AND source = %s",
                (result.end, tenant, source),
            )
        hit("after_checkpoint")
    if stop is not None:
        raise stop
    return result


def _apply_once(
    conn: psycopg.Connection, tenant: str, source: str, mapping_version: str, record: CanonicalRecord, sink: Sink
) -> str:
    """Claim the (record, version) once through the existing idempotency_claims table, then apply. Returns
    "applied", "duplicate", or a quarantine reason. Runs in a savepoint so a failure undoes only this record."""
    key = _digest(record.entity, record.record_key, str(record.version))
    content = _digest(json.dumps({"deleted": record.deleted, "fields": dict(record.fields)}, sort_keys=True))
    try:
        with conn.transaction():
            claimed = conn.execute(
                """
                INSERT INTO aisync.idempotency_claims (tenant_id, task_name, idempotency_key, payload_hash)
                VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING RETURNING 1
                """,
                (tenant, f"sync:{source}", key, content),
            ).fetchone()
            if claimed is None:
                stored = conn.execute(
                    "SELECT payload_hash FROM aisync.idempotency_claims "
                    "WHERE tenant_id = %s AND task_name = %s AND idempotency_key = %s",
                    (tenant, f"sync:{source}", key),
                ).fetchone()
                if stored is not None and stored[0] != content:
                    return "conflict: same version with different content"
                return "duplicate"
            return "applied" if sink.apply(conn, tenant, source, mapping_version, record) else "duplicate"
    except psycopg.OperationalError:
        raise  # connection trouble: the whole batch rolls back and the caller retries
    except psycopg.Error as exc:
        return f"apply failed: {type(exc).__name__}"
