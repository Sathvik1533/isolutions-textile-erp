"""problem+json error contract, same body shape as the auth service. Replaces Django's HTML 404/500 pages."""

import uuid

from django.http import HttpRequest, JsonResponse

MESSAGES = {
    "NOT_FOUND": "We couldn't find that.",
    "METHOD_NOT_ALLOWED": "This request is not allowed.",
    "SERVICE_UNAUTHORIZED": "Service authentication failed.",
    "INTERNAL_ERROR": "Something went wrong on our side. Please try again.",
}


def problem_response(request: HttpRequest, status: int, code: str) -> JsonResponse:
    rid = getattr(request, "request_id", None) or uuid.uuid4().hex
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
    return response


def not_found(request: HttpRequest, exception: Exception) -> JsonResponse:
    return problem_response(request, 404, "NOT_FOUND")


def server_error(request: HttpRequest) -> JsonResponse:
    return problem_response(request, 500, "INTERNAL_ERROR")
