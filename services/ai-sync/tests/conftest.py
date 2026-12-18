"""Fixtures. No test needs a real Valkey: broker behaviour is proven in CI (slices 7 and 9), not faked."""

import pytest
from fastapi import FastAPI

from aisync import broker
from aisync.app import create_app
from aisync.config import read_config

# Port 1 is never listening, so a real client against it models "Valkey is down" without touching anything.
DEAD_BROKER = "redis://:change-me-test@127.0.0.1:1/0"
DEAD_DB = "postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test"


async def ok_db_ping(_url: str) -> None:
    return None


class FakeBroker:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.closed = False

    async def ping(self) -> bool:
        if self.error:
            raise self.error
        return True

    async def aclose(self) -> None:
        self.closed = True


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def env() -> dict[str, str]:
    return {"APP_ENV": "ci", "VALKEY_BROKER_URL": DEAD_BROKER, "DATABASE_URL": DEAD_DB}


def build_app(
    environ: dict[str, str],
    client: object | None = None,
    db_ping: object | None = None,
) -> FastAPI:
    config = read_config(environ)
    return create_app(
        config,
        client or broker.create_client(config.broker_url),  # type: ignore[arg-type]
        db_ping=db_ping,  # type: ignore[arg-type]
    )
