"""HTTP routes for the connector (site credentials only, never user tokens): GET /ingest/v1/checkpoint,
POST /ingest/v1/batches, GET /ingest/v1/commands and POST /ingest/v1/commands/{id}/ack (T14).
Size is checked before anything else, and the site is authenticated before the body is parsed. An authenticated
connector whose X-Connector-Version is not compatible is refused with 426 (T14 slice 2).
"""

import uuid

import psycopg
from fastapi import FastAPI, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import ValidationError

from aisync.config import Config
from aisync.jsonlog import request_id_var
from aisync.problems import problem_response
from aisync.sync import commands, ingest

NO_STORE = {"Cache-Control": "no-store"}


class _Problem(Exception):
    def __init__(self, status: int, code: str) -> None:
        self.status, self.code = status, code


async def _site(config: Config, request: Request, *, heartbeat: bool = False) -> ingest.Site:
    site = await run_in_threadpool(ingest.authenticate, config.database_url, request.headers.get("Authorization"))
    if site is None:
        raise _Problem(401, "E_UNAUTHENTICATED")
    version = request.headers.get(commands.VERSION_HEADER)
    if heartbeat:
        await run_in_threadpool(commands.heartbeat, config.database_url, site, version)
    if not commands.compatible(version):
        raise _Problem(426, "E_CONNECTOR_UPGRADE")
    return site


async def _body(request: Request) -> bytes:
    declared = request.headers.get("Content-Length")
    if declared is not None and (not declared.isdigit() or int(declared) > ingest.MAX_BODY_BYTES):
        raise _Problem(413, "E_TOO_LARGE")
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > ingest.MAX_BODY_BYTES:
            raise _Problem(413, "E_TOO_LARGE")
    return bytes(body)


def register(app: FastAPI, config: Config) -> None:
    @app.exception_handler(_Problem)
    async def on_problem(_: Request, exc: _Problem) -> JSONResponse:
        return problem_response(request_id_var.get(), exc.status, exc.code)

    @app.exception_handler(psycopg.OperationalError)
    async def on_database_down(_: Request, __: psycopg.OperationalError) -> JSONResponse:
        return problem_response(request_id_var.get(), 503, "E_UNAVAILABLE")

    @app.get("/ingest/v1/checkpoint", include_in_schema=False)
    async def get_checkpoint(request: Request, stream: str = Query(pattern=ingest.STREAM)) -> Response:
        site = await _site(config, request)
        found = await run_in_threadpool(ingest.checkpoint, config.database_url, site, stream)
        if found is None:
            return problem_response(request_id_var.get(), 404, "NOT_FOUND")
        return JSONResponse({"source_epoch": found[0], "position": found[1]}, headers=NO_STORE)

    @app.post("/ingest/v1/batches", include_in_schema=False)
    async def post_batch(request: Request) -> Response:
        body = await _body(request)
        site = await _site(config, request)
        try:
            batch = ingest.BatchIn.model_validate_json(body)
        except ValidationError:
            raise _Problem(400, "VALIDATION_ERROR") from None
        if batch.site_id != site.site_id:
            raise _Problem(403, "E_FORBIDDEN")
        try:
            received = await run_in_threadpool(ingest.receive, config.database_url, site, batch)
        except ingest.CheckpointMismatch:
            raise _Problem(409, "E_CHECKPOINT_MISMATCH") from None
        return JSONResponse(
            {"status": "received", "position": received.position, "duplicate": received.duplicate}, headers=NO_STORE
        )

    @app.get("/ingest/v1/commands", include_in_schema=False)
    async def get_commands(request: Request) -> Response:
        site = await _site(config, request, heartbeat=True)
        served = await run_in_threadpool(commands.pending, config.database_url, site)
        return JSONResponse({"commands": served}, headers=NO_STORE)

    @app.post("/ingest/v1/commands/{command_id}/ack", include_in_schema=False)
    async def post_ack(request: Request, command_id: str) -> Response:
        body = await _body(request)
        site = await _site(config, request)
        try:
            parsed_id = uuid.UUID(command_id)
        except ValueError:
            raise _Problem(404, "NOT_FOUND") from None
        try:
            ack = commands.AckIn.model_validate_json(body)
        except ValidationError:
            raise _Problem(400, "VALIDATION_ERROR") from None
        try:
            duplicate = await run_in_threadpool(commands.acknowledge, config.database_url, site, parsed_id, ack)
        except commands.CommandNotFound:
            raise _Problem(404, "NOT_FOUND") from None
        except commands.AckConflict:
            raise _Problem(409, "E_ACK_CONFLICT") from None
        return JSONResponse({"status": "acknowledged", "duplicate": duplicate}, headers=NO_STORE)
