"""RFC 9457 problem+json contract: stable code, safe message, request ID. Same body shape as services/core."""

from __future__ import annotations

from typing import Any

from fastapi.responses import JSONResponse

MESSAGES = {
    "AUTH_INVALID_CREDENTIALS": "Username or password is incorrect.",
    "AUTH_REQUIRED": "Sign in is required to continue.",
    "AUTH_TOKEN_INVALID": "Your session has ended. Please sign in again.",
    "AUTH_SESSION_ENDED": "Your session has ended. Please sign in again.",
    "AUTH_SESSION_EXPIRED": "You were signed out for your security. Please sign in again.",
    "SERVICE_UNAUTHORIZED": "Service authentication failed.",
    "NOT_FOUND": "We couldn't find that.",
    "METHOD_NOT_ALLOWED": "This request is not allowed.",
    "VALIDATION_ERROR": "Some details are missing or invalid.",
    "AUTH_RATE_LIMITED": "Too many sign-in attempts. Please wait and try again.",
    "AUTH_VERIFIER_UNAVAILABLE": "Temporarily unavailable. Try again shortly.",
    "AUTH_UNAVAILABLE": "Temporarily unavailable. Try again shortly.",
    "INTERNAL_ERROR": "Something went wrong on our side. Please try again.",
}


class Problem(Exception):
    def __init__(self, status: int, code: str, retry_after: int | None = None) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        self.retry_after = retry_after


def problem_body(request_id: str, status: int, code: str) -> dict[str, Any]:
    return {
        "type": "https://errors.isolutions.example/" + code.lower().replace("_", "-"),
        "title": code.replace("_", " ").capitalize(),
        "status": status,
        "code": code,
        "detail": MESSAGES[code],
        "request_id": request_id,
        "retryable": status in (429, 503),
    }


def problem_response(
    request_id: str,
    status: int,
    code: str,
    retry_after: int | None = None,
) -> JSONResponse:
    headers = {"X-Request-ID": request_id}
    if retry_after is not None:
        headers["Retry-After"] = str(max(int(retry_after), 1))
    return JSONResponse(
        problem_body(request_id, status, code),
        status_code=status,
        media_type="application/problem+json",
        headers=headers,
    )
