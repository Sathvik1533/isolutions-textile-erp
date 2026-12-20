"""Report API views (T07): thin. Context first (live), then the catalogue rules in service.py."""

from __future__ import annotations

from rest_framework.request import Request
from rest_framework.response import Response

from core.identity.permissions import AUTH_DB_ERRORS
from core.identity.views import CoreAPIView
from core.orgctx.service import require_context
from core.problems import Problem
from core.reports import service

NO_STORE = {"Cache-Control": "no-store"}


class ReportCatalogueView(CoreAPIView):
    def get(self, request: Request) -> Response:
        require_context(request)
        try:
            groups = service.catalogue(request.user, request.tenant_id)
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response({"groups": groups}, headers=NO_STORE)


class ReportManifestView(CoreAPIView):
    def get(self, request: Request, report_id: str) -> Response:
        require_context(request)
        try:
            body = service.manifest_for(request.user, request.tenant_id, report_id)
        except service.NotFound:
            raise Problem(404, "NOT_FOUND") from None
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response(body, headers=NO_STORE)
