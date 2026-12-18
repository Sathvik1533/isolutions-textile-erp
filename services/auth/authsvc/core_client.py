"""Async HTTP client for auth -> core internal calls with service credential and request-ID propagation."""

import logging
from typing import Any

import httpx

from authsvc.config import Config
from authsvc.problems import problem_body

SERVICE_CALL_TIMEOUT_SECONDS = 2.0
log = logging.getLogger("auth.core_client")


async def check_core_service(
    config: Config,
    request_id: str,
    *,
    client: httpx.AsyncClient | None = None,
) -> tuple[int, dict[str, Any], str]:
    """Call core's internal service-check endpoint over HTTP with X-Service-Token and X-Request-ID."""
    url = f"{config.core_base_url}/internal/v1/service-check"
    headers = {
        "X-Service-Token": config.service_token_from_auth,
        "X-Request-ID": request_id,
    }
    try:
        if client is not None:
            response = await client.get(url, headers=headers, timeout=SERVICE_CALL_TIMEOUT_SECONDS)
        else:
            async with httpx.AsyncClient(timeout=SERVICE_CALL_TIMEOUT_SECONDS) as owned:
                response = await owned.get(url, headers=headers)
    except (httpx.HTTPError, httpx.InvalidURL) as exc:
        log.warning(
            "core service call failed",
            extra={"error": type(exc).__name__, "request_id": request_id},
        )
        return 503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), request_id

    echoed_rid = response.headers.get("X-Request-ID") or request_id
    if response.status_code >= 500:
        log.warning(
            "core service unavailable",
            extra={"error": f"HTTP_{response.status_code}", "request_id": request_id},
        )
        return 503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), echoed_rid

    if response.status_code in (401, 403):
        # Core rejected OUR service credential: a deployment fault, not the user's. Never show it as a login failure
        # (AUTH-ARCHITECTURE: an invalid service credential means 503 AUTH_UNAVAILABLE); the real cause goes to the log.
        log.error(
            "core rejected the service credential",
            extra={"error": f"HTTP_{response.status_code}", "request_id": request_id},
        )
        return 503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), echoed_rid

    try:
        payload: Any = response.json()
    except ValueError as exc:
        log.warning(
            "core service returned invalid json",
            extra={"error": type(exc).__name__, "request_id": request_id},
        )
        return 503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), echoed_rid

    if not isinstance(payload, dict):
        log.warning(
            "core service returned non-object json",
            extra={"error": type(payload).__name__, "request_id": request_id},
        )
        return 503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), echoed_rid

    return response.status_code, payload, echoed_rid
