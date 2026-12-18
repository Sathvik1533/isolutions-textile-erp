"""Fixtures. The database is a throw-away private PostgreSQL (see README); keys are generated per test run."""

import os
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import FastAPI

from authsvc.app import create_app
from authsvc.config import Config, read_config
from authsvc.db import create_engine
from authsvc.keys import load_signing_key

# Order: explicit test URL, then the CI job's DATABASE_URL, then the local private PostgreSQL.
TEST_DATABASE_URL = (
    os.environ.get("AUTH_TEST_DATABASE_URL")
    or os.environ.get("DATABASE_URL")
    or "postgresql://postgres:change-me-test@127.0.0.1:54330/auth_test"
)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def write_ed25519_pem(path: Path) -> Path:
    pem = Ed25519PrivateKey.generate().private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    path.write_bytes(pem)
    return path


@pytest.fixture
def key_file(tmp_path: Path) -> Path:
    return write_ed25519_pem(tmp_path / "signing.pem")


@pytest.fixture
def env(key_file: Path) -> dict[str, str]:
    return {
        "APP_ENV": "ci",
        "DATABASE_URL": TEST_DATABASE_URL,
        "AUTH_SIGNING_KEY_FILE": str(key_file),
        "AUTH_SIGNING_KID": "test-1",
        "SERVICE_TOKEN_FROM_AUTH": "change-me-test-only",
    }


def build_app(environ: dict[str, str]) -> FastAPI:
    config: Config = read_config(environ)
    return create_app(
        config, load_signing_key(config.signing_key_file, config.signing_kid), create_engine(config.database_url)
    )


@pytest.fixture
async def client(env: dict[str, str]) -> AsyncIterator[httpx.AsyncClient]:
    app = build_app(env)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://auth") as c:
        yield c
    await app.state.engine.dispose()
