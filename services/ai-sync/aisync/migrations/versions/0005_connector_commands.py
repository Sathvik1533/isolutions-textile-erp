"""T14 slice 1: control commands for the connector and its last-seen status.

Commands are created only with the owner credential. The runtime role reads them and fills in the acknowledgement
columns, nothing else. stream.rebuild rows are an audit of a cloud-side checkpoint reset and are never served.
"""

from typing import LiteralString

from alembic import op

revision = "0005"
down_revision = "0004"

UPGRADE: tuple[LiteralString, ...] = (
    """
    CREATE TABLE aisync.connector_commands (
        command_id UUID PRIMARY KEY,
        site_id TEXT NOT NULL REFERENCES aisync.sync_sites (site_id),
        kind TEXT NOT NULL CHECK (kind IN ('ping', 'source.verify', 'stream.rebuild')),
        args JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(args) = 'object'),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'rejected')),
        detail TEXT CHECK (char_length(detail) <= 200),
        result JSONB CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        acked_at TIMESTAMPTZ,
        CHECK ((status = 'pending') = (acked_at IS NULL))
    )
    """,
    "CREATE INDEX connector_commands_pending ON aisync.connector_commands (site_id, created_at) "
    "WHERE status = 'pending'",
    """
    CREATE TABLE aisync.sync_site_status (
        site_id TEXT PRIMARY KEY REFERENCES aisync.sync_sites (site_id),
        last_seen_at TIMESTAMPTZ NOT NULL
    )
    """,
    "GRANT SELECT ON aisync.connector_commands TO aisync_app",
    "GRANT UPDATE (status, detail, result, acked_at) ON aisync.connector_commands TO aisync_app",
    "REVOKE INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.connector_commands FROM aisync_app",
    "GRANT SELECT, INSERT, UPDATE ON aisync.sync_site_status TO aisync_app",
    "REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.sync_site_status FROM aisync_app",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE aisync.sync_site_status")
    op.execute("DROP TABLE aisync.connector_commands")
