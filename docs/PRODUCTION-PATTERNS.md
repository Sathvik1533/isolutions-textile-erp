# Production patterns register

A pattern is listed here only when it is **actually implemented**, or **planned for a named task** with a concrete failure it prevents. A pattern name is never evidence of production readiness.

Per implemented pattern record: problem solved, why this pattern, code paths, textile ERP scenario, failure behaviour, configuration/resource trade-offs, automated test, NFR IDs.

## Planned (nothing implemented yet — M0)
| Pattern | Failure it prevents | Planned task | NFR | Status |
|---|---|---|---|---|
| Transactional outbox + idempotency keys | Lost or duplicated ERP events between commit and send | T13 | N09 | Planned |
| Exponential backoff with jitter, bounded retries, dead-letter queue | Retry storms when the cloud or connector is down | T13, T15 | N09, N16 | Planned |
| Optimistic concurrency (version column) | Two devices overwriting the same preference/draft | T09, T11, T23 | N08 | Planned |
| Cursor (keyset) pagination over a stable snapshot | Skipped/duplicated rows and slow deep pages | T08, T09 | N03 | Planned |
| RBAC + PostgreSQL row-level security + permission epochs | Cross-tenant reads, stale grants after revocation | T06 | N08 | Planned |
| Request and DB statement timeouts | One slow report blocking workers | T08 | N03, N05 | Planned |
| Circuit breaker + graceful degradation for AI providers | Provider outage taking down AI and core flows | T20 | N15, N01 | Planned |
| Rate limiting (login, AI, exports) | Brute force, cost blow-up | T04, T19 | N08, N17 | Planned |
| Credit reservation ledger (idempotent) | Double charging on retries / concurrent devices | T19 | N14 | Planned |
| Correlation IDs + tracing | Untraceable failures across Django/FastAPI/Celery | T01 (correlation IDs implemented; tracing T32) | N16 | Implemented (IDs) / Planned (tracing) |
| Health and readiness endpoints | Routing traffic to a broken instance | T01 | N01 | Implemented (T01) |
| Feature flags | Risky integrations switched on for everyone | T13, T20 | N18 | Planned |
| Cache-aside with tenant/permission-scoped keys | Cross-tenant cache leaks, stale data | T08 | N03, N08 | Planned |
| Connection pooling (bounded) | DB connection exhaustion on a small VM | T01, T25 | N05 | Implemented (T01) / T25 tuning |
| Bulkhead (separate Celery queues per workload) | Large exports starving AI or sync jobs | T15 | N05 | Planned |
| Backpressure (bounded queues, 429/Retry-After) | Memory growth under bursts | T13, T25 | N05 | Planned |
| Reconciliation jobs | Silent drift between ERP and read model | T13 | N09 | Planned |
| API and schema versioning (`/api/v1`, expand–contract migrations) | Old mobile builds breaking on new API | T02 | N18 | Planned |

## Implemented
### T00.2 spike only — AUTH (N08, N01, N03)
- **Authoritative session checks.** A clerk whose logout missed Valkey could still see stock. Django `coresvc/identity/authn.py` calls Auth `authsvc/app.py` on every request. Auth checks PostgreSQL even on cache hits. A committed revoke denies access, outages block reports with 503. The added latency is measured in [§12](AUTH-ARCHITECTURE.md#12-evidence). Covered by `test_resilience.py`.
- **Single-flight and one-time rotation.** Parallel reports must share one refresh. Auth consumes a token once under a session lock and audits and revokes on reuse. A lost reply costs another login. See `test_sessions.py` for the race, synthetic client and recovery tests. Mobile implementation belongs to T04.

### T01 local foundation — implemented patterns (development evidence only; CI amd64 for Slices 7–9 `CI NOT RUN (local only)`)
- **Fail-fast configuration (`N08`, `N16`).**
  - *Problem & why:* Booting with missing secrets or `change-me*` template placeholders outside `local`/`ci` (or widened JWT lifetimes in `auth`, or live AI / non-zero spend cap in `ai-sync`) silently creates insecure deployments.
  - *Code paths:* `services/core/core/config.py` (`read_config`), `services/auth/authsvc/config.py` (`read_config`, bounded `ACCESS_LIFETIME = (300, 60, 300)`), `services/auth/authsvc/keys.py` (`load_signing_key` Ed25519-only fail-closed), `services/ai-sync/aisync/config.py` (`read_config`).
  - *Textile scenario & failure behaviour:* Missing secret or `AUTH_ACCESS_LIFETIME_SECONDS=86400` logs one `CRITICAL` JSON line naming only the variable (never the value) and exits `1` before opening a listening socket.
  - *Tests:* `services/core/tests/test_config.py`, `services/auth/tests/test_config.py`, `test_keys.py`, `services/ai-sync/tests/test_config.py`.
- **Health and readiness probes (`N01`).**
  - *Problem & why:* Routing traffic to an unready instance drops user requests, whereas failing liveness (`/healthz`) on a DB outage triggers orchestrator restart loops.
  - *Code paths:* `services/core/core/health.py`, `services/auth/authsvc/app.py` (`/healthz`, `/readyz` checks PG only, not Valkey), `services/ai-sync/aisync/app.py` (`/healthz`, `/readyz` checks broker Valkey + PostgreSQL), `infra/compose/nginx.conf`.
  - *Textile scenario & failure behaviour:* During a PG pause, `/healthz` stays `200`; `/readyz` returns `503` in `<= 2.4s` (bounded `statement_timeout = 1500ms` / `2s` connect) and recovers automatically when PG returns.
  - *Tests:* `services/core/tests/test_health.py`, `services/auth/tests/test_app.py`, `services/ai-sync/tests/test_app.py`.
- **Bounded connection pools (`N05`).**
  - *Problem & why:* Unbounded pools exhaust small VM PostgreSQL connection limits under burst traffic.
  - *Code paths:* `services/core/core/settings.py` (psycopg pool max 4 × 2 gunicorn workers = 8 per container, lazy per-worker init after `preload_app` fork), `services/auth/authsvc/db.py` (`POOL_SIZE = 5`, `max_overflow = 0`, `POOL_TIMEOUT_SECONDS = 2`, `pool_pre_ping = True`), `services/ai-sync/aisync/db.py` (`DB_CONNECT_TIMEOUT_SECONDS = 2`, `READY_STATEMENT_TIMEOUT_MS = 1500`).
  - *Textile scenario & failure behaviour:* 50 clerks opening reports simultaneously wait up to `2s` for a pooled `auth` connection rather than opening unbounded PostgreSQL backends.
  - *Tests:* `services/core/tests/test_health.py` (fork-safe preload test), `services/auth/tests/test_app.py`.
- **Correlation IDs (`N16`).**
  - *Problem & why:* Multi-service failures (`nginx` -> `auth` -> `core` -> `aisync` Celery worker) cannot be traced without one shared `X-Request-ID`.
  - *Code paths:* `services/{core,auth,ai-sync}/{core,authsvc,aisync}/jsonlog.py`, `core/middleware.py`, `authsvc/app.py`, `aisync/app.py`, `aisync/tasks.py` (`request_id_var`), `infra/compose/nginx.conf`.
  - *Textile scenario & failure behaviour:* Valid `X-Request-ID` (`8..64` alnum) is preserved across HTTP, `problem+json` errors, and Celery task logs; invalid/missing IDs get a fresh `uuid4().hex`; probe paths log at `DEBUG` and query strings are omitted.
  - *Tests:* `services/core/tests/test_request_and_errors.py`, `services/auth/tests/test_app.py`, `services/ai-sync/tests/test_app.py`.
- **Service-to-service credential + `503 AUTH_UNAVAILABLE` boundary (`N01`, `N08`, `N16`).**
  - *Problem & why:* Internal endpoints must reject end-user `Bearer` tokens, avoid timing leaks, and never turn upstream timeouts/5xx/HTML gateway errors into unhandled `500`s or secret leaks.
  - *Code paths:* `services/core/core/internal.py` (`InternalView`, `ServiceCredential` with `hmac.compare_digest` on `X-Service-Token`, `# shortcut:` `ServiceCheckView`), `services/auth/authsvc/core_client.py` (`check_core_service`, `SERVICE_CALL_TIMEOUT_SECONDS = 2.0`), `services/auth/authsvc/problems.py` (`problem_body`, `AUTH_UNAVAILABLE`).
  - *Textile scenario & failure behaviour:* Missing/wrong/`Bearer` tokens return `401 SERVICE_UNAUTHORIZED`; Nginx blocks `/internal/v1/*` externally (`404`); upstream timeout, refused connection, `5xx`, or non-JSON response maps to `503 AUTH_UNAVAILABLE` (`retryable: true`) with sanitized warning logs only.
  - *Tests:* `services/core/tests/test_internal.py` (6/6), `services/auth/tests/test_core_client.py` (13/13 including real `127.0.0.1` `client=None` + negative no-leak check).
- **Durable idempotency + late-ack worker recovery (`N05`, `N09`).**
  - *Problem & why:* Celery `task_acks_late=True` and `task_reject_on_worker_lost=True` prevent lost jobs on worker `SIGKILL`, which means tasks can be redelivered and must not double-apply business effects.
  - *Code paths:* `services/ai-sync/aisync/celery_app.py` (`task_acks_late=True`, `VISIBILITY_TIMEOUT_SECONDS=1800`, `worker_prefetch_multiplier=1`, JSON-only, no result backend), `aisync/idempotency.py` (`claim_and_record_effect`), `aisync/db.py` (`aisync.idempotency_claims` `PRIMARY KEY (tenant_id, task_name, idempotency_key)` + `aisync.mock_effects`), `aisync/tasks.py` (`mock_ai`, `TransientError` exponential jittered backoff).
  - *Textile scenario & failure behaviour:* If a worker dies before commit, 0 rows persist and redelivery executes once; if killed after commit but before ack, redelivery hits `ON CONFLICT DO NOTHING` and skips the duplicate effect; tenant A never blocks tenant B.
  - *Tests:* `services/ai-sync/tests/test_idempotency.py`, `test_celery.py` (unit/mocked locally; live Valkey 9.2.2 + Compose `verify.py` is `CI NOT RUN (local only)`).
- **Graceful `SIGTERM` request drain (`N01`, `N05`).**
  - *Problem & why:* Hard-killing API containers during deploys drops in-flight clerk requests mid-response.
  - *Code paths:* `services/core/gunicorn.conf.py` (`graceful_timeout = 25`), `services/auth/authsvc/__main__.py` & `services/ai-sync/aisync/__main__.py` (`uvicorn` `timeout_graceful_shutdown = 20`), `infra/compose.yaml` (`stop_grace_period: 40s`), exec-form `CMD` in all three `Dockerfile`s.
  - *Textile scenario & failure behaviour:* On `SIGTERM`, servers finish active requests (`200`), refuse/close new connections, run lifespan pool disposal, and exit cleanly without `SIGKILL`.
  - *Tests:* `services/{core,auth,ai-sync}/tests/test_graceful_drain.py` (positive ~0.4s in-flight `200` + negative post-`SIGTERM` connection refusal).
