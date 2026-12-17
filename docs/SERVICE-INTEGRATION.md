# Service integration contracts

Status: **design only (M0)**. No service exists yet. Update this file in the same PR that changes any contract.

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

## Sync, async, concurrency, parallelism, background, synchronization — plain definitions
- **Synchronous**: the caller waits for the answer (Django view returns the report page).
- **Asynchronous**: the caller can do other work while waiting for I/O (FastAPI awaiting an AI provider).
- **Concurrency**: many tasks in progress at once, taking turns (one event loop serving 100 waiting requests).
- **Parallelism**: many tasks literally running at the same instant on different CPU cores (several Celery worker processes).
- **Background processing**: work moved out of the request entirely (Excel export job) — the user gets a task ID.
- **Cross-platform data synchronization**: keeping ERP, cloud and devices consistent over time (outbox, versions, reconciliation) — a data problem, not a threading problem.
