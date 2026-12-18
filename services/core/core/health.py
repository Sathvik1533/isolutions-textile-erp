import logging

from django.db import connection, transaction
from django.http import HttpRequest, JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

log = logging.getLogger("core.health")


@never_cache
@require_safe
def healthz(request: HttpRequest) -> JsonResponse:
    """Liveness: the process answers. Never touches the database, so a DB outage cannot get a healthy process killed."""
    return JsonResponse({"status": "ok"})


@never_cache
@require_safe
def readyz(request: HttpRequest) -> JsonResponse:
    """Readiness: PostgreSQL answers within a bounded time (connect and pool waits are capped in core.config)."""
    try:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SET LOCAL statement_timeout = '1500ms'")  # SET LOCAL only works inside a transaction
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception as exc:  # noqa: BLE001  a readiness probe must report, never raise
        log.warning("readiness check failed", extra={"error": type(exc).__name__})  # type only: messages can echo hosts
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ready"})
