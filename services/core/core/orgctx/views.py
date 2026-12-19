"""Context API views: thin. Parsing in validation.py, rules in service.py, queries in repository.py."""

from __future__ import annotations

from typing import Any

import psycopg
import psycopg_pool
from django.db import DatabaseError
from rest_framework.request import Request
from rest_framework.response import Response

from core.identity.models import IdentityUser
from core.identity.views import CoreAPIView
from core.orgctx import service, validation
from core.problems import Problem

AUTH_DB_ERRORS = (DatabaseError, psycopg.OperationalError, psycopg_pool.PoolTimeout)
NO_STORE = {"Cache-Control": "no-store"}


def _who(request: Request) -> tuple[IdentityUser, Any]:
    user = request.user
    tenant_id = getattr(request, "tenant_id", None)
    if not isinstance(user, IdentityUser) or tenant_id is None:
        raise Problem(401, "AUTH_REQUIRED")
    return user, tenant_id


def _selection_body(sel: Any) -> dict[str, Any]:
    return {
        "state": "selected",
        "company": str(sel.company_id),
        "branch": str(sel.branch_id),
        "outlet": str(sel.outlet_id) if sel.outlet_id else None,
        "financial_year": str(sel.financial_year_id),
    }


class ContextOptionsView(CoreAPIView):
    def get(self, request: Request) -> Response:
        user, tenant_id = _who(request)
        try:
            params = validation.parse_query(request.query_params)
            body = service.options(user, tenant_id, **params)
        except validation.InvalidInput:
            raise Problem(400, "VALIDATION_ERROR") from None
        except service.NotFound:
            raise Problem(404, "NOT_FOUND") from None
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response(body, headers=NO_STORE)


class ContextView(CoreAPIView):
    def get(self, request: Request) -> Response:
        user, tenant_id = _who(request)
        try:
            sel = service.current_context(user, tenant_id, service.session_of(request))
        except service.ContextRevoked:
            raise Problem(403, "CONTEXT_REVOKED") from None
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response({"state": "none"} if sel is None else _selection_body(sel), headers=NO_STORE)

    def put(self, request: Request) -> Response:
        user, tenant_id = _who(request)
        try:
            parsed = validation.parse_selection(request.data, outlets_enabled=service.outlets_enabled(tenant_id))
            sel = service.select_context(
                user,
                tenant_id,
                service.session_of(request),
                parsed["company"],  # type: ignore[arg-type]
                parsed["branch"],  # type: ignore[arg-type]
                parsed["outlet"],
                parsed["financial_year"],  # type: ignore[arg-type]
            )
        except validation.InvalidInput:
            raise Problem(400, "VALIDATION_ERROR") from None
        except service.ContextNoAccess:
            raise Problem(403, "CONTEXT_NO_ACCESS") from None
        except service.NotFound:
            raise Problem(404, "NOT_FOUND") from None
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response(_selection_body(sel), headers=NO_STORE)

    def delete(self, request: Request) -> Response:
        user, tenant_id = _who(request)
        try:
            service.clear_context(user, tenant_id, service.session_of(request))
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response({"state": "none"}, headers=NO_STORE)
