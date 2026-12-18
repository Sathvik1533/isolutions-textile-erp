"""Baseline of the existing synthetic idempotency tables."""

from typing import LiteralString

from alembic import op
from sqlalchemy import text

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


def validate_legacy() -> None:
    """Adopt only the exact historical column contract, never stamp an unknown shape."""
    expected = {
        "idempotency_claims": [
            ("tenant_id", "text", "NO", None),
            ("task_name", "text", "NO", None),
            ("idempotency_key", "text", "NO", None),
            ("payload_hash", "text", "NO", None),
            ("claimed_at", "timestamp with time zone", "NO", "now()"),
        ],
        "mock_effects": [
            ("id", "bigint", "NO", "nextval('mock_effects_id_seq'::regclass)"),
            ("tenant_id", "text", "NO", None),
            ("idempotency_key", "text", "NO", None),
            ("effect_count", "integer", "NO", "1"),
            ("created_at", "timestamp with time zone", "NO", "now()"),
        ],
    }
    keys = {
        "idempotency_claims": "PRIMARY KEY (tenant_id, task_name, idempotency_key)",
        "mock_effects": "PRIMARY KEY (id)",
    }
    connection = op.get_bind()
    for table, columns in expected.items():
        rows = connection.execute(
            text(
                "SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns "
                "WHERE table_schema='aisync' AND table_name=:table ORDER BY ordinal_position"
            ),
            {"table": table},
        ).fetchall()
        if not rows:
            continue
        actual = [
            (name, datatype, nullable, default.replace("aisync.", "") if default else default)
            for name, datatype, nullable, default in rows
        ]
        constraints = (
            connection.execute(
                text(
                    "SELECT pg_get_constraintdef(k.oid) FROM pg_constraint k "
                    "JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace "
                    "WHERE n.nspname='aisync' AND c.relname=:table ORDER BY 1"
                ),
                {"table": table},
            )
            .scalars()
            .all()
        )
        if actual != columns or constraints != [keys[table]]:
            raise RuntimeError("Existing ai-sync table is incompatible with the baseline")


def upgrade() -> None:
    validate_legacy()
    for statement in SCHEMA_SQL:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE aisync.mock_effects")
    op.execute("DROP TABLE aisync.idempotency_claims")
