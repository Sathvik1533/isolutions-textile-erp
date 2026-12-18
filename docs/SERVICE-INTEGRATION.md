# Service integration contracts

Status: **T01 local foundation implemented (health/readiness, `auth` -> `core` service-check boundary, and `aisync` durable idempotency implemented; identity/business endpoints remain Planned for T04+)**. Update this file in the same PR that changes any contract.

## Ownership
| Concern | Owner | Others may… |
|---|---|---|
| Sessions, rotation, revocation | FastAPI Auth | Django calls authenticated introspection on every protected request |
| Users, tenant/RBAC, permission epochs | Django core | read via `/api/v1` only |
| Report manifests, search snapshots, exports, billing ledger, audit | Django core (its tables + migrations) | never write directly |
| Sync ingress (ERP events), projection writes | FastAPI ai-sync, **only** into sync-owned schema | Django reads projections via approved views |
| AI orchestration state (LangGraph checkpoints) | FastAPI ai-sync (own schema) | — |
| Long-running jobs | Celery workers (code owned by the service that enqueues) | durable status in PostgreSQL |

One migration owner per schema. No service runs migrations for another service's schema.

## Call rules
- Versioned HTTP (`/api/v1/...`) with OpenAPI contracts in `packages/contracts`. Breaking change → new version.
- Service-to-service auth: short-lived scoped token; user + tenant context passed and **re-validated** by Django. FastAPI never decides permissions itself.
- User authentication (ADR-37): the FastAPI auth service issues all user JWTs (EdDSA) and owns sessions; Django verifies them with the public key and never issues tokens. Internal contracts: `POST /internal/v1/identity/resolve` (auth → Django), `GET /internal/v1/jwks` and `POST /internal/v1/sessions/introspect` (Django → auth), outbox `identity.credential_changed` (Django → auth). See [AUTH-ARCHITECTURE.md](AUTH-ARCHITECTURE.md).
- Introspection sends `sid, uid, tid, cep, touch` from verified claims and server-side activity classification. Require matching active identity. Revoked → 401. Unknown status → 503. Valkey never authorizes a request.
- Refresh is single-use. All callers for a device session must share one request. Never automatically retry a refresh, including from proxies or middleware. Follow [lost-response recovery](AUTH-ARCHITECTURE.md#4-refresh-rotation-and-client-recovery-r8).
- Every call: explicit timeout, correlation ID header, idempotency key for writes, one retry layer only.
- Long operations: `202 Accepted` + `task_id`; client polls `GET /tasks/{id}` or receives a push event. Task state durable in PostgreSQL, not only in Redis.
- Async FastAPI handlers use async clients only; blocking/CPU work goes to a thread pool or Celery.
- No distributed transactions. Consistency via outbox + idempotency + reconciliation.

## T01 implemented internal & idempotency boundaries (local foundation)
- **Internal `auth` -> `core` service check (`GET /internal/v1/service-check`):**
  - Implemented in `services/core/core/internal.py` (`InternalView`, `ServiceCredential`, `# shortcut:` `ServiceCheckView` until T04 adds `/internal/v1/identity/resolve` and `/internal/v1/identity/events`) and `services/auth/authsvc/core_client.py` (`check_core_service`, `SERVICE_CALL_TIMEOUT_SECONDS = 2.0`).
  - **Contract:** `X-Service-Token` verified in constant time (`hmac.compare_digest`); user `Bearer` tokens, missing tokens, or wrong tokens return `401` `application/problem+json` `SERVICE_UNAUTHORIZED` with echoed `X-Request-ID`; external host ingress (`infra/compose/nginx.conf`) returns `404 NOT_FOUND`.
  - **`503 AUTH_UNAVAILABLE` boundary:** `core_client.check_core_service` maps network/URL errors (`httpx.HTTPError`, `httpx.InvalidURL`), upstream `>= 500`, and non-JSON/non-dict responses to `(503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), echoed_rid)` (`retryable: true`) with sanitized warning logs only (never `500`, never leaks token/URL/body).
- **`aisync` durable idempotency boundary (`aisync.idempotency_claims` + `aisync.mock_effects`):**
  - Implemented in `services/ai-sync/aisync/idempotency.py` (`claim_and_record_effect`), `services/ai-sync/aisync/db.py` (`ensure_schema`), and `services/ai-sync/aisync/tasks.py` (`mock_ai`).
  - **Schema & role isolation:** `aisync` owns schema `aisync`; `aisync-migrate` creates tables under the migrator role while runtime API/worker containers run under the least-privilege `aisync_app` role.
  - **Contract:** `(tenant_id, task_name, idempotency_key)` is claimed via `INSERT ... ON CONFLICT DO NOTHING RETURNING` in the **same** PostgreSQL transaction as the effect (`aisync.mock_effects`). Invalid keys/tenants raise `ValueError` without retry; `TransientError` retries with bounded jittered backoff (`max_retries=5`, `VISIBILITY_TIMEOUT_SECONDS=1800`). Live Valkey 9.2.2 + Compose acceptance (`verify.py`) remains `CI NOT RUN (local only)` (Valkey conditional D2).

## Sync, async, concurrency, parallelism, background, synchronization — plain definitions
- **Synchronous**: the caller waits for the answer (Django view returns the report page).
- **Asynchronous**: the caller can do other work while waiting for I/O (FastAPI awaiting an AI provider).
- **Concurrency**: many tasks in progress at once, taking turns (one event loop serving 100 waiting requests).
- **Parallelism**: many tasks literally running at the same instant on different CPU cores (several Celery worker processes).
- **Background processing**: work moved out of the request entirely (Excel export job) — the user gets a task ID.
- **Cross-platform data synchronization**: keeping ERP, cloud and devices consistent over time (outbox, versions, reconciliation) — a data problem, not a threading problem.
