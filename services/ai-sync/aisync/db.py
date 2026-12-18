"""PostgreSQL helpers for ai-sync: schema initialization (migrator role) and bounded readiness ping."""

import os

import psycopg

DB_CONNECT_TIMEOUT_SECONDS = 2
READY_STATEMENT_TIMEOUT_MS = 1500

HEAD_REVISION = "0001"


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
    if schema_revision(database_url) != HEAD_REVISION:
        raise SchemaVersionError("Database migration required: ai-sync schema is not at head")


def ensure_schema(database_url: str) -> None:
    """Run versioned migrations using the separately supplied owner credential."""
    from pathlib import Path

    from alembic import command
    from alembic.config import Config

    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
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
