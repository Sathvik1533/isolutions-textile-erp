import httpx
import pytest

from authsvc.config import read_config
from authsvc.core_client import check_core_service


@pytest.mark.anyio
async def test_core_client_sends_service_token_and_request_id():
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["token"] = request.headers.get("X-Service-Token", "")
        seen["rid"] = request.headers.get("X-Request-ID", "")
        return httpx.Response(200, json={"status": "ok"}, headers={"X-Request-ID": seen["rid"]})

    cfg = read_config(
        {
            "APP_ENV": "ci",
            "DATABASE_URL": "postgresql://erp_auth_app:change-me@postgres:5432/erp_local",
            "AUTH_SIGNING_KEY_FILE": "/run/secrets/unused.pem",
            "AUTH_SIGNING_KID": "test-1",
            "SERVICE_TOKEN_FROM_AUTH": "secret-service-token",
            "CORE_BASE_URL": "http://core:8000",
        }
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        status, body, echoed_rid = await check_core_service(cfg, "reqid12345678", client=client)

    assert status == 200
    assert body == {"status": "ok"}
    assert echoed_rid == "reqid12345678"
    assert seen == {
        "url": "http://core:8000/internal/v1/service-check",
        "token": "secret-service-token",
        "rid": "reqid12345678",
    }


@pytest.mark.anyio
async def test_core_client_propagates_401_problem_response():
    def handler(request: httpx.Request) -> httpx.Response:
        rid = request.headers.get("X-Request-ID", "")
        return httpx.Response(
            401,
            json={"status": 401, "code": "SERVICE_UNAUTHORIZED", "request_id": rid},
            headers={"X-Request-ID": rid, "Content-Type": "application/problem+json"},
        )

    cfg = read_config(
        {
            "APP_ENV": "ci",
            "DATABASE_URL": "postgresql://erp_auth_app:change-me@postgres:5432/erp_local",
            "AUTH_SIGNING_KEY_FILE": "/run/secrets/unused.pem",
            "AUTH_SIGNING_KID": "test-1",
            "SERVICE_TOKEN_FROM_AUTH": "wrong-token",
        }
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        status, body, echoed_rid = await check_core_service(cfg, "reqid12345678", client=client)

    assert status == 401
    assert body["code"] == "SERVICE_UNAUTHORIZED"
    assert echoed_rid == "reqid12345678"
