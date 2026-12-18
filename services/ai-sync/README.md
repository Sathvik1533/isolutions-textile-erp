# services/ai-sync

Status: **T01 slice 4: skeleton.** FastAPI probes, a Celery worker foundation, fail-fast config, mock AI mode only. **No AI route, no live provider, no business table, no sync workflow.** Business schemas stay TEMP until the real desktop/web schema is supplied (ADR-05).

FastAPI for AI orchestration (AI-01/02/03) and desktop sync ingress; Celery for background work. It holds **no signing key** and has **no access to the session Valkey instance**: it reads only `VALKEY_BROKER_URL` (broker, no-eviction). Tests enforce this.

| Role | Command | What it does |
|---|---|---|
| API | `python -m aisync api` (image default) | `/healthz` (never touches Valkey), `/readyz` (broker ping, 3 s ceiling, 503 on failure) |
| Worker | `python -m aisync worker` | Celery worker on queue `isolutions.aisync`, concurrency 1 by default (max 4) |

Both roles validate configuration first and exit 1 with one JSON line on a bad or missing value. `AI_PROVIDER_MODE=live` is refused until its own approved task (consent, vendor review, cost caps).

## Celery foundation ([aisync/celery_app.py](aisync/celery_app.py), [aisync/tasks.py](aisync/tasks.py))
| Setting | Why |
|---|---|
| JSON only, never pickle | a poisoned queue message must not run code on a worker |
| no result backend, `ignore_result` | prompts and answers are not stored in Valkey |
| `acks_late` + `reject_on_worker_lost` | a crash means redelivery, not a lost job |
| `prefetch_multiplier=1`, `max_tasks_per_child=100` | fairness, little work lost on a crash, bounded memory growth |
| soft limit 60 s, hard limit 90 s | tasks cannot run forever |
| `visibility_timeout` 600 s (`AISYNC_VISIBILITY_TIMEOUT_SECONDS`, floor 420 s in production, 15 s in local/ci) and a restore sweep every 10 s | a killed worker's task is redelivered after about the timeout plus one sweep (about 10 minutes). The floor must exceed hard limit + longest retry delay, or a healthy task runs twice. Proven by a local experiment; the live proof is the Compose job |
| retry: exponential backoff from 2 s, capped 300 s, full jitter, 5 retries, only `TransientError` | spread-out retries; bad input is never retried |
| Celery's own task lines silenced; `aisync.task` logs name, id, state, timing, request id only | Celery prints arguments and results, which for AI are prompts |

**Idempotency:** every effectful task takes an `idempotency_key` ([aisync/idempotency.py](aisync/idempotency.py)). Slice 4 validates it. Slice 7 adds the durable claim (UNIQUE key inserted in PostgreSQL in the same transaction as the effect) and proves re-delivery has no double effect. **Not proven here:** worker kill/recovery, broker restart, late-ack redelivery and duplicate processing run against a real Valkey in CI (slices 7 and 9, DECISIONS #45).

## Checks (Python 3.13, Poetry 2.x; light, no Docker, no Valkey needed)
```sh
cd services/ai-sync
POETRY_VIRTUALENVS_IN_PROJECT=true poetry env use python3.13 && poetry install
poetry run ruff check . && poetry run ruff format --check . && poetry run mypy . && poetry run pip-audit --strict
poetry run pytest -q -W error::DeprecationWarning --cov
```
Image: multi-stage, non-root uid/gid 10001 (real group entry), digest-pinned base, build-time import guard for runtime dependencies, exec-form CMD.
