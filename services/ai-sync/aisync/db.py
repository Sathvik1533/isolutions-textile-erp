"""PostgreSQL helpers for ai-sync: schema initialization (migrator role) and bounded readiness ping."""

import os
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from alembic.config import Config

import psycopg

DB_CONNECT_TIMEOUT_SECONDS = 2
READY_STATEMENT_TIMEOUT_MS = 1500


def migration_config() -> "Config":
    from pathlib import Path

    from alembic.config import Config

    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
    return config


class SchemaVersionError(RuntimeError):
    """The service cannot safely operate against this database schema."""


def schema_revision(database_url: str) -> str | None:
    with psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn:
        conn.execute("SET statement_timeout = '1500ms'")
        if conn.execute("SELECT to_regclass('aisync.alembic_version')").fetchone() == (None,):
            return None
        rows = conn.execute("SELECT version_num FROM aisync.alembic_version").fetchall()
        return rows[0][0] if len(rows) == 1 else None


def require_schema_head(database_url: str) -> None:
    from alembic.script import ScriptDirectory

    expected = ScriptDirectory.from_config(migration_config()).get_current_head()
    if expected is None or schema_revision(database_url) != expected:
        raise SchemaVersionError("Database migration required: ai-sync schema is not at head")


def ensure_schema(database_url: str) -> None:
    """Run versioned migrations using the separately supplied owner credential."""
    from alembic import command

    config = migration_config()
    config.attributes["database_url"] = database_url
    command.upgrade(config, "head")


async def ping_db(database_url: str) -> None:
    """Bounded async readiness probe for PostgreSQL."""
    conn = await psycopg.AsyncConnection.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS)
    try:
        async with conn.transaction():
            await conn.execute(f"SET LOCAL statement_timeout = '{READY_STATEMENT_TIMEOUT_MS}ms'")
            await conn.execute("SELECT 1")
    finally:
        await conn.close()


if __name__ == "__main__":
    ensure_schema(os.environ["DATABASE_URL"])
