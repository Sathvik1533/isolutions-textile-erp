"""Async HTTP client for auth -> core internal calls with service credential and request-ID propagation."""

from typing import Any

import httpx

from authsvc.config import Config

SERVICE_CALL_TIMEOUT_SECONDS = 2.0


async def check_core_service(
    config: Config,
    request_id: str,
    *,
    client: httpx.AsyncClient | None = None,
) -> tuple[int, dict[str, Any], str]:
    """Call core's internal service-check endpoint over HTTP with X-Service-Token and X-Request-ID."""
    headers = {
        "X-Service-Token": config.service_token_from_auth,
        "X-Request-ID": request_id,
    }
    if client is not None:
        response = await client.get(
            f"{config.core_base_url}/internal/v1/service-check",
            headers=headers,
            timeout=SERVICE_CALL_TIMEOUT_SECONDS,
        )
    else:
        async with httpx.AsyncClient(timeout=SERVICE_CALL_TIMEOUT_SECONDS) as owned:
            response = await owned.get(
                f"{config.core_base_url}/internal/v1/service-check",
                headers=headers,
            )
    payload: dict[str, Any] = response.json()
    return response.status_code, payload, response.headers.get("X-Request-ID", "")
