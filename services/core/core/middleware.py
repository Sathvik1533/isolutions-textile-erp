import logging
import time
import uuid
from collections.abc import Callable

from django.http import HttpRequest, HttpResponse

from core.jsonlog import request_id_var

log = logging.getLogger("core.request")
QUIET_PATHS = frozenset({"/healthz", "/readyz"})  # probes run every few seconds; log them at DEBUG only


class RequestIdMiddleware:
    """Accept a well-formed incoming X-Request-ID (from auth or a proxy) or create one; echo it back."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        incoming = request.headers.get("X-Request-ID", "")
        rid = incoming if 8 <= len(incoming) <= 64 and incoming.isalnum() else uuid.uuid4().hex
        request.request_id = rid
        token = request_id_var.set(rid)
        started = time.perf_counter()
        try:
            response = self.get_response(request)  # Django turns view errors into a 500 response, so this returns
            response["X-Request-ID"] = rid
            pep = getattr(request, "_identity_permission_epoch", None)
            if pep is not None and "X-Permission-Epoch" not in response:
                response["X-Permission-Epoch"] = str(pep)
            log.log(
                logging.DEBUG if request.path in QUIET_PATHS else logging.INFO,
                "request",
                extra={
                    "method": request.method,
                    "path": request.path,
                    "status": response.status_code,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                },
            )
            return response
        finally:
            request_id_var.reset(token)
