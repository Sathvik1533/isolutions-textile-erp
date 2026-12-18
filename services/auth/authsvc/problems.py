"""RFC 9457 problem+json contract: stable code, safe message, request ID. Same body shape as services/core."""

from typing import Any

from fastapi.responses import JSONResponse

MESSAGES = {
    "NOT_FOUND": "We couldn't find that.",
    "METHOD_NOT_ALLOWED": "This request is not allowed.",
    "VALIDATION_ERROR": "Some details are missing or invalid.",
    "INTERNAL_ERROR": "Something went wrong on our side. Please try again.",
    "AUTH_UNAVAILABLE": "Temporarily unavailable. Try again shortly.",
}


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


def problem_response(request_id: str, status: int, code: str) -> JSONResponse:
    return JSONResponse(
        problem_body(request_id, status, code), status_code=status, media_type="application/problem+json"
    )
