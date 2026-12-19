"""FastAPI AI/sync service: probes and the connector's ingestion routes (site credentials, T13c slice 2).
No AI route exists yet: until the AI task is approved, exposing one would be an unauthenticated door.
"""

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import redis.asyncio as aioredis
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from aisync import broker, db, ingest_api
from aisync.config import Config
from aisync.jsonlog import request_id_var
from aisync.problems import problem_response

log = logging.getLogger("aisync.request")
health_log = logging.getLogger("aisync.health")
QUIET_PATHS = frozenset({"/healthz", "/readyz"})
NO_STORE = {"Cache-Control": "no-store"}


def create_app(
    config: Config,
    client: "aioredis.Redis",
    db_ping: Callable[[str], Awaitable[None]] | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await client.aclose()

    app = FastAPI(
        title="isolutions-aisync",
        lifespan=lifespan,
        docs_url="/docs" if config.app_env in {"local", "ci"} else None,
        redoc_url=None,
        openapi_url="/openapi.json" if config.app_env in {"local", "ci"} else None,
    )
    app.state.config = config

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        incoming = request.headers.get("X-Request-ID", "")
        rid = incoming if 8 <= len(incoming) <= 64 and incoming.isalnum() else uuid.uuid4().hex
        token = request_id_var.set(rid)
        started = time.perf_counter()
        try:
            try:
                response = await call_next(request)
            except Exception:
                log.exception("unhandled error")
                response = problem_response(rid, 500, "INTERNAL_ERROR")
            response.headers["X-Request-ID"] = rid
            log.log(
                logging.DEBUG if request.url.path in QUIET_PATHS else logging.INFO,
                "request",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                },
            )
            return response
        finally:
            request_id_var.reset(token)

    @app.exception_handler(StarletteHTTPException)
    async def on_http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED"}.get(exc.status_code, "VALIDATION_ERROR")
        status = exc.status_code if exc.status_code in (404, 405) else 400
        return problem_response(request_id_var.get(), status, code)

    @app.exception_handler(RequestValidationError)
    async def on_invalid(_: Request, __: RequestValidationError) -> JSONResponse:
        return problem_response(request_id_var.get(), 400, "VALIDATION_ERROR")

    @app.api_route("/healthz", methods=["GET", "HEAD"], include_in_schema=False)
    async def healthz() -> JSONResponse:
        """Liveness: the process answers. Never touches Valkey."""
        return JSONResponse({"status": "ok"}, headers=NO_STORE)

    @app.api_route("/readyz", methods=["GET", "HEAD"], include_in_schema=False)
    async def readyz() -> JSONResponse:
        """Readiness: both the broker Valkey and PostgreSQL (idempotency store) answer within a bounded time."""
        ping_pg = db_ping or db.ping_db
        try:
            await broker.ping(client)
            await ping_pg(config.database_url)
        except Exception as exc:  # noqa: BLE001  a readiness probe reports, never raises
            health_log.warning("readiness check failed", extra={"error": type(exc).__name__})
            return JSONResponse({"status": "unavailable"}, status_code=503, headers=NO_STORE)
        return JSONResponse({"status": "ready"}, headers=NO_STORE)

    ingest_api.register(app, config)
    return app
