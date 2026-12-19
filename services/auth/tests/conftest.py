"""Fixtures. The database is a throw-away private PostgreSQL (see README); keys are generated per test run."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
import jwt
import psycopg
import pytest
import redis.asyncio as aioredis
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import FastAPI

from authsvc.app import create_app
from authsvc.config import Config, read_config
from authsvc.db import create_engine
from authsvc.keys import KeyRing, load_signing_key
from authsvc.rate_limiter import LoginRateLimiter
from authsvc.verifier import MockErpVerifier

SERVICE_ROOT = Path(__file__).resolve().parents[1]

# Order: explicit test URL, then the CI job's DATABASE_URL, then the local private PostgreSQL.
TEST_DATABASE_URL = (
    os.environ.get("AUTH_TEST_DATABASE_URL")
    or os.environ.get("DATABASE_URL")
    or "postgresql://postgres:change-me-test@127.0.0.1:54330/auth_test"
)
TEST_VALKEY_URL = (
    os.environ.get("AUTH_TEST_VALKEY_URL") or os.environ.get("VALKEY_SESSION_URL") or "redis://127.0.0.1:6379/0"
)
DEAD_VALKEY_URL = "redis://127.0.0.1:1/0"
SYNTHETIC_PASSWORD = "correct-horse-1"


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
        "SERVICE_TOKEN_FROM_CORE": "change-me-core-only",
        "VALKEY_SESSION_URL": TEST_VALKEY_URL,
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
    if app.state.valkey is not None:
        await app.state.valkey.aclose()
    await app.state.core_http.aclose()


@pytest.fixture(scope="session")
def migrated_auth_db() -> str:
    res = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=SERVICE_ROOT,
        env={"PATH": os.environ["PATH"], "DATABASE_URL": TEST_DATABASE_URL},
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert res.returncode == 0, f"alembic upgrade head failed: {res.stderr}\n{res.stdout}"
    return TEST_DATABASE_URL


@dataclass
class FakeCoreUser:
    user_id: uuid.UUID
    tenant_id: uuid.UUID
    erp_user_ref: str
    site: str
    cep: int = 1
    pep: int = 1
    is_active: bool = True
    is_deleted: bool = False
    has_membership: bool = True
    hard_deleted: bool = False


@dataclass
class FakeCoreDirectory:
    expected_service_token: str = "change-me-test-only"
    down: bool = False
    force_status: int | None = None
    force_raw_body: bytes | None = None
    force_content_type: str = "application/json"
    users: dict[str, FakeCoreUser] = field(default_factory=dict)

    def by_ref(self, ref: str, site: str) -> FakeCoreUser | None:
        for u in self.users.values():
            if u.erp_user_ref == ref and u.site == site and not u.hard_deleted:
                return u
        return None

    def by_id(self, user_id: str) -> FakeCoreUser | None:
        for u in self.users.values():
            if str(u.user_id) == user_id and not u.hard_deleted:
                return u
        return None

    def transport(self) -> httpx.MockTransport:
        def handler(request: httpx.Request) -> httpx.Response:
            rid = request.headers.get("X-Request-ID", "")
            if self.down:
                raise httpx.ConnectError("core service down", request=request)
            if request.headers.get("X-Service-Token", "") != self.expected_service_token:
                return httpx.Response(
                    401,
                    json={"code": "SERVICE_UNAUTHORIZED", "status": 401, "request_id": rid},
                    headers={"X-Request-ID": rid},
                )
            if self.force_status is not None:
                return httpx.Response(
                    self.force_status,
                    content=self.force_raw_body or b"{}",
                    headers={"X-Request-ID": rid, "Content-Type": self.force_content_type},
                )
            path = request.url.path
            if path == "/internal/v1/identity/resolve":
                body = json.loads(request.content.decode("utf-8"))
                u = self.by_ref(body["erp_user_ref"], body["site"])
                if u is None or not u.is_active or u.is_deleted or not u.has_membership:
                    return httpx.Response(
                        404,
                        json={"code": "NOT_FOUND", "status": 404, "request_id": rid},
                        headers={"X-Request-ID": rid},
                    )
                return httpx.Response(
                    200,
                    json={
                        "user_id": str(u.user_id),
                        "tenant_id": str(u.tenant_id),
                        "cep": u.cep,
                        "pep": u.pep,
                    },
                    headers={"X-Request-ID": rid},
                )
            if path.startswith("/internal/v1/identity/users/"):
                user_id = path.rsplit("/", 1)[-1]
                tenant = request.url.params.get("tenant", "")
                u = self.by_id(user_id)
                if u is None or str(u.tenant_id) != tenant or not u.is_active or u.is_deleted or not u.has_membership:
                    return httpx.Response(200, json={"active": False}, headers={"X-Request-ID": rid})
                return httpx.Response(
                    200,
                    json={"active": True, "cep": u.cep, "pep": u.pep},
                    headers={"X-Request-ID": rid},
                )
            return httpx.Response(404, json={"code": "NOT_FOUND"}, headers={"X-Request-ID": rid})

        return httpx.MockTransport(handler)


class AuthHarness:
    def __init__(
        self,
        app: FastAPI,
        client: httpx.AsyncClient,
        valkey: aioredis.Redis,
        core_dir: FakeCoreDirectory,
        db_url: str,
    ) -> None:
        self.app = app
        self.client = client
        self.valkey = valkey
        self.core_dir = core_dir
        self.db_url = db_url
        self.dead_valkey: aioredis.Redis | None = None

    @property
    def keyring(self) -> KeyRing:
        return self.app.state.keyring  # type: ignore[no-any-return]

    @property
    def verifier(self) -> MockErpVerifier:
        return self.app.state.verifier  # type: ignore[no-any-return]

    @property
    def config(self) -> Config:
        return self.app.state.config  # type: ignore[no-any-return]

    async def login(self, username: str = "clerk", password: str = SYNTHETIC_PASSWORD, **extra: Any) -> httpx.Response:
        return await self.client.post("/api/v1/auth/login", json={"username": username, "password": password, **extra})

    async def tokens(self, username: str = "clerk", password: str = SYNTHETIC_PASSWORD, **extra: Any) -> dict[str, Any]:
        r = await self.login(username, password, **extra)
        assert r.status_code == 200, r.text
        return r.json()  # type: ignore[no-any-return]

    async def refresh(self, raw_refresh: str) -> httpx.Response:
        return await self.client.post("/api/v1/auth/refresh", json={"refresh": raw_refresh})

    async def introspect(self, access: str, *, touch: bool = True, rid: str = "introspect123") -> httpx.Response:
        claims = jwt.decode(access, options={"verify_signature": False})
        return await self.client.post(
            "/internal/v1/sessions/introspect",
            headers={
                "X-Service-Token": self.config.service_token_from_core,
                "X-Request-ID": rid,
            },
            json={
                "sid": claims["sid"],
                "uid": claims["sub"],
                "tid": claims["tid"],
                "cep": claims["cep"],
                "touch": touch,
            },
        )

    def pg(self, sql: str, params: tuple[Any, ...] = ()) -> list[tuple[Any, ...]]:
        with psycopg.connect(self.db_url) as conn:
            cur = conn.execute(sql, params)
            return cur.fetchall() if cur.description is not None else []

    async def valkey_down(self) -> None:
        if self.dead_valkey is None:
            self.dead_valkey = aioredis.from_url(DEAD_VALKEY_URL, socket_timeout=0.05, socket_connect_timeout=0.05)
        self.app.state.store.set_valkey(self.dead_valkey)
        self.app.state.rate_limiter.set_valkey(self.dead_valkey)

    async def valkey_up(self) -> None:
        self.app.state.store.set_valkey(self.valkey)
        self.app.state.rate_limiter.set_valkey(self.valkey)


def assert_problem(r: httpx.Response, status: int, code: str) -> dict[str, Any]:
    """Every error must follow the problem+json contract and expose nothing internal."""
    assert r.status_code == status, (r.status_code, r.text)
    assert r.headers["content-type"].startswith("application/problem+json")
    body: dict[str, Any] = r.json()
    assert body["code"] == code and body["status"] == status
    assert body["request_id"] and r.headers["X-Request-ID"] == body["request_id"]
    assert "Traceback" not in r.text and "psycopg" not in r.text and "select" not in r.text.lower()
    return body


@pytest.fixture
async def auth_harness(migrated_auth_db: str, env: dict[str, str]) -> AsyncIterator[AuthHarness]:
    with psycopg.connect(migrated_auth_db) as conn:
        conn.execute(
            "TRUNCATE authsvc.refresh_token, authsvc.device_session, "
            "authsvc.pending_cache_invalidation, authsvc.audit_event"
        )

    vk = aioredis.from_url(TEST_VALKEY_URL, socket_timeout=0.2, socket_connect_timeout=0.2)
    await vk.flushdb()

    ta_id = uuid.uuid4()
    tb_id = uuid.uuid4()
    core_dir = FakeCoreDirectory(
        expected_service_token=env["SERVICE_TOKEN_FROM_AUTH"],
        users={
            "clerk": FakeCoreUser(uuid.uuid4(), ta_id, "U1", "site-a"),
            "viewer": FakeCoreUser(uuid.uuid4(), ta_id, "U2", "site-a"),
            "manager": FakeCoreUser(uuid.uuid4(), ta_id, "U3", "site-a"),
            "admin": FakeCoreUser(uuid.uuid4(), ta_id, "U4", "site-a"),
            "locked_user": FakeCoreUser(uuid.uuid4(), ta_id, "U5", "site-a", is_active=False),
            "other": FakeCoreUser(uuid.uuid4(), tb_id, "U9", "site-b"),
        },
    )

    config = read_config(env)
    signing_key = load_signing_key(config.signing_key_file, config.signing_kid)
    engine = create_engine(config.database_url)
    core_http = httpx.AsyncClient(transport=core_dir.transport(), base_url="http://core")
    verifier = MockErpVerifier(app_env=config.app_env, timeout_seconds=config.verifier_timeout_seconds)
    rate_limiter = LoginRateLimiter(valkey=vk, config=config)

    app = create_app(
        config,
        signing_key,
        engine,
        valkey=vk,
        verifier=verifier,
        core_http=core_http,
        rate_limiter=rate_limiter,
    )
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://auth") as c:
        h = AuthHarness(app, c, vk, core_dir, migrated_auth_db)
        yield h
        if h.dead_valkey is not None:
            await h.dead_valkey.aclose()
    await engine.dispose()
    await vk.flushdb()
    await vk.aclose()
    await core_http.aclose()
