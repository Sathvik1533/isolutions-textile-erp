"""Initial PostgreSQL `authsvc` schema tables, indexes, and append-only least-privilege revokes.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-18 00:00:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "device_session",
        sa.Column("sid", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("cep", sa.Integer(), nullable=False),
        sa.Column("device_label", sa.Text(), nullable=False, server_default=sa.text("''")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoke_reason", sa.Text(), nullable=True),
        schema="authsvc",
    )
    op.create_index(
        "device_session_active_user",
        "device_session",
        ["user_id"],
        unique=False,
        schema="authsvc",
        postgresql_where=sa.text("revoked_at IS NULL"),
    )

    op.create_table(
        "refresh_token",
        sa.Column("token_hash", sa.LargeBinary(), primary_key=True),
        sa.Column(
            "sid",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("authsvc.device_session.sid", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        schema="authsvc",
    )
    op.create_index("refresh_token_sid_idx", "refresh_token", ["sid"], unique=False, schema="authsvc")

    op.create_table(
        "pending_cache_invalidation",
        sa.Column("sid", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        schema="authsvc",
    )

    op.create_table(
        "audit_event",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("event", sa.Text(), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("sid", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("request_id", sa.Text(), nullable=True),
        sa.Column("detail", sa.Text(), nullable=True),
        schema="authsvc",
    )
    op.create_index("audit_event_user_at_idx", "audit_event", ["user_id", "at"], unique=False, schema="authsvc")

    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'auth_app') THEN
                REVOKE UPDATE, DELETE, TRUNCATE ON authsvc.audit_event FROM auth_app;
                REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON authsvc.alembic_version FROM auth_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.drop_index("audit_event_user_at_idx", table_name="audit_event", schema="authsvc")
    op.drop_table("audit_event", schema="authsvc")
    op.drop_table("pending_cache_invalidation", schema="authsvc")
    op.drop_index("refresh_token_sid_idx", table_name="refresh_token", schema="authsvc")
    op.drop_table("refresh_token", schema="authsvc")
    op.drop_index("device_session_active_user", table_name="device_session", schema="authsvc")
    op.drop_table("device_session", schema="authsvc")
