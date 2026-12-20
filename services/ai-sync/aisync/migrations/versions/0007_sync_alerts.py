"""T14 slice 2: the connector's reported version, and one open row per site-scoped sync alert.

The runtime worker raises and clears alerts itself, so it may insert, update and delete them; nothing else.
"""

from typing import LiteralString

from alembic import op

revision = "0007"
down_revision = "0006"

UPGRADE: tuple[LiteralString, ...] = (
    "ALTER TABLE aisync.sync_site_status ADD COLUMN connector_version TEXT "
    "CHECK (char_length(connector_version) <= 32)",
    """
    CREATE TABLE aisync.sync_alerts (
        site_id TEXT NOT NULL REFERENCES aisync.sync_sites (site_id),
        kind TEXT NOT NULL CHECK (kind IN ('offline', 'connector_upgrade', 'sync_blocked', 'sync_lag')),
        since TIMESTAMPTZ NOT NULL,
        detail TEXT NOT NULL CHECK (char_length(detail) <= 500),
        PRIMARY KEY (site_id, kind)
    )
    """,
    "GRANT SELECT, INSERT, UPDATE, DELETE ON aisync.sync_alerts TO aisync_app",
    "REVOKE TRUNCATE, REFERENCES, TRIGGER ON aisync.sync_alerts FROM aisync_app",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE aisync.sync_alerts")
    op.execute("ALTER TABLE aisync.sync_site_status DROP COLUMN connector_version")
