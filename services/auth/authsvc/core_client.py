"""Async HTTP client for auth -> core internal calls with service credential, request-ID, and circuit breaker."""

from __future__ import annotations

import logging
import uuid
from typing import Any

import httpx

from authsvc.breaker import CircuitBreaker, CircuitOpen
from authsvc.config import Config
from authsvc.problems import Problem, problem_body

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


async def _call_core(
    config: Config,
    method: str,
    path: str,
    request_id: str,
    *,
    client: httpx.AsyncClient | None = None,
    breaker: CircuitBreaker | None = None,
    json_body: dict[str, Any] | None = None,
    params: dict[str, str] | None = None,
) -> httpx.Response:
    url = f"{config.core_base_url}{path}"
    headers = {
        "X-Service-Token": config.service_token_from_auth,
        "X-Request-ID": request_id,
    }
    timeout = config.core_timeout_seconds

    async def _send() -> httpx.Response:
        if client is not None:
            resp = await client.request(method, url, headers=headers, json=json_body, params=params, timeout=timeout)
        else:
            async with httpx.AsyncClient(
                transport=httpx.AsyncHTTPTransport(retries=0),
                timeout=timeout,
            ) as owned:
                resp = await owned.request(method, url, headers=headers, json=json_body, params=params)
        if resp.status_code >= 500:
            raise httpx.HTTPStatusError("core upstream error", request=resp.request, response=resp)
        return resp

    try:
        if breaker is not None:
            response = await breaker.call_async(_send)
        else:
            response = await _send()
    except (CircuitOpen, httpx.HTTPError, httpx.InvalidURL, TimeoutError) as exc:
        log.warning(
            "core identity call failed",
            extra={"error": type(exc).__name__, "request_id": request_id},
        )
        raise Problem(503, "AUTH_UNAVAILABLE") from None

    if response.status_code in (401, 403):
        log.error(
            "core rejected the service credential",
            extra={"error": f"HTTP_{response.status_code}", "request_id": request_id},
        )
        raise Problem(503, "AUTH_UNAVAILABLE")

    return response


def _parse_json_dict(response: httpx.Response, request_id: str) -> dict[str, Any]:
    try:
        payload: Any = response.json()
    except ValueError as exc:
        log.warning(
            "core identity returned invalid json",
            extra={"error": type(exc).__name__, "request_id": request_id},
        )
        raise Problem(503, "AUTH_UNAVAILABLE") from None
    if not isinstance(payload, dict):
        log.warning(
            "core identity returned non-object json",
            extra={"error": type(payload).__name__, "request_id": request_id},
        )
        raise Problem(503, "AUTH_UNAVAILABLE")
    return payload


async def resolve_identity(
    config: Config,
    erp_user_ref: str,
    site: str,
    request_id: str,
    *,
    client: httpx.AsyncClient | None = None,
    breaker: CircuitBreaker | None = None,
) -> dict[str, Any] | None:
    """Resolve an ERP identity against Core's directory. Returns None on 404; raises Problem(503) on outages."""
    response = await _call_core(
        config,
        "POST",
        "/internal/v1/identity/resolve",
        request_id,
        client=client,
        breaker=breaker,
        json_body={"erp_user_ref": erp_user_ref, "site": site},
    )
    if response.status_code == 404:
        return None
    if response.status_code != 200:
        log.warning(
            "core identity resolve returned unexpected status",
            extra={"error": f"HTTP_{response.status_code}", "request_id": request_id},
        )
        raise Problem(503, "AUTH_UNAVAILABLE")
    payload = _parse_json_dict(response, request_id)
    if (
        not isinstance(payload.get("user_id"), str)
        or not isinstance(payload.get("tenant_id"), str)
        or not isinstance(payload.get("cep"), int)
        or isinstance(payload.get("cep"), bool)
        or not isinstance(payload.get("pep"), int)
        or isinstance(payload.get("pep"), bool)
    ):
        log.warning("core identity resolve returned malformed payload", extra={"request_id": request_id})
        raise Problem(503, "AUTH_UNAVAILABLE")
    return payload


async def check_user_state(
    config: Config,
    user_id: uuid.UUID,
    tenant_id: uuid.UUID,
    request_id: str,
    *,
    client: httpx.AsyncClient | None = None,
    breaker: CircuitBreaker | None = None,
) -> dict[str, Any]:
    """Check live user/membership/epoch state in Core before refresh rotation."""
    response = await _call_core(
        config,
        "GET",
        f"/internal/v1/identity/users/{user_id}",
        request_id,
        client=client,
        breaker=breaker,
        params={"tenant": str(tenant_id)},
    )
    if response.status_code == 404:
        return {"active": False}
    if response.status_code != 200:
        log.warning(
            "core user state returned unexpected status",
            extra={"error": f"HTTP_{response.status_code}", "request_id": request_id},
        )
        raise Problem(503, "AUTH_UNAVAILABLE")
    payload = _parse_json_dict(response, request_id)
    active = payload.get("active")
    if not isinstance(active, bool):
        log.warning("core user state returned malformed active flag", extra={"request_id": request_id})
        raise Problem(503, "AUTH_UNAVAILABLE")
    if active and (
        not isinstance(payload.get("cep"), int)
        or isinstance(payload.get("cep"), bool)
        or not isinstance(payload.get("pep"), int)
        or isinstance(payload.get("pep"), bool)
    ):
        log.warning("core user state returned malformed epoch fields", extra={"request_id": request_id})
        raise Problem(503, "AUTH_UNAVAILABLE")
    return payload
