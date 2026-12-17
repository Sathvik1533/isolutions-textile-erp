import json
import logging

import httpx
import pytest
from fastapi import FastAPI

from tests.conftest import FakeBroker, build_app, ok_db_ping

pytestmark = pytest.mark.anyio


def _client(app: FastAPI) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://aisync")


async def test_healthz_never_touches_the_broker(env):
    fake = FakeBroker(error=RuntimeError("must not be called"))
    async with _client(build_app(env, fake, db_ping=ok_db_ping)) as c:
        response = await c.get("/healthz")
    assert response.status_code == 200 and response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"


async def test_readyz_ready_when_broker_and_db_answer(env):
    async with _client(build_app(env, FakeBroker(), db_ping=ok_db_ping)) as c:
        response = await c.get("/readyz")
    assert response.status_code == 200 and response.json() == {"status": "ready"}


async def test_readyz_503_when_db_is_down(env):
    async def dead_db(_url: str) -> None:
        raise TimeoutError("db unreachable")

    async with _client(build_app(env, FakeBroker(), db_ping=dead_db)) as c:
        response = await c.get("/readyz")
    assert response.status_code == 503 and response.json() == {"status": "unavailable"}


async def test_readyz_503_with_a_really_unreachable_broker_and_no_leak(env, caplog):
    app = build_app(env, db_ping=ok_db_ping)  # real client against a port nobody listens on
    async with _client(app) as c:
        response = await c.get("/readyz")
    assert response.status_code == 503 and response.json() == {"status": "unavailable"}
    assert "127.0.0.1" not in response.text and "change-me-test" not in response.text
    record = next(r for r in caplog.records if r.name == "aisync.health")
    assert record.error == "ConnectionError" and "change-me-test" not in json.dumps(vars(record), default=str)


async def test_readyz_503_on_timeout(env):
    async with _client(build_app(env, FakeBroker(error=TimeoutError()))) as c:
        assert (await c.get("/readyz")).status_code == 503


async def test_request_id_and_problem_json(env):
    async with _client(build_app(env, FakeBroker())) as c:
        ok = await c.get("/healthz", headers={"X-Request-ID": "abcd1234efgh5678"})
        replaced = await c.get("/healthz", headers={"X-Request-ID": "bad id!"})
        nf = await c.get("/internal/v1/nope", headers={"X-Request-ID": "abcd1234efgh5678"})
        wm = await c.post("/healthz")
    assert ok.headers["x-request-id"] == "abcd1234efgh5678"
    assert replaced.headers["x-request-id"] != "bad id!" and len(replaced.headers["x-request-id"]) == 32
    assert nf.status_code == 404 and nf.headers["content-type"] == "application/problem+json"
    assert nf.json()["code"] == "NOT_FOUND" and nf.json()["request_id"] == "abcd1234efgh5678"
    assert wm.status_code == 405 and wm.json()["code"] == "METHOD_NOT_ALLOWED"


async def test_unhandled_error_is_sanitized_500(env):
    app = build_app(env, FakeBroker())

    async def boom() -> None:
        raise RuntimeError("password=hunter2 leaked in an exception")

    app.add_api_route("/boom", boom)
    async with _client(app) as c:
        response = await c.get("/boom", headers={"X-Request-ID": "abcd1234efgh5678"})
    assert response.status_code == 500 and response.json()["code"] == "INTERNAL_ERROR"
    assert "hunter2" not in response.text


async def test_request_log_never_includes_the_query_string(env, caplog):
    with caplog.at_level(logging.DEBUG, logger="aisync.request"):
        async with _client(build_app(env, FakeBroker())) as c:
            await c.get("/healthz")
            await c.get("/nope?prompt=customer-secret")
    probe, other = [r for r in caplog.records if r.name == "aisync.request"]
    assert probe.levelno == logging.DEBUG and other.levelno == logging.INFO and other.path == "/nope"
    assert "customer-secret" not in json.dumps(vars(other), default=str)


@pytest.mark.parametrize(("app_env", "visible"), [("local", True), ("ci", True), ("production", False)])
async def test_api_docs_only_on_developer_machines(env, app_env, visible):
    environ = {**env, "APP_ENV": app_env}
    if app_env == "production":
        environ["VALKEY_BROKER_URL"] = "redis://:Real-Pw-9@127.0.0.1:1/0"
        environ["DATABASE_URL"] = "postgresql://aisync_app:Real-Db-Pw-9@127.0.0.1:1/erp"
    async with _client(build_app(environ, FakeBroker())) as c:
        codes = {(await c.get(p)).status_code for p in ["/docs", "/openapi.json"]}
    assert codes == ({200} if visible else {404})


async def test_lifespan_closes_the_broker_client(env):
    fake = FakeBroker()
    app = build_app(env, fake)
    async with app.router.lifespan_context(app):
        assert not fake.closed
    assert fake.closed
