"""T13d: the scheduled sync's last run and last error per (tenant, source), for alerts and the app's sync status.

Columns only; the runtime role already has SELECT, INSERT, UPDATE on sync_checkpoints and the forward-only trigger
still guards position.
"""

from typing import LiteralString

from alembic import op

revision = "0006"
down_revision = "0005"

UPGRADE: tuple[LiteralString, ...] = (
    "ALTER TABLE aisync.sync_checkpoints ADD COLUMN last_run_at TIMESTAMPTZ",
    "ALTER TABLE aisync.sync_checkpoints ADD COLUMN last_error TEXT CHECK (char_length(last_error) <= 500)",
)


def upgrade() -> None:
    for statement in UPGRADE:
        op.execute(statement)


def downgrade() -> None:
    op.execute("ALTER TABLE aisync.sync_checkpoints DROP COLUMN last_error")
    op.execute("ALTER TABLE aisync.sync_checkpoints DROP COLUMN last_run_at")
