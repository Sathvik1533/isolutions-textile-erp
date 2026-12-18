import asyncio
import json
import logging
import uuid
from collections.abc import Callable
from dataclasses import replace

import httpx
import pytest

from authsvc.breaker import CircuitBreaker
from authsvc.config import Config, read_config
from authsvc.core_client import check_core_service, check_user_state, resolve_identity
from authsvc.problems import Problem

pytestmark = pytest.mark.anyio


def _cfg(base_url: str = "http://core:8000", credential: str = "secret-service-token") -> Config:
    return read_config(
        {
            "APP_ENV": "ci",
            "DATABASE_URL": "postgresql://erp_auth_app:change-me@postgres:5432/erp_local",
            "AUTH_SIGNING_KEY_FILE": "/run/secrets/unused.pem",
            "AUTH_SIGNING_KID": "test-1",
            "SERVICE_TOKEN_FROM_AUTH": credential,
            "CORE_BASE_URL": base_url,
        }
    )


def _assert_503_unavailable(status: int, body: dict[str, object], echoed_rid: str, rid: str) -> None:
    assert status == 503
    assert status != 500
    assert echoed_rid == rid
    assert body["status"] == 503
    assert body["code"] == "AUTH_UNAVAILABLE"
    assert body["detail"] == "Temporarily unavailable. Try again shortly."
    assert body["request_id"] == rid
    assert body["retryable"] is True
    assert str(body["type"]).endswith("/auth-unavailable")


async def test_core_client_sends_service_token_and_request_id():
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["token"] = request.headers.get("X-Service-Token", "")
        seen["rid"] = request.headers.get("X-Request-ID", "")
        return httpx.Response(200, json={"status": "ok"}, headers={"X-Request-ID": seen["rid"]})

    cfg = _cfg()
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


@pytest.mark.parametrize("rejected", [401, 403])
async def test_core_client_maps_a_rejected_service_credential_to_503_and_logs_the_cause(rejected, caplog):
    # Review finding 8: a bad service token used to reach the caller as 401, which reads as the USER's wrong password.
    def handler(request: httpx.Request) -> httpx.Response:
        rid = request.headers.get("X-Request-ID", "")
        return httpx.Response(
            rejected,
            json={"status": rejected, "code": "SERVICE_UNAUTHORIZED", "request_id": rid},
            headers={"X-Request-ID": rid, "Content-Type": "application/problem+json"},
        )

    cfg = _cfg(credential="wrong-token")
    with caplog.at_level("ERROR", logger="auth.core_client"):
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            status, body, echoed_rid = await check_core_service(cfg, "reqid12345678", client=client)

    assert status == 503 and body["code"] == "AUTH_UNAVAILABLE" and body["retryable"] is True
    assert "SERVICE_UNAUTHORIZED" not in str(body) and "wrong-token" not in str(body)  # nothing about credentials leaks
    assert echoed_rid == "reqid12345678"
    record = next(r for r in caplog.records if r.name == "auth.core_client")
    assert record.error == f"HTTP_{rejected}" and "wrong-token" not in caplog.text  # cause logged, token never


async def test_core_client_still_passes_other_client_errors_through():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"status": 404, "code": "NOT_FOUND"})

    cfg = _cfg()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        status, body, _ = await check_core_service(cfg, "reqid12345678", client=client)
    assert status == 404 and body["code"] == "NOT_FOUND"  # only credential failures are remapped


@pytest.mark.parametrize(
    "exc_factory",
    [
        lambda req: httpx.ReadTimeout("read timed out", request=req),
        lambda req: httpx.ConnectTimeout("connect timed out", request=req),
        lambda req: httpx.ConnectError("connection refused", request=req),
    ],
)
async def test_core_client_maps_httpx_errors_to_503(
    exc_factory: Callable[[httpx.Request], httpx.HTTPError],
):
    def handler(request: httpx.Request) -> httpx.Response:
        raise exc_factory(request)

    cfg = _cfg()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        status, body, echoed_rid = await check_core_service(cfg, "reqid12345678", client=client)

    _assert_503_unavailable(status, body, echoed_rid, "reqid12345678")


async def test_core_client_maps_invalid_url_to_503():
    cfg = replace(_cfg(), core_base_url="http://[::1")
    status, body, echoed_rid = await check_core_service(cfg, "reqid12345678")
    _assert_503_unavailable(status, body, echoed_rid, "reqid12345678")


@pytest.mark.parametrize(
    ("status_code", "raw_body", "content_type"),
    [
        (502, b"<html>502 Bad Gateway</html>", "text/html"),
        (200, b"<html>unexpected html</html>", "text/html"),
        (200, b"{not-valid-json", "application/json"),
        (200, b'["not", "a", "dict"]', "application/json"),
    ],
)
async def test_core_client_maps_non_json_and_non_dict_responses_to_503(
    status_code: int,
    raw_body: bytes,
    content_type: str,
):
    def handler(request: httpx.Request) -> httpx.Response:
        rid = request.headers.get("X-Request-ID", "")
        return httpx.Response(
            status_code,
            content=raw_body,
            headers={"Content-Type": content_type, "X-Request-ID": rid},
        )

    cfg = _cfg()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        status, body, echoed_rid = await check_core_service(cfg, "reqid12345678", client=client)

    _assert_503_unavailable(status, body, echoed_rid, "reqid12345678")


async def test_core_client_maps_upstream_500_json_to_503():
    def handler(request: httpx.Request) -> httpx.Response:
        rid = request.headers.get("X-Request-ID", "")
        return httpx.Response(
            500,
            json={"status": 500, "code": "INTERNAL_ERROR", "request_id": rid},
            headers={"X-Request-ID": rid, "Content-Type": "application/problem+json"},
        )

    cfg = _cfg()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        status, body, echoed_rid = await check_core_service(cfg, "reqid12345678", client=client)

    _assert_503_unavailable(status, body, echoed_rid, "reqid12345678")


async def _start_ephemeral_http_server(
    handler: Callable[[str, dict[str, str]], tuple[int, str, bytes]],
) -> tuple[asyncio.Server, int, list[tuple[str, dict[str, str]]]]:
    requests_seen: list[tuple[str, dict[str, str]]] = []

    async def on_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            raw = await reader.readuntil(b"\r\n\r\n")
        except asyncio.IncompleteReadError:
            writer.close()
            await writer.wait_closed()
            return
        lines = raw.decode("ascii", errors="replace").split("\r\n")
        request_line = lines[0]
        headers: dict[str, str] = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()
        requests_seen.append((request_line, headers))
        code, content_type, body = handler(request_line, headers)
        rid = headers.get("x-request-id", "")
        reason = {200: "OK", 502: "Bad Gateway"}.get(code, "Error")
        resp_head = (
            f"HTTP/1.1 {code} {reason}\r\n"
            f"Content-Type: {content_type}\r\n"
            f"Content-Length: {len(body)}\r\n"
            f"X-Request-ID: {rid}\r\n"
            "Connection: close\r\n\r\n"
        ).encode("ascii")
        writer.write(resp_head + body)
        await writer.drain()
        writer.close()
        await writer.wait_closed()

    server = await asyncio.start_server(on_client, "127.0.0.1", 0)
    port = int(server.sockets[0].getsockname()[1])
    return server, port, requests_seen


async def test_core_client_real_client_200_and_failure():
    # Live 200 JSON echo via client=None
    server_ok, port_ok, seen_ok = await _start_ephemeral_http_server(
        lambda _line, _hdrs: (200, "application/json", b'{"status":"ok"}')
    )
    try:
        cfg_ok = _cfg(base_url=f"http://127.0.0.1:{port_ok}", credential="live-secret-token")
        status, body, echoed_rid = await check_core_service(cfg_ok, "live12345678")
    finally:
        server_ok.close()
        await server_ok.wait_closed()

    assert status == 200
    assert body == {"status": "ok"}
    assert echoed_rid == "live12345678"
    assert len(seen_ok) == 1
    req_line, req_headers = seen_ok[0]
    assert req_line.startswith("GET /internal/v1/service-check ")
    assert req_headers["x-service-token"] == "live-secret-token"
    assert req_headers["x-request-id"] == "live12345678"

    # Live non-JSON HTML response via client=None
    server_bad, port_bad, _ = await _start_ephemeral_http_server(
        lambda _line, _hdrs: (200, "text/html", b"<html>gateway error</html>")
    )
    try:
        cfg_bad = _cfg(base_url=f"http://127.0.0.1:{port_bad}", credential="live-secret-token")
        status_bad, body_bad, rid_bad = await check_core_service(cfg_bad, "badjson12345")
    finally:
        server_bad.close()
        await server_bad.wait_closed()

    _assert_503_unavailable(status_bad, body_bad, rid_bad, "badjson12345")

    # Refused port (server already closed) via client=None
    status_refused, body_refused, rid_refused = await check_core_service(cfg_bad, "closed123456")
    _assert_503_unavailable(status_refused, body_refused, rid_refused, "closed123456")


async def test_core_client_negative_no_secret_url_or_html_leak(caplog: pytest.LogCaptureFixture):
    secret = "super-secret-service-token-xyz"
    raw_html = "<html>502 Bad Gateway internal-stack-trace</html>"
    internal_url = "http://core:8000"

    def html_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            502,
            content=raw_html.encode("utf-8"),
            headers={"Content-Type": "text/html"},
        )

    def connect_error_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"failed to reach {internal_url} with {secret}", request=request)

    cfg = _cfg(base_url=internal_url, credential=secret)

    with caplog.at_level(logging.WARNING, logger="auth.core_client"):
        async with httpx.AsyncClient(transport=httpx.MockTransport(html_handler)) as c1:
            s1, b1, r1 = await check_core_service(cfg, "leakcheck001", client=c1)
        async with httpx.AsyncClient(transport=httpx.MockTransport(connect_error_handler)) as c2:
            s2, b2, r2 = await check_core_service(cfg, "leakcheck002", client=c2)

    _assert_503_unavailable(s1, b1, r1, "leakcheck001")
    _assert_503_unavailable(s2, b2, r2, "leakcheck002")

    serialized_outputs = json.dumps([b1, b2])
    serialized_logs = json.dumps(
        [{"msg": r.getMessage(), "extra": vars(r)} for r in caplog.records],
        default=str,
    )
    for forbidden in (secret, internal_url, "core:8000", raw_html, "502 Bad Gateway"):
        assert forbidden not in serialized_outputs
        assert forbidden not in serialized_logs


async def test_resolve_identity_and_check_user_state_contracts() -> None:
    uid = uuid.uuid4()
    tid = uuid.uuid4()
    cfg = _cfg()

    def ok_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/internal/v1/identity/resolve":
            return httpx.Response(200, json={"user_id": str(uid), "tenant_id": str(tid), "cep": 1, "pep": 2})
        return httpx.Response(200, json={"active": True, "cep": 1, "pep": 2})

    async with httpx.AsyncClient(transport=httpx.MockTransport(ok_handler)) as client:
        resolved = await resolve_identity(cfg, "U1", "site-a", "req12345678", client=client)
        assert resolved == {"user_id": str(uid), "tenant_id": str(tid), "cep": 1, "pep": 2}
        state = await check_user_state(cfg, uid, tid, "req12345678", client=client)
        assert state == {"active": True, "cep": 1, "pep": 2}

    def not_found_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"code": "NOT_FOUND"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(not_found_handler)) as client:
        assert await resolve_identity(cfg, "U1", "site-a", "req12345678", client=client) is None
        assert await check_user_state(cfg, uid, tid, "req12345678", client=client) == {"active": False}


async def test_core_client_breaker_trips_and_malformed_payloads_map_to_503() -> None:
    cfg = _cfg()
    uid = uuid.uuid4()
    tid = uuid.uuid4()
    breaker = CircuitBreaker("test-core", failures=2, reset_after=10.0)

    def boom_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(boom_handler)) as client:
        for _ in range(2):
            with pytest.raises(Problem) as exc:
                await resolve_identity(cfg, "U1", "site-a", "req12345678", client=client, breaker=breaker)
            assert exc.value.status == 503 and exc.value.code == "AUTH_UNAVAILABLE"
        assert breaker.is_open
        with pytest.raises(Problem) as exc_open:
            await check_user_state(cfg, uid, tid, "req12345678", client=client, breaker=breaker)
        assert exc_open.value.status == 503 and exc_open.value.code == "AUTH_UNAVAILABLE"

    def bad_payload_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"user_id": str(uid), "tenant_id": str(tid), "cep": True, "pep": 1})

    async with httpx.AsyncClient(transport=httpx.MockTransport(bad_payload_handler)) as client:
        with pytest.raises(Problem) as exc_bad:
            await resolve_identity(cfg, "U1", "site-a", "req12345678", client=client)
        assert exc_bad.value.status == 503 and exc_bad.value.code == "AUTH_UNAVAILABLE"

        with pytest.raises(Problem) as exc_bad2:
            await check_user_state(cfg, uid, tid, "req12345678", client=client)
        assert exc_bad2.value.status == 503 and exc_bad2.value.code == "AUTH_UNAVAILABLE"
