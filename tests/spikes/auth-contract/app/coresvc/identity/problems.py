"""Django side of the problem+json error contract (same codes as the auth service)."""
import logging
import uuid

from django.http import JsonResponse
from rest_framework import exceptions

log = logging.getLogger("core.errors")

MESSAGES = {
    "AUTH_REQUIRED": "Please sign in to continue.",
    "AUTH_TOKEN_INVALID": "Your session has ended. Please sign in again.",
    "AUTH_SESSION_ENDED": "Your session has ended. Please sign in again.",
    "AUTH_UNAVAILABLE": "We couldn't confirm your session right now. Please try again shortly.",
    "PERMISSION_DENIED": "You don't have access to this. Contact your administrator.",
    "TENANT_ACCESS_DENIED": "You don't have access to this company's data.",
    "SERVICE_UNAUTHORIZED": "This request is not allowed.",
    "VALIDATION_ERROR": "Some details are missing or invalid.",
    "NOT_FOUND": "We couldn't find that.",
    "INTERNAL_ERROR": "Something went wrong on our side. Please try again.",
}


class Problem(exceptions.APIException):
    def __init__(self, status: int, code: str) -> None:
        super().__init__(detail=MESSAGES[code])
        self.status_code, self.problem_code = status, code


def request_id_of(request) -> str:
    return getattr(request, "request_id", None) or getattr(getattr(request, "_request", None), "request_id", None) \
        or uuid.uuid4().hex


def problem_response(request, status: int, code: str) -> JsonResponse:
    rid = request_id_of(request)
    body = {
        "type": "https://errors.isolutions.example/" + code.lower().replace("_", "-"),
        "title": code.replace("_", " ").capitalize(),
        "status": status, "code": code, "detail": MESSAGES[code], "request_id": rid,
        "retryable": status in (429, 503),
    }
    response = JsonResponse(body, status=status, content_type="application/problem+json")
    response["X-Request-ID"] = rid
    if status == 401:
        response["WWW-Authenticate"] = 'Bearer realm="api"'
    return response


def exception_handler(exc, context):
    request = context.get("request")
    if isinstance(exc, Problem):
        return problem_response(request, exc.status_code, exc.problem_code)
    if isinstance(exc, (exceptions.NotAuthenticated, exceptions.AuthenticationFailed)):
        return problem_response(request, 401, "AUTH_REQUIRED")
    if isinstance(exc, exceptions.PermissionDenied):
        return problem_response(request, 403, "PERMISSION_DENIED")
    if isinstance(exc, exceptions.NotFound):
        return problem_response(request, 404, "NOT_FOUND")
    if isinstance(exc, (exceptions.ValidationError, exceptions.ParseError)):
        return problem_response(request, 400, "VALIDATION_ERROR")
    log.exception("unhandled error", extra={"request_id": request_id_of(request)})
    return problem_response(request, 500, "INTERNAL_ERROR")
