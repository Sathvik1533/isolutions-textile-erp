"""RFC 9457 problem+json error contract: stable code, safe message, request ID. Never internal details."""
from fastapi.responses import JSONResponse

MESSAGES = {
    "AUTH_INVALID_CREDENTIALS": "Username or password is incorrect.",
    "AUTH_SESSION_ENDED": "Your session has ended. Please sign in again.",
    "AUTH_SESSION_EXPIRED": "You were signed out for your security. Please sign in again.",
    "AUTH_RATE_LIMITED": "Too many sign-in attempts. Please wait and try again.",
    "AUTH_VERIFIER_UNAVAILABLE": "Sign-in is temporarily unavailable. Please try again in a few minutes.",
    "AUTH_UNAVAILABLE": "We couldn't confirm your session right now. Please try again shortly.",
    "SERVICE_UNAUTHORIZED": "This request is not allowed.",
    "VALIDATION_ERROR": "Some details are missing or invalid.",
    "INTERNAL_ERROR": "Something went wrong on our side. Please try again.",
}


class Problem(Exception):
    def __init__(self, status: int, code: str, retry_after: int | None = None) -> None:
        super().__init__(code)
        self.status, self.code, self.retry_after = status, code, retry_after


def problem_response(request_id: str, status: int, code: str, retry_after: int | None = None) -> JSONResponse:
    body = {
        "type": "https://errors.isolutions.example/" + code.lower().replace("_", "-"),
        "title": code.replace("_", " ").capitalize(),
        "status": status,
        "code": code,
        "detail": MESSAGES[code],
        "request_id": request_id,
        "retryable": status in (429, 503),
    }
    headers = {"X-Request-ID": request_id}
    if retry_after is not None:
        headers["Retry-After"] = str(retry_after)
    return JSONResponse(body, status_code=status, media_type="application/problem+json", headers=headers)
