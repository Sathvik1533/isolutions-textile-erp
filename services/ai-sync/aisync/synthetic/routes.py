"""FastAPI routing for the change feed. Mounted only where the configured source allows it.

GET /synthetic/v1/changes?tenant_id=...&cursor=...&page_size=...
The handler logic lives in aisync/synthetic/http.py; this module only adapts HTTP to it.
"""

from __future__ import annotations

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse

from aisync.sources.base import ChangeSource
from aisync.synthetic.http import handle_changes_with_source

PROBLEM_MEDIA_TYPE = "application/problem+json"


def build_changes_router(source: ChangeSource) -> APIRouter:
    router = APIRouter(prefix="/synthetic/v1", tags=["synthetic"])

    @router.get("/changes", include_in_schema=False)
    async def changes(request: Request) -> JSONResponse:
        query: dict[str, list[str]] = {}
        for name in request.query_params.keys():
            query[name] = request.query_params.getlist(name)
        request_id = request.headers.get("x-request-id", "req-missing")
        status, body = handle_changes_with_source(source, query, request_id)
        media_type = PROBLEM_MEDIA_TYPE if status >= 400 else "application/json"
        return JSONResponse(body, status_code=status, media_type=media_type)

    return router


def mount_changes_route(app: FastAPI, source: ChangeSource, app_env: str) -> None:
    """Mount the synthetic route only in local and CI environments. Refuses everywhere else."""
    from aisync.sources.registry import LOCAL_ENVS, SourceConfigError

    if app_env not in LOCAL_ENVS:
        raise SourceConfigError(f"the synthetic route is refused in {app_env}")
    app.include_router(build_changes_router(source))
