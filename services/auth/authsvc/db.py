"""Database connection and pool only. Models, queries and migrations live in their own modules (DECISIONS #44)."""

import asyncio

from sqlalchemy import text
from sqlalchemy.engine import URL
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

# shortcut: fixed pool size and timeouts for every environment; make them configurable when T32 load tests need it.
POOL_SIZE = 5
POOL_TIMEOUT_SECONDS = 2  # wait for a free pooled connection
CONNECT_TIMEOUT_SECONDS = 2  # TCP + authentication to PostgreSQL
READY_STATEMENT_TIMEOUT = "1500ms"
READY_TOTAL_SECONDS = 3.0  # hard ceiling for the whole readiness check


def create_engine(url: URL) -> AsyncEngine:
    # The pool connects lazily on first use, so creating the engine opens no connection.
    return create_async_engine(
        url,
        pool_size=POOL_SIZE,
        max_overflow=0,  # a fixed budget: POOL_SIZE connections per process, never more
        pool_timeout=POOL_TIMEOUT_SECONDS,
        pool_pre_ping=True,  # drop connections that died while idle (e.g. after a database restart)
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )


async def ping(engine: AsyncEngine) -> None:
    """Raise if PostgreSQL does not answer within READY_TOTAL_SECONDS."""
    async with asyncio.timeout(READY_TOTAL_SECONDS), engine.begin() as conn:
        await conn.execute(text(f"SET LOCAL statement_timeout = '{READY_STATEMENT_TIMEOUT}'"))
        await conn.execute(text("SELECT 1"))
