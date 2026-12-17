"""Task definitions and the shared retry policy. Mock AI only: no provider, no key, no network call.

Logging rule: Celery's own lines (arguments, results) are off. These signal handlers log the task name, id, retries and
timing only, plus the request id of the call that queued the task so one request can be followed across services.
"""

import logging
import time
from typing import Any

from celery import shared_task
from celery.signals import task_failure, task_postrun, task_prerun, task_retry

from aisync.celery_app import MAX_RETRIES, RETRY_BACKOFF_MAX_SECONDS
from aisync.idempotency import require_idempotency_key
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


@shared_task(name="aisync.mock_ai", **RETRY_POLICY)
def mock_ai(idempotency_key: str, text: str) -> None:
    """Deterministic stand-in for an AI call. Real providers need their own approved task (consent, caps)."""
    require_idempotency_key(idempotency_key)  # a ValueError is not retried: bad input never succeeds on retry
    # Intentionally no effect: slice 7 adds the durable idempotency claim and a countable effect to test against.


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
