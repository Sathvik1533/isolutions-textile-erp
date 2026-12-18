"""Baseline of the existing synthetic idempotency tables."""

from typing import LiteralString

from alembic import op

revision = "0001"
down_revision = None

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
    """
    GRANT SELECT, INSERT ON aisync.idempotency_claims TO aisync_app
    """,
    """
    REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.idempotency_claims FROM aisync_app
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


def upgrade() -> None:
    for statement in SCHEMA_SQL:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE aisync.mock_effects")
    op.execute("DROP TABLE aisync.idempotency_claims")
