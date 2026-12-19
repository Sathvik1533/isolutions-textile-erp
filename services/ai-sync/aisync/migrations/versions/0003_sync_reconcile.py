"""T13a slice 2: reconciliation runs. Counts and checksums only, never record keys or field values.

The runtime role may add runs and read them but never change or remove one.
"""

from typing import LiteralString

from alembic import op

revision = "0003"
down_revision = "0002"

UPGRADE: tuple[LiteralString, ...] = (
    """
    CREATE TABLE aisync.sync_reconcile_runs (
        id BIGSERIAL PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        source TEXT NOT NULL,
        position BIGINT NOT NULL CHECK (position >= 0),
        source_count BIGINT NOT NULL CHECK (source_count >= 0),
        sink_count BIGINT NOT NULL CHECK (sink_count >= 0),
        missing BIGINT NOT NULL CHECK (missing >= 0),
        extra BIGINT NOT NULL CHECK (extra >= 0),
        mismatched BIGINT NOT NULL CHECK (mismatched >= 0),
        source_checksum TEXT NOT NULL,
        sink_checksum TEXT NOT NULL,
        checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX sync_reconcile_runs_latest ON aisync.sync_reconcile_runs (tenant_id, source, checked_at DESC)",
    "GRANT SELECT, INSERT ON aisync.sync_reconcile_runs TO aisync_app",
    "REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.sync_reconcile_runs FROM aisync_app",
    "GRANT USAGE ON SEQUENCE aisync.sync_reconcile_runs_id_seq TO aisync_app",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE aisync.sync_reconcile_runs")
