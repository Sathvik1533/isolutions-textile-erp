"""SQLAlchemy Core schema definitions for PostgreSQL `authsvc` schema (shared by Alembic and async store)."""

from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    MetaData,
    Table,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PGUUID

metadata = MetaData(schema="authsvc")

device_session = Table(
    "device_session",
    metadata,
    Column("sid", PGUUID(as_uuid=True), primary_key=True),
    Column("user_id", PGUUID(as_uuid=True), nullable=False),
    Column("tenant_id", PGUUID(as_uuid=True), nullable=False),
    Column("cep", Integer, nullable=False),
    Column("device_label", Text, nullable=False, server_default=text("''")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("last_activity_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("revoked_at", DateTime(timezone=True), nullable=True),
    Column("revoke_reason", Text, nullable=True),
    Index("device_session_active_user", "user_id", postgresql_where=text("revoked_at IS NULL")),
)

refresh_token = Table(
    "refresh_token",
    metadata,
    Column("token_hash", LargeBinary, primary_key=True),
    Column(
        "sid",
        PGUUID(as_uuid=True),
        ForeignKey("authsvc.device_session.sid", ondelete="CASCADE"),
        nullable=False,
    ),
    Column("issued_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("used_at", DateTime(timezone=True), nullable=True),
    Index("refresh_token_sid_idx", "sid"),
)

pending_cache_invalidation = Table(
    "pending_cache_invalidation",
    metadata,
    Column("sid", PGUUID(as_uuid=True), primary_key=True),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)

audit_event = Table(
    "audit_event",
    metadata,
    Column("id", BigInteger, primary_key=True, autoincrement=True),
    Column("at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("event", Text, nullable=False),
    Column("user_id", PGUUID(as_uuid=True), nullable=True),
    Column("sid", PGUUID(as_uuid=True), nullable=True),
    Column("request_id", Text, nullable=True),
    Column("detail", Text, nullable=True),
    Index("audit_event_user_at_idx", "user_id", "at"),
)
