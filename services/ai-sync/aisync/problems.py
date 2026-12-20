"""RFC 9457 problem+json contract: stable code, safe message, request ID. Same body shape as services/core."""

from fastapi.responses import JSONResponse

MESSAGES = {
    "NOT_FOUND": "We couldn't find that.",
    "METHOD_NOT_ALLOWED": "This request is not allowed.",
    "VALIDATION_ERROR": "Some details are missing or invalid.",
    "INTERNAL_ERROR": "Something went wrong on our side. Please try again.",
    # Connector ingestion (contract section 10). Read by the connector, never shown to a person.
    "E_UNAUTHENTICATED": "The site credential is missing, wrong or revoked.",
    "E_FORBIDDEN": "This site may not send for another site.",
    "E_CHECKPOINT_MISMATCH": "The batch does not start at the stream's checkpoint.",
    "E_TOO_LARGE": "The batch is too large.",
    "E_ACK_CONFLICT": "The command was already acknowledged differently.",
    "E_CONNECTOR_UPGRADE": "This connector version is not supported. Install the current connector.",
    "E_UNAVAILABLE": "Temporarily unavailable. Try again shortly.",
}


def problem_response(request_id: str, status: int, code: str) -> JSONResponse:
    body = {
        "type": "https://errors.isolutions.example/" + code.lower().replace("_", "-"),
        "title": code.replace("_", " ").capitalize(),
        "status": status,
        "code": code,
        "detail": MESSAGES[code],
        "request_id": request_id,
        "retryable": status in (429, 503),
    }
    return JSONResponse(body, status_code=status, media_type="application/problem+json")
