"""T13d: scheduled sync. Received connector events (T13c slice 2) are applied by the T13a engine without a manual run.

Celery beat calls `due_tenants` every interval and queues one `run_tenant` per tenant with unapplied records. A run
holds a non-blocking per-tenant lock, applies bounded batches until caught up or out of budget, retries connection
failures with backoff and jitter, and records its outcome on the tenant's sync checkpoint.
"""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass

import psycopg

from aisync.db import DB_CONNECT_TIMEOUT_SECONDS
from aisync.idempotency import require_tenant_id
from aisync.sync.engine import PostgresSink, SourceOrderError, sync_batch
from aisync.sync.ingest import IngestedSource
from aisync.sync.registry import MapperRegistry, UnknownMappingError
from aisync.sync.retry import SyncGaveUp, run_with_retries

log = logging.getLogger("aisync.sync")
SOURCE = IngestedSource.source
BATCH_SIZE = 500
BUDGET_SECONDS = 40.0  # under the 60 s task soft limit (celery_app.SOFT_TIME_LIMIT_SECONDS)
MAX_BATCHES = 50


@dataclass
class Run:
    tenant_id: str
    status: str  # caught_up | budget | busy | blocked | failed
    applied: int = 0
    batches: int = 0
    error: str | None = None


def live_registry() -> MapperRegistry:
    # shortcut: no live mapping until the real ERP schema (T13b); runs stop as "blocked", nothing is guessed
    return MapperRegistry()


def lock_key(tenant_id: str) -> str:
    return "aisync.sync:" + tenant_id


def due_tenants(database_url: str) -> list[str]:
    """Tenants with a connector site and received records (not stream.* control events) past their checkpoint."""
    with psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn:
        rows = conn.execute(
            """
            SELECT DISTINCT s.tenant_id FROM aisync.sync_sites s
            WHERE EXISTS (
                SELECT 1 FROM aisync.ingest_events e
                WHERE e.tenant_id = s.tenant_id AND e.event_type NOT LIKE 'stream.%%'
                  AND e.seq > COALESCE((SELECT c.position FROM aisync.sync_checkpoints c
                                        WHERE c.tenant_id = s.tenant_id AND c.source = %s), 0)
            )
            ORDER BY 1
            """,
            (SOURCE,),
        ).fetchall()
    return [r[0] for r in rows]


def run_tenant(
    database_url: str,
    tenant_id: str,
    registry: MapperRegistry,
    *,
    batch_size: int = BATCH_SIZE,
    budget: float = BUDGET_SECONDS,
    max_batches: int = MAX_BATCHES,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], object] = time.sleep,
) -> Run:
    tenant = require_tenant_id(tenant_id)
    with psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS, autocommit=True) as lock:
        # A session lock on its own connection: released when the run ends or its process dies.
        row = lock.execute("SELECT pg_try_advisory_lock(hashtextextended(%s, 0))", (lock_key(tenant),)).fetchone()
        if not (row and row[0]):
            return Run(tenant, "busy")
        run = Run(tenant, "budget")
        adapter, sink, start = IngestedSource(database_url), PostgresSink(), clock()
        try:
            while run.batches < max_batches:
                result = run_with_retries(
                    lambda: sync_batch(
                        database_url,
                        tenant_id=tenant,
                        adapter=adapter,
                        registry=registry,
                        sink=sink,
                        batch_size=batch_size,
                    ),
                    sleep=sleep,
                )
                run.batches += 1
                run.applied += result.applied
                if result.processed < batch_size:
                    run.status = "caught_up"
                    break
                if clock() - start >= budget:
                    break
        except UnknownMappingError as exc:
            run.status, run.error = "blocked", str(exc)
        except SyncGaveUp:
            run.status, run.error = "failed", "database unavailable"
        except SourceOrderError:
            run.status, run.error = "failed", "source order error"
        _record(database_url, run)
    return run


def _record(database_url: str, run: Run) -> None:
    """Store the outcome on the checkpoint row (created at position 0 if no batch ever committed); log changes only."""
    error = run.error[:500] if run.error else None
    with psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn, conn.transaction():
        before = conn.execute(
            "SELECT last_error FROM aisync.sync_checkpoints WHERE tenant_id = %s AND source = %s FOR UPDATE",
            (run.tenant_id, SOURCE),
        ).fetchone()
        conn.execute(
            """
            INSERT INTO aisync.sync_checkpoints (tenant_id, source, position, last_run_at, last_error)
            VALUES (%s, %s, 0, now(), %s)
            ON CONFLICT (tenant_id, source) DO UPDATE SET last_run_at = now(), last_error = EXCLUDED.last_error
            """,
            (run.tenant_id, SOURCE, error),
        )
    previous = before[0] if before else None
    if error and error != previous:
        log.warning("sync blocked or failed", extra={"tenant_id": run.tenant_id, "status": run.status, "error": error})
    elif previous and not error:
        log.info("sync recovered", extra={"tenant_id": run.tenant_id})
