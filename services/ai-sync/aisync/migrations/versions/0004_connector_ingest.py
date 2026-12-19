"""T13c slice 2: connector sites, ingestion checkpoints, received batches and events.

The runtime role may read site credentials (to authenticate) but never create or change one; it may add received
batches and events but never change or remove them; it moves checkpoints but never deletes them.
"""

from typing import LiteralString

from alembic import op

revision = "0004"
down_revision = "0003"

UPGRADE: tuple[LiteralString, ...] = (
    """
    CREATE TABLE aisync.sync_sites (
        site_id TEXT PRIMARY KEY CHECK (site_id ~ '^[A-Za-z0-9._-]{1,64}$'),
        tenant_id TEXT NOT NULL CHECK (tenant_id ~ '^[A-Za-z0-9._-]{1,64}$'),
        secret_hash BYTEA NOT NULL CHECK (octet_length(secret_hash) = 32),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        rotated_at TIMESTAMPTZ,
        revoked_at TIMESTAMPTZ
    )
    """,
    """
    CREATE TABLE aisync.ingest_checkpoints (
        site_id TEXT NOT NULL REFERENCES aisync.sync_sites (site_id),
        stream TEXT NOT NULL,
        source_epoch TEXT NOT NULL,
        position TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (site_id, stream)
    )
    """,
    """
    CREATE TABLE aisync.ingest_batches (
        site_id TEXT NOT NULL REFERENCES aisync.sync_sites (site_id),
        batch_id UUID NOT NULL,
        stream TEXT NOT NULL,
        source_epoch TEXT NOT NULL,
        from_position TEXT,
        to_position TEXT NOT NULL,
        event_count INTEGER NOT NULL CHECK (event_count >= 0),
        received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (site_id, batch_id)
    )
    """,
    """
    CREATE TABLE aisync.ingest_events (
        seq BIGSERIAL PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        site_id TEXT NOT NULL REFERENCES aisync.sync_sites (site_id),
        event_id UUID NOT NULL,
        batch_id UUID NOT NULL,
        stream TEXT NOT NULL,
        source_epoch TEXT NOT NULL,
        position TEXT NOT NULL,
        source_seq BIGINT,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        doc_version BIGINT NOT NULL,
        schema_version INTEGER NOT NULL,
        occurred_at TEXT,
        payload JSONB,
        payload_error TEXT,
        received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (site_id, event_id)
    )
    """,
    "CREATE INDEX ingest_events_tenant_seq ON aisync.ingest_events (tenant_id, seq)",
    "GRANT SELECT ON aisync.sync_sites TO aisync_app",
    "REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.sync_sites FROM aisync_app",
    "GRANT SELECT, INSERT, UPDATE ON aisync.ingest_checkpoints TO aisync_app",
    "REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.ingest_checkpoints FROM aisync_app",
    "GRANT SELECT, INSERT ON aisync.ingest_batches, aisync.ingest_events TO aisync_app",
    "REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.ingest_batches FROM aisync_app",
    "REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.ingest_events FROM aisync_app",
    "GRANT USAGE ON SEQUENCE aisync.ingest_events_seq_seq TO aisync_app",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE aisync.ingest_events")
    op.execute("DROP TABLE aisync.ingest_batches")
    op.execute("DROP TABLE aisync.ingest_checkpoints")
    op.execute("DROP TABLE aisync.sync_sites")
