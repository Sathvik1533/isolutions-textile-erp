"""T13a slice 1: sync checkpoints, quarantine and the synthetic canonical record sink.

The runtime role may read, insert and move checkpoints forward but never delete them (a trigger refuses moving one
backwards, even for the owner); it may add to the quarantine but never change or remove what is there.
"""

from typing import LiteralString

from alembic import op

revision = "0002"
down_revision = "0001"

UPGRADE: tuple[LiteralString, ...] = (
    """
    CREATE TABLE aisync.sync_checkpoints (
        tenant_id TEXT NOT NULL,
        source TEXT NOT NULL,
        position BIGINT NOT NULL CHECK (position >= 0),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, source)
    )
    """,
    """
    CREATE FUNCTION aisync.sync_checkpoint_forward_only() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog AS $$
    BEGIN
        IF NEW.tenant_id <> OLD.tenant_id OR NEW.source <> OLD.source OR NEW.position < OLD.position THEN
            RAISE EXCEPTION 'sync checkpoint can only move forward';
        END IF;
        RETURN NEW;
    END $$
    """,
    """
    CREATE TRIGGER sync_checkpoint_forward_only BEFORE UPDATE ON aisync.sync_checkpoints
    FOR EACH ROW EXECUTE FUNCTION aisync.sync_checkpoint_forward_only()
    """,
    """
    CREATE TABLE aisync.sync_records (
        tenant_id TEXT NOT NULL,
        source TEXT NOT NULL,
        entity TEXT NOT NULL,
        record_key TEXT NOT NULL,
        version BIGINT NOT NULL CHECK (version >= 1),
        deleted BOOLEAN NOT NULL,
        fields JSONB NOT NULL,
        mapping_version TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, source, entity, record_key)
    )
    """,
    """
    CREATE TABLE aisync.sync_quarantine (
        id BIGSERIAL PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        source TEXT NOT NULL,
        position BIGINT NOT NULL,
        entity TEXT NOT NULL,
        record_key TEXT NOT NULL,
        reason TEXT NOT NULL,
        payload JSONB NOT NULL,
        quarantined_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX sync_quarantine_tenant_source ON aisync.sync_quarantine (tenant_id, source, position)",
    "GRANT SELECT, INSERT, UPDATE ON aisync.sync_checkpoints, aisync.sync_records TO aisync_app",
    "REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.sync_checkpoints, aisync.sync_records FROM aisync_app",
    "GRANT SELECT, INSERT ON aisync.sync_quarantine TO aisync_app",
    "REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON aisync.sync_quarantine FROM aisync_app",
    "GRANT USAGE ON SEQUENCE aisync.sync_quarantine_id_seq TO aisync_app",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE aisync.sync_quarantine")
    op.execute("DROP TABLE aisync.sync_records")
    op.execute("DROP TABLE aisync.sync_checkpoints")
    op.execute("DROP FUNCTION aisync.sync_checkpoint_forward_only()")
