"""PostgreSQL helpers for ai-sync: schema initialization (migrator role) and bounded readiness ping."""

import os
from typing import LiteralString

import psycopg

DB_CONNECT_TIMEOUT_SECONDS = 2
READY_STATEMENT_TIMEOUT_MS = 1500

SCHEMA_SQL: tuple[LiteralString, ...] = (
    """
    CREATE TABLE IF NOT EXISTS aisync.idempotency_claims (
        tenant_id TEXT NOT NULL,
        task_name TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, task_name, idempotency_key)
    )
    """,
    # Least privilege (TECH-DEBT D06): the runtime role may only INSERT and SELECT claims. If it could UPDATE or
    # DELETE them, a bug or a compromise could erase a claim and let a duplicate effect through. Runs as the table
    # owner on every start, so it also corrects the default privileges that bootstrap.sh grants to new tables.
    """
    DO $$
    BEGIN
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'aisync_app') THEN
            REVOKE UPDATE, DELETE, TRUNCATE ON aisync.idempotency_claims FROM aisync_app;
        END IF;
    END
    $$
    """,
    """
    CREATE TABLE IF NOT EXISTS aisync.mock_effects (
        id BIGSERIAL PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        effect_count INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
)


def ensure_schema(database_url: str) -> None:
    """Create aisync tables idempotently using the migrator role."""
    with (
        psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn,
        conn.transaction(),
    ):
        for stmt in SCHEMA_SQL:
            conn.execute(stmt)


async def ping_db(database_url: str) -> None:
    """Bounded async readiness probe for PostgreSQL."""
    conn = await psycopg.AsyncConnection.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS)
    try:
        async with conn.transaction():
            await conn.execute(f"SET LOCAL statement_timeout = '{READY_STATEMENT_TIMEOUT_MS}ms'")
            await conn.execute("SELECT 1")
    finally:
        await conn.close()


if __name__ == "__main__":
    ensure_schema(os.environ["DATABASE_URL"])
