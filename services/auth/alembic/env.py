"""Alembic environment for the PostgreSQL `authsvc` schema.

Reads DATABASE_URL directly so the migrator container never needs signing keys, Valkey, or service tokens.
Creates schema `authsvc` only when absent (compatible with both Compose `auth_migrator` and CI `erp_ci`).
"""

from __future__ import annotations

import os
from logging.config import fileConfig

from sqlalchemy import create_engine, pool, text
from sqlalchemy.engine import make_url

from alembic import context
from authsvc.models import metadata as target_metadata

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)


def _database_url() -> str:
    raw = os.environ.get("DATABASE_URL", "").strip() or (config.get_main_option("sqlalchemy.url") or "").strip()
    if not raw:
        raise RuntimeError("DATABASE_URL must be set to run auth Alembic migrations")
    url = make_url(raw)
    if url.get_backend_name() != "postgresql":
        raise RuntimeError("DATABASE_URL must be a postgresql URL")
    return url.set(drivername="postgresql+psycopg").render_as_string(hide_password=False)


def _include_object(
    _obj: object,
    _name: str | None,
    type_: str,
    _reflected: bool,
    _compare_to: object,
) -> bool:
    if type_ == "table":
        schema = getattr(_obj, "schema", None)
        return schema == "authsvc"
    return True


def run_migrations_offline() -> None:
    url = _database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        version_table_schema="authsvc",
        include_schemas=True,
        include_object=_include_object,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = create_engine(_database_url(), poolclass=pool.NullPool)
    try:
        with connectable.connect() as connection:
            exists = connection.execute(
                text("SELECT 1 FROM information_schema.schemata WHERE schema_name = 'authsvc'")
            ).scalar()
            if not exists:
                connection.execute(text("CREATE SCHEMA authsvc"))
            if connection.in_transaction():
                connection.commit()

            context.configure(
                connection=connection,
                target_metadata=target_metadata,
                version_table_schema="authsvc",
                include_schemas=True,
                include_object=_include_object,
            )
            with context.begin_transaction():
                context.run_migrations()
    finally:
        connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
