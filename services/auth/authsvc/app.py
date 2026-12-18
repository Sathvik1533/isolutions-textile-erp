"""FastAPI auth service: sole JWT issuer and session authority (ADR-37)."""

from __future__ import annotations

import hmac
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import httpx
import redis.asyncio as aioredis
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.exceptions import HTTPException as StarletteHTTPException

from authsvc.breaker import CircuitBreaker
from authsvc.config import Config
from authsvc.core_client import check_user_state, resolve_identity
from authsvc.db import ping
from authsvc.jsonlog import request_id_var
from authsvc.keys import KeyRing, SigningKey
from authsvc.problems import Problem, problem_response
from authsvc.rate_limiter import LoginRateLimiter
from authsvc.store import SessionStore
from authsvc.verifier import ErpCredentialVerifier, MockErpVerifier, VerifierUnavailable

log = logging.getLogger("auth.request")
health_log = logging.getLogger("auth.health")
QUIET_PATHS = frozenset({"/healthz", "/readyz"})
NO_STORE = {"Cache-Control": "no-store"}
MAX_REQUEST_BODY_BYTES = 16_384


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=1, max_length=256)
    device_label: str = Field(default="", max_length=100)


class RefreshIn(BaseModel):
    refresh: str = Field(min_length=20, max_length=200)


class IntrospectIn(BaseModel):
    sid: uuid.UUID
    uid: uuid.UUID
    tid: uuid.UUID
    cep: int
    touch: bool = False


class RevokeAllIn(BaseModel):
    reason: str = Field(max_length=50)
    event_id: str = Field(max_length=100)


def _token_pair(access: str, refresh: str, expires_in: int) -> JSONResponse:
    return JSONResponse(
        {
            "access": access,
            "refresh": refresh,
            "token_type": "Bearer",
            "expires_in": expires_in,
        },
        headers=NO_STORE,
    )


def _require_service(request: Request, config: Config) -> None:
    given = request.headers.get("X-Service-Token", "")
    expected = config.service_token_from_core
    if (
        not expected
        or not given
        or given.startswith("Bearer ")
        or not hmac.compare_digest(given.encode("utf-8"), expected.encode("utf-8"))
    ):
        raise Problem(401, "SERVICE_UNAUTHORIZED")


def create_app(
    config: Config,
    signing_key: SigningKey,
    engine: AsyncEngine,
    *,
    keyring: KeyRing | None = None,
    valkey: aioredis.Redis | None = None,
    verifier: ErpCredentialVerifier | None = None,
    core_http: httpx.AsyncClient | None = None,
    rate_limiter: LoginRateLimiter | None = None,
) -> FastAPI:
    owns_valkey = valkey is None and bool(config.valkey_session_url)
    if valkey is None and config.valkey_session_url:
        valkey = aioredis.from_url(
            config.valkey_session_url,
            socket_timeout=0.2,
            socket_connect_timeout=0.2,
        )

    owns_core_http = core_http is None
    if core_http is None:
        core_http = httpx.AsyncClient(
            transport=httpx.AsyncHTTPTransport(retries=0),
            timeout=config.core_timeout_seconds,
        )

    ring = keyring or KeyRing(signing_key)
    erp_verifier: ErpCredentialVerifier = verifier or MockErpVerifier(
        app_env=config.app_env,
        timeout_seconds=config.verifier_timeout_seconds,
    )
    limiter = rate_limiter or LoginRateLimiter(valkey=valkey, config=config)
    store = SessionStore(engine=engine, config=config, valkey=valkey)
    core_breaker = CircuitBreaker("core")

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            await engine.dispose()
            if owns_valkey and valkey is not None:
                await valkey.aclose()
            if owns_core_http:
                await core_http.aclose()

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
    app.state.keyring = ring
    app.state.engine = engine
    app.state.valkey = valkey
    app.state.verifier = erp_verifier
    app.state.core_http = core_http
    app.state.core_breaker = core_breaker
    app.state.rate_limiter = limiter
    app.state.store = store

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        incoming = request.headers.get("X-Request-ID", "")
        rid = incoming if 8 <= len(incoming) <= 64 and incoming.isalnum() else uuid.uuid4().hex
        request.state.request_id = rid
        token = request_id_var.set(rid)
        started = time.perf_counter()
        try:
            try:
                content_length = request.headers.get("content-length")
                if content_length is not None:
                    try:
                        if int(content_length) > MAX_REQUEST_BODY_BYTES:
                            raise Problem(400, "VALIDATION_ERROR")
                    except ValueError:
                        raise Problem(400, "VALIDATION_ERROR") from None
                if request.method in {"POST", "PUT", "PATCH"}:
                    raw_body = await request.body()
                    if len(raw_body) > MAX_REQUEST_BODY_BYTES:
                        raise Problem(400, "VALIDATION_ERROR")
                response = await call_next(request)
            except Problem as exc:
                response = problem_response(rid, exc.status, exc.code, exc.retry_after)
            except (SQLAlchemyError, TimeoutError) as exc:
                log.warning("auth dependency unavailable", extra={"error": type(exc).__name__})
                response = problem_response(rid, 503, "AUTH_UNAVAILABLE")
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

    @app.exception_handler(Problem)
    async def on_problem(_: Request, exc: Problem) -> JSONResponse:
        return problem_response(request_id_var.get(), exc.status, exc.code, exc.retry_after)

    @app.exception_handler(StarletteHTTPException)
    async def on_http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED"}.get(exc.status_code, "VALIDATION_ERROR")
        status = exc.status_code if exc.status_code in (404, 405) else 400
        return problem_response(request_id_var.get(), status, code)

    @app.exception_handler(RequestValidationError)
    async def on_invalid(_: Request, __: RequestValidationError) -> JSONResponse:
        return problem_response(request_id_var.get(), 400, "VALIDATION_ERROR")

    @app.exception_handler(SQLAlchemyError)
    async def on_db_error(_: Request, exc: SQLAlchemyError) -> JSONResponse:
        log.warning("database error", extra={"error": type(exc).__name__})
        return problem_response(request_id_var.get(), 503, "AUTH_UNAVAILABLE")

    @app.exception_handler(TimeoutError)
    async def on_timeout(_: Request, exc: TimeoutError) -> JSONResponse:
        log.warning("operation timed out", extra={"error": type(exc).__name__})
        return problem_response(request_id_var.get(), 503, "AUTH_UNAVAILABLE")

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

    @app.post("/api/v1/auth/login")
    async def login(body: LoginIn, request: Request) -> JSONResponse:
        rid = request_id_var.get()
        cfg: Config = app.state.config
        await limiter.check(body.username, request)
        try:
            erp = await erp_verifier.verify(body.username, body.password)
        except VerifierUnavailable as exc:
            raise Problem(503, "AUTH_VERIFIER_UNAVAILABLE") from exc
        if erp is None:
            raise Problem(401, "AUTH_INVALID_CREDENTIALS")

        identity = await resolve_identity(
            cfg,
            erp.erp_user_ref,
            erp.site,
            rid,
            client=core_http,
            breaker=core_breaker,
        )
        if identity is None:
            raise Problem(401, "AUTH_INVALID_CREDENTIALS")

        user_id = uuid.UUID(identity["user_id"])
        tenant_id = uuid.UUID(identity["tenant_id"])
        cep = int(identity["cep"])
        pep = int(identity["pep"])

        sid, refresh_raw = await store.create_session(
            user_id=user_id,
            tenant_id=tenant_id,
            cep=cep,
            device_label=body.device_label,
            request_id=rid,
        )
        access = ring.issue_access_token(
            user_id=user_id,
            tenant_id=tenant_id,
            sid=sid,
            cep=cep,
            pep=pep,
            ttl_seconds=cfg.access_lifetime_seconds,
            issuer=cfg.issuer,
            audience=cfg.core_audience,
        )
        return _token_pair(access, refresh_raw, cfg.access_lifetime_seconds)

    @app.post("/api/v1/auth/refresh")
    async def refresh(body: RefreshIn) -> JSONResponse:
        rid = request_id_var.get()
        cfg: Config = app.state.config
        session, already_used = await store.lookup_refresh_token(body.refresh)
        if session is None or session.revoked:
            raise Problem(401, "AUTH_SESSION_ENDED")

        # Known replays must still revoke even when Core is offline. Never hold DB locks across HTTP.
        if not already_used:
            state = await check_user_state(
                cfg,
                session.user_id,
                session.tenant_id,
                rid,
                client=core_http,
                breaker=core_breaker,
            )
            user_active = bool(state.get("active"))
            live_cep: int | None = int(state["cep"]) if user_active else None
            live_pep = int(state["pep"]) if user_active else 1
        else:
            user_active = False
            live_cep = None
            live_pep = 1

        locked_session, successor = await store.rotate_refresh_token(
            sid=session.sid,
            raw_refresh=body.refresh,
            user_active=user_active,
            live_cep=live_cep,
            request_id=rid,
        )
        access = ring.issue_access_token(
            user_id=locked_session.user_id,
            tenant_id=locked_session.tenant_id,
            sid=locked_session.sid,
            cep=locked_session.cep,
            pep=live_pep,
            ttl_seconds=cfg.access_lifetime_seconds,
            issuer=cfg.issuer,
            audience=cfg.core_audience,
        )
        return _token_pair(access, successor, cfg.access_lifetime_seconds)

    @app.post("/api/v1/auth/logout", status_code=204)
    async def logout(body: RefreshIn) -> Response:
        await store.logout(body.refresh, request_id_var.get())
        return Response(status_code=204, headers=NO_STORE)

    @app.post("/api/v1/auth/logout-all", status_code=204)
    async def logout_all(body: RefreshIn) -> Response:
        await store.logout_all(body.refresh, request_id_var.get())
        return Response(status_code=204, headers=NO_STORE)

    @app.get("/internal/v1/jwks")
    async def jwks() -> JSONResponse:
        return JSONResponse(ring.jwks(), headers=NO_STORE)

    @app.post("/internal/v1/sessions/introspect")
    async def introspect(body: IntrospectIn, request: Request) -> JSONResponse:
        _require_service(request, app.state.config)
        payload = await store.introspect(
            sid=body.sid,
            uid=body.uid,
            tid=body.tid,
            cep=body.cep,
            touch=body.touch,
            request_id=request_id_var.get(),
        )
        return JSONResponse(payload, headers=NO_STORE)

    @app.post("/internal/v1/users/{user_id}/revoke-all")
    async def internal_revoke_all(user_id: uuid.UUID, body: RevokeAllIn, request: Request) -> JSONResponse:
        _require_service(request, app.state.config)
        revoked = await store.revoke_all_sessions(user_id, body.reason, request_id_var.get())
        return JSONResponse({"revoked": revoked}, headers=NO_STORE)

    return app
