"""FastAPI auth service: sole JWT issuer and session owner (ADR-37). T01 skeleton: health, readiness, logs, errors.

Login, refresh, introspection, JWKS publication and rate limiting arrive in T04 (DECISIONS #41 governs the limiter).
"""

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.exceptions import HTTPException as StarletteHTTPException

from authsvc.config import Config
from authsvc.db import ping
from authsvc.jsonlog import request_id_var
from authsvc.keys import SigningKey
from authsvc.problems import problem_response

log = logging.getLogger("auth.request")
health_log = logging.getLogger("auth.health")
QUIET_PATHS = frozenset({"/healthz", "/readyz"})
NO_STORE = {"Cache-Control": "no-store"}


def create_app(config: Config, signing_key: SigningKey, engine: AsyncEngine) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await engine.dispose()  # close pooled connections cleanly on shutdown

    # Interactive API docs only on a developer machine; an internal auth service does not advertise its surface.
    app = FastAPI(
        title="isolutions-auth",
        lifespan=lifespan,
        docs_url="/docs" if config.is_local else None,
        redoc_url=None,
        openapi_url="/openapi.json" if config.is_local else None,
    )
    app.state.config = config
    app.state.signing_key = signing_key
    app.state.engine = engine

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
                log.exception("unhandled error")  # traceback stays in server logs; the client gets a sanitized 500
                response = problem_response(rid, 500, "INTERNAL_ERROR")
            response.headers["X-Request-ID"] = rid
            log.log(
                logging.DEBUG if request.url.path in QUIET_PATHS else logging.INFO,
                "request",
                extra={
                    "method": request.method,
                    "path": request.url.path,  # never the query string: it can carry identifiers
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
        """Liveness: the process answers. Never touches PostgreSQL or Valkey."""
        return JSONResponse({"status": "ok"}, headers=NO_STORE)

    @app.api_route("/readyz", methods=["GET", "HEAD"], include_in_schema=False)
    async def readyz() -> JSONResponse:
        """Readiness: PostgreSQL, the session authority (D10), answers within a bounded time.
        Valkey is deliberately not checked: it is a mirror, and its outage must not stop authoritative checks."""
        try:
            await ping(engine)
        except Exception as exc:  # noqa: BLE001  a readiness probe reports, never raises
            health_log.warning("readiness check failed", extra={"error": type(exc).__name__})
            return JSONResponse({"status": "unavailable"}, status_code=503, headers=NO_STORE)
        return JSONResponse({"status": "ready"}, headers=NO_STORE)

    return app
