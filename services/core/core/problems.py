"""problem+json error contract, same body shape as the auth service. Replaces Django's HTML 404/500 pages."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from django.http import HttpRequest, JsonResponse
from rest_framework import exceptions

log = logging.getLogger("core.errors")

MESSAGES: dict[str, str] = {
    "AUTH_REQUIRED": "Please sign in to continue.",
    "AUTH_TOKEN_INVALID": "Your session has ended. Please sign in again.",
    "AUTH_SESSION_ENDED": "Your session has ended. Please sign in again.",
    "AUTH_UNAVAILABLE": "We couldn't confirm your session right now. Please try again shortly.",
    "PERMISSION_DENIED": "You don't have access to this. Contact your administrator.",
    "TENANT_ACCESS_DENIED": "You don't have access to this company's data.",
    "CONTEXT_NO_ACCESS": "No company is available for your account. Contact your administrator.",
    "CONTEXT_REQUIRED": "Choose a company, branch, outlet and financial year to continue.",
    "CONTEXT_REVOKED": "Your selection is no longer available. Please choose again.",
    "SERVICE_UNAUTHORIZED": "Service authentication failed.",
    "VALIDATION_ERROR": "Some details are missing or invalid.",
    "NOT_FOUND": "We couldn't find that.",
    "METHOD_NOT_ALLOWED": "This request is not allowed.",
    "INTERNAL_ERROR": "Something went wrong on our side. Please try again.",
    "TENANT_BUSY": "Your company's data is busy right now. Please try again in a moment.",
    "TENANT_UNAVAILABLE": "Your company's data is not available right now. Contact your administrator.",
    "SEARCH_SUPERSEDED": "A newer search replaced this one.",
    "RESULT_LIMIT": "Too many records match. Narrow the date range or filters and search again.",
    "SEARCH_TIMEOUT": "The search took too long. Please search again.",
    "STALE_SNAPSHOT": "These results are out of date. Please search again.",
}


class Problem(exceptions.APIException):
    """Typed RFC 9457 problem exception carrying HTTP status and canonical error code."""

    def __init__(self, status: int, code: str) -> None:
        super().__init__(detail=MESSAGES[code], code=code)
        self.status_code = status
        self.problem_code = code


def request_id_of(request: Any) -> str:
    rid = getattr(request, "request_id", None) or getattr(getattr(request, "_request", None), "request_id", None)
    return str(rid) if isinstance(rid, str) and rid else uuid.uuid4().hex


def problem_response(request: Any, status: int, code: str) -> JsonResponse:
    rid = request_id_of(request)
    body = {
        "type": "https://errors.isolutions.example/" + code.lower().replace("_", "-"),
        "title": code.replace("_", " ").capitalize(),
        "status": status,
        "code": code,
        "detail": MESSAGES[code],
        "request_id": rid,
        "retryable": status in (429, 503),
    }
    response = JsonResponse(body, status=status, content_type="application/problem+json")
    response["X-Request-ID"] = rid
    if status == 401:
        response["WWW-Authenticate"] = 'Bearer realm="api"'
    if code == "TENANT_BUSY":
        response["Retry-After"] = "1"
    return response


def drf_exception_handler(exc: Exception, context: dict[str, Any]) -> JsonResponse:
    """Global DRF exception handler producing RFC 9457 application/problem+json responses."""
    from core.tenancy import TenantBusy, TenantUnavailable

    request = context.get("request")
    if isinstance(exc, TenantBusy):
        return problem_response(request, 503, "TENANT_BUSY")
    if isinstance(exc, TenantUnavailable):
        return problem_response(request, 503, "TENANT_UNAVAILABLE")
    if isinstance(exc, Problem):
        return problem_response(request, exc.status_code, exc.problem_code)
    if isinstance(exc, (exceptions.NotAuthenticated, exceptions.AuthenticationFailed)):
        detail = getattr(exc, "detail", None)
        detail_code = getattr(detail, "code", None)
        code = (
            detail_code
            if isinstance(detail_code, str) and detail_code in MESSAGES
            else ("AUTH_REQUIRED" if isinstance(exc, exceptions.NotAuthenticated) else "AUTH_TOKEN_INVALID")
        )
        return problem_response(request, 401, code)
    if isinstance(exc, exceptions.PermissionDenied):
        return problem_response(request, 403, "PERMISSION_DENIED")
    if isinstance(exc, exceptions.MethodNotAllowed):
        return problem_response(request, 405, "METHOD_NOT_ALLOWED")
    if isinstance(exc, exceptions.NotFound):
        return problem_response(request, 404, "NOT_FOUND")
    if isinstance(exc, (exceptions.ValidationError, exceptions.ParseError)):
        return problem_response(request, 400, "VALIDATION_ERROR")
    log.exception("unhandled error", extra={"request_id": request_id_of(request)})
    return problem_response(request, 500, "INTERNAL_ERROR")


def not_found(request: HttpRequest, exception: Exception) -> JsonResponse:
    return problem_response(request, 404, "NOT_FOUND")


def server_error(request: HttpRequest) -> JsonResponse:
    return problem_response(request, 500, "INTERNAL_ERROR")
