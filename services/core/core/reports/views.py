"""Report API views (T07 to T11): thin. Context first (live), then the rules in service.py and search.py."""

from __future__ import annotations

from collections.abc import Callable

from rest_framework.request import Request
from rest_framework.response import Response

from core.identity.permissions import AUTH_DB_ERRORS
from core.identity.views import CoreAPIView
from core.orgctx.service import require_context, session_of
from core.problems import Problem
from core.reports import grid, groups, search, service

NO_STORE = {"Cache-Control": "no-store"}


class ReportCatalogueView(CoreAPIView):
    def get(self, request: Request) -> Response:
        sel = require_context(request)
        try:
            body = service.catalogue(request.user, request.tenant_id, sel.company_id)
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response(body, headers=NO_STORE)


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


SEARCH_ERRORS: dict[type[Exception], tuple[int, str]] = {
    service.NotFound: (404, "NOT_FOUND"),
    search.Invalid: (400, "VALIDATION_ERROR"),
    search.Superseded: (409, "SEARCH_SUPERSEDED"),
    search.TooManyRows: (422, "RESULT_LIMIT"),
    search.SearchTimeout: (503, "SEARCH_TIMEOUT"),
    grid.StaleSnapshot: (409, "STALE_SNAPSHOT"),
}


def _problem(exc: Exception) -> Problem:
    for kind, (status, code) in SEARCH_ERRORS.items():
        if isinstance(exc, kind):
            return Problem(status, code)
    return Problem(503, "AUTH_UNAVAILABLE")  # AUTH_DB_ERRORS: grants could not be read


class ReportSearchView(CoreAPIView):
    def post(self, request: Request, report_id: str) -> Response:
        sel = require_context(request)
        try:
            body = search.run(request.user, request.tenant_id, session_of(request), sel, report_id, request.data)
        except (*SEARCH_ERRORS, *AUTH_DB_ERRORS) as exc:
            raise _problem(exc) from None
        return Response(body, headers=NO_STORE)


class ReportOptionsView(CoreAPIView):
    def post(self, request: Request, report_id: str) -> Response:
        sel = require_context(request)
        try:
            body = search.options(request.user, request.tenant_id, sel, report_id, request.data)
        except (*SEARCH_ERRORS, *AUTH_DB_ERRORS) as exc:
            raise _problem(exc) from None
        return Response(body, headers=NO_STORE)


class SnapshotPageView(CoreAPIView):
    def post(self, request: Request, snapshot_id: str) -> Response:
        sel = require_context(request)
        try:
            body = grid.page(request.user, request.tenant_id, session_of(request), sel, snapshot_id, request.data)
        except (*SEARCH_ERRORS, *AUTH_DB_ERRORS) as exc:
            raise _problem(exc) from None
        return Response(body, headers=NO_STORE)


class ReportPreferencesView(CoreAPIView):
    def get(self, request: Request, report_id: str) -> Response:
        require_context(request)
        try:
            body = grid.preferences(request.user, request.tenant_id, report_id)
        except (*SEARCH_ERRORS, *AUTH_DB_ERRORS) as exc:
            raise _problem(exc) from None
        return Response(body, headers=NO_STORE)

    def patch(self, request: Request, report_id: str) -> Response:
        require_context(request)
        try:
            body = grid.update_preferences(request.user, request.tenant_id, report_id, request.data)
        except (*SEARCH_ERRORS, *AUTH_DB_ERRORS) as exc:
            raise _problem(exc) from None
        return Response(body, headers=NO_STORE)


class SnapshotGroupView(CoreAPIView):
    def post(self, request: Request, snapshot_id: str) -> Response:
        sel = require_context(request)
        try:
            body = groups.group(request.user, request.tenant_id, session_of(request), sel, snapshot_id, request.data)
        except (*SEARCH_ERRORS, *AUTH_DB_ERRORS) as exc:
            raise _problem(exc) from None
        return Response(body, headers=NO_STORE)


class SnapshotDrillView(CoreAPIView):
    def post(self, request: Request, snapshot_id: str) -> Response:
        sel = require_context(request)
        try:
            body = groups.drill(request.user, request.tenant_id, session_of(request), sel, snapshot_id, request.data)
        except (*SEARCH_ERRORS, *AUTH_DB_ERRORS) as exc:
            raise _problem(exc) from None
        return Response(body, headers=NO_STORE)


def _shortcut(request: Request, report_id: str, action: Callable[..., None]) -> Response:
    sel = require_context(request)
    try:
        action(request.user, request.tenant_id, sel.company_id, report_id)
    except (service.NotFound, *AUTH_DB_ERRORS) as exc:
        raise _problem(exc) from None
    return Response(status=204, headers=NO_STORE)


class ReportFavouriteView(CoreAPIView):
    def put(self, request: Request, report_id: str) -> Response:
        return _shortcut(request, report_id, service.star)

    def delete(self, request: Request, report_id: str) -> Response:
        return _shortcut(request, report_id, service.unstar)


class ReportOpenedView(CoreAPIView):
    def post(self, request: Request, report_id: str) -> Response:
        return _shortcut(request, report_id, service.opened)
