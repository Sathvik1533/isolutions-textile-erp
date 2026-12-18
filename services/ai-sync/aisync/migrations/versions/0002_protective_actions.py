"""Append-only runtime audit of automatic workload actions."""

from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE aisync.protective_actions (
            event_id UUID PRIMARY KEY,
            class TEXT NOT NULL CHECK (class IN ('auth', 'report', 'sync', 'export', 'ai')),
            tenant_id TEXT,
            reason TEXT NOT NULL CHECK (reason IN ('pressure_high', 'pressure_recovered')),
            old_cap INTEGER NOT NULL CHECK (old_cap BETWEEN 1 AND 4096),
            new_cap INTEGER NOT NULL CHECK (new_cap BETWEEN 1 AND 4096 AND new_cap <> old_cap),
            observed INTEGER NOT NULL CHECK (observed BETWEEN 0 AND 100),
            occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
        )
    """)
    op.execute("REVOKE ALL ON aisync.protective_actions FROM PUBLIC, aisync_app")
    op.execute("GRANT SELECT, INSERT ON aisync.protective_actions TO aisync_app")


def downgrade() -> None:
    op.execute("DROP TABLE aisync.protective_actions")
