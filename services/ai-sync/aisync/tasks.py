"""Task definitions and the shared retry policy. Mock AI only: no provider, no key, no network call.

Logging rule: Celery's own lines (arguments, results) are off. These signal handlers log the task name, id, retries and
timing only, plus the request id of the call that queued the task so one request can be followed across services.
"""

import logging
import os
import time
from datetime import UTC, datetime
from typing import Any

from celery import shared_task
from celery.signals import task_failure, task_postrun, task_prerun, task_retry

from aisync.celery_app import MAX_RETRIES, RETRY_BACKOFF_MAX_SECONDS
from aisync.config import LOCAL_ENVS, read_config
from aisync.idempotency import claim_and_record_effect, payload_hash, require_idempotency_key, require_tenant_id
from aisync.jsonlog import request_id_var

log = logging.getLogger("aisync.task")
_started: dict[str, float] = {}
_request_tokens: dict[str, Any] = {}


class TransientError(Exception):
    """A temporary condition worth retrying (provider timeout, broker blip). Everything else fails once and loudly."""


# Retry with exponential backoff (2 s, 4 s, 8 s ... capped) and full jitter, so many failed tasks do not retry together.
RETRY_POLICY: dict[str, Any] = {
    "autoretry_for": (TransientError,),
    "retry_backoff": 2,
    "retry_backoff_max": RETRY_BACKOFF_MAX_SECONDS,
    "retry_jitter": True,
    "max_retries": MAX_RETRIES,
}


@shared_task(name="aisync.mock_ai", bind=True, **RETRY_POLICY)
def mock_ai(
    self: Any,
    idempotency_key: str,
    text: str,
    tenant_id: str,
    fail_times: int = 0,
    sleep_seconds: float = 0.0,
) -> bool:
    """Deterministic stand-in for an AI call with durable tenant-aware idempotency in PostgreSQL.

    tenant_id has NO default: a missing tenant must fail loudly, never share a "default" tenant (DECISIONS #43).
    fail_times and sleep_seconds are failure-injection knobs for the Compose acceptance tests only.
    """
    require_idempotency_key(idempotency_key)  # ValueError is not retried: bad input never succeeds on retry
    require_tenant_id(tenant_id)
    cfg = read_config(os.environ)
    if (fail_times or sleep_seconds) and cfg.app_env not in LOCAL_ENVS:
        raise ValueError("fail_times and sleep_seconds are test-only parameters, disabled outside local and ci")
    if sleep_seconds > 0:
        time.sleep(min(sleep_seconds, 10.0))
    if self.request.retries < fail_times:
        raise TransientError("simulated transient failure")
    return claim_and_record_effect(
        cfg.database_url,
        tenant_id=tenant_id,
        task_name="aisync.mock_ai",
        idempotency_key=idempotency_key,
        payload_hash=payload_hash(text),  # the text itself is never stored or logged, only its hash
    )


@shared_task(name="aisync.sync_due")
def sync_due() -> int:
    """Beat tick (T13d): queue one sync run per tenant with unapplied records. A run that cannot start in time expires,
    so a busy worker never works through a backlog of stale ticks."""
    from aisync.sync import schedule

    cfg = read_config(os.environ)
    tenants = schedule.due_tenants(cfg.database_url)
    for tenant in tenants:
        sync_tenant.apply_async((tenant,), expires=cfg.sync_interval_seconds)
    return len(tenants)


@shared_task(name="aisync.sync_tenant")
def sync_tenant(tenant_id: str) -> str:
    """No autoretry: a failed or blocked run is recorded, and the next tick tries again."""
    from aisync.sync import schedule

    require_tenant_id(tenant_id)
    cfg = read_config(os.environ)
    return schedule.run_tenant(cfg.database_url, tenant_id, schedule.live_registry()).status


@shared_task(name="aisync.alerts")
def check_alerts() -> None:
    """Beat tick (T14 slice 2): raise and clear site-scoped sync alerts. No autoretry: the next tick looks again."""
    from aisync.sync import alerts

    alerts.evaluate(read_config(os.environ).database_url, now=datetime.now(UTC))


def _task_id(task_id: str | None) -> str:
    return task_id or "-"


@task_prerun.connect(weak=False)
def _on_start(task_id: str | None = None, task: Any = None, **_: object) -> None:
    tid = _task_id(task_id)
    _started[tid] = time.perf_counter()
    rid = getattr(getattr(task, "request", None), "request_id", None)  # custom header set by the caller
    _request_tokens[tid] = request_id_var.set(rid if isinstance(rid, str) and rid else "-")
    log.info("task started", extra={"task": getattr(task, "name", "?"), "task_id": tid})


@task_retry.connect(weak=False)
def _on_retry(request: Any = None, reason: object = None, **_: object) -> None:
    log.warning(
        "task will retry",
        extra={
            "task": getattr(request, "task", "?"),
            "task_id": getattr(request, "id", "-"),
            "error": type(reason).__name__,
        },
    )


@task_failure.connect(weak=False)
def _on_failure(
    task_id: str | None = None,
    exception: BaseException | None = None,
    sender: Any = None,
    **_: object,
) -> None:
    log.error(
        "task failed",
        extra={
            "task": getattr(sender, "name", "?"),
            "task_id": _task_id(task_id),
            "error": type(exception).__name__,
        },
    )


@task_postrun.connect(weak=False)
def _on_finish(task_id: str | None = None, task: Any = None, state: str | None = None, **_: object) -> None:
    tid = _task_id(task_id)
    started = _started.pop(tid, None)
    duration = round((time.perf_counter() - started) * 1000, 1) if started is not None else None
    log.info(
        "task finished",
        extra={
            "task": getattr(task, "name", "?"),
            "task_id": tid,
            "state": state,
            "duration_ms": duration,
        },
    )
    token = _request_tokens.pop(tid, None)
    if token is not None:
        request_id_var.reset(token)
