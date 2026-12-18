import json
import logging
from unittest import mock

import httpx
import pytest

from tests.conftest import build_app

pytestmark = pytest.mark.anyio


async def test_healthz_never_touches_the_database(env):
    app = build_app({**env, "DATABASE_URL": "postgresql://u:change-me@127.0.0.1:1/unreachable"})
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://auth") as c:
        response = await c.get("/healthz")
    assert response.status_code == 200 and response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"


async def test_readyz_ready_with_real_postgresql(client):
    response = await client.get("/readyz")
    assert response.status_code == 200 and response.json() == {"status": "ready"}


async def test_readyz_503_when_database_is_unreachable_and_bounded(env, caplog):
    app = build_app({**env, "DATABASE_URL": "postgresql://u:change-me@127.0.0.1:1/unreachable"})
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://auth") as c:
        response = await c.get("/readyz")
    assert response.status_code == 503 and response.json() == {"status": "unavailable"}
    assert "127.0.0.1" not in response.text
    record = next(r for r in caplog.records if r.name == "auth.health")
    assert record.error in {"OperationalError", "TimeoutError"}
    await app.state.engine.dispose()


async def test_readyz_503_on_timeout(client):
    with mock.patch("authsvc.app.ping", side_effect=TimeoutError()):
        response = await client.get("/readyz")
    assert response.status_code == 503


async def test_request_id_echoed_or_replaced(client):
    ok = await client.get("/healthz", headers={"X-Request-ID": "abcd1234efgh5678"})
    assert ok.headers["x-request-id"] == "abcd1234efgh5678"
    for bad in ["short", "has space!", "x" * 100]:
        replaced = await client.get("/healthz", headers={"X-Request-ID": bad})
        assert replaced.headers["x-request-id"] != bad and len(replaced.headers["x-request-id"]) == 32


async def test_unknown_path_and_wrong_method_are_problem_json(client):
    nf = await client.get("/internal/v1/nope", headers={"X-Request-ID": "abcd1234efgh5678"})
    assert nf.status_code == 404 and nf.headers["content-type"] == "application/problem+json"
    assert nf.json()["code"] == "NOT_FOUND" and nf.json()["request_id"] == "abcd1234efgh5678"
    wm = await client.post("/healthz")
    assert wm.status_code == 405 and wm.json()["code"] == "METHOD_NOT_ALLOWED"


async def test_unhandled_error_is_sanitized_500_with_request_id(env):
    app = build_app(env)

    async def boom() -> None:
        raise RuntimeError("password=hunter2 leaked in an exception")

    app.add_api_route("/boom", boom)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://auth") as c:
        response = await c.get("/boom", headers={"X-Request-ID": "abcd1234efgh5678"})
    assert response.status_code == 500 and response.json()["code"] == "INTERNAL_ERROR"
    assert "hunter2" not in response.text and response.headers["x-request-id"] == "abcd1234efgh5678"


async def test_request_log_line_has_request_id_and_probes_are_quiet(client, caplog):
    with caplog.at_level(logging.DEBUG, logger="auth.request"):
        await client.get("/healthz")
        await client.get("/nope?token=should-not-be-logged")
    probe, other = [r for r in caplog.records if r.name == "auth.request"]
    assert probe.levelno == logging.DEBUG and other.levelno == logging.INFO and other.status == 404
    assert other.path == "/nope" and "should-not-be-logged" not in json.dumps(vars(other), default=str)


@pytest.mark.parametrize(("app_env", "visible"), [("local", True), ("ci", True), ("production", False)])
async def test_api_docs_only_on_developer_machines(env, app_env, visible):
    environ = {**env, "APP_ENV": app_env}
    if app_env == "production":
        environ["DATABASE_URL"] = "postgresql://u:Real-Pw-9@127.0.0.1:1/x"
        environ["AUTH_SIGNING_KID"] = "prod-1"
        environ["SERVICE_TOKEN_FROM_AUTH"] = "Real-Service-Token-9"
        environ["SERVICE_TOKEN_FROM_CORE"] = "Real-Core-Token-9"
        environ["VALKEY_SESSION_URL"] = "redis://:Real-Valkey-Pw-9@127.0.0.1:6379/0"
    app = build_app(environ)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://auth") as c:
        codes = {(await c.get(p)).status_code for p in ["/docs", "/openapi.json"]}
    assert codes == ({200} if visible else {404})


async def test_responses_never_contain_private_key_material(client, key_file):
    pem_body = "".join(key_file.read_text().splitlines()[1:-1])
    for path in ["/healthz", "/readyz", "/nope"]:
        assert pem_body not in (await client.get(path)).text
