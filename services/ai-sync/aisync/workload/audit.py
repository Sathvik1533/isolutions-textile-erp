"""Persist one protective action with an idempotent event identifier."""

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

import psycopg

from aisync.db import DB_CONNECT_TIMEOUT_SECONDS
from aisync.workload.controls import ProtectiveAction


@dataclass(frozen=True, slots=True)
class AuditEvent:
    event_id: UUID
    action: ProtectiveAction
    occurred_at: datetime
    tenant: str | None = None

    def __post_init__(self) -> None:
        if self.occurred_at.tzinfo is None or self.occurred_at.utcoffset() != UTC.utcoffset(None):
            raise ValueError("Audit event time must be UTC")


def write_event(database_url: str, event: AuditEvent) -> None:
    """Reuse the event identifier if persistence needs retry after an ambiguous commit."""
    with psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn:
        conn.execute("SET LOCAL statement_timeout = '5000ms'")
        conn.execute(
            """
            INSERT INTO aisync.protective_actions
                (event_id, class, tenant_id, reason, old_cap, new_cap, observed, occurred_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (event_id) DO NOTHING
            """,
            (
                event.event_id,
                event.action.category.value,
                event.tenant,
                event.action.reason,
                event.action.old_cap,
                event.action.new_cap,
                event.action.observed,
                event.occurred_at,
            ),
        )
