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
| Correlation IDs + tracing | Untraceable failures across Django/FastAPI/Celery | T01, T32 | N16 | Planned |
| Health and readiness endpoints | Routing traffic to a broken instance | T01 | N01 | Planned |
| Feature flags | Risky integrations switched on for everyone | T13, T20 | N18 | Planned |
| Cache-aside with tenant/permission-scoped keys | Cross-tenant cache leaks, stale data | T08 | N03, N08 | Planned |
| Connection pooling (bounded) | DB connection exhaustion on a small VM | T01, T25 | N05 | Planned |
| Bulkhead (separate Celery queues per workload) | Large exports starving AI or sync jobs | T15 | N05 | Planned |
| Backpressure (bounded queues, 429/Retry-After) | Memory growth under bursts | T13, T25 | N05 | Planned |
| Reconciliation jobs | Silent drift between ERP and read model | T13 | N09 | Planned |
| API and schema versioning (`/api/v1`, expand–contract migrations) | Old mobile builds breaking on new API | T02 | N18 | Planned |

## Implemented
### T00.2 spike only — AUTH (N08, N01, N03)
- **Authoritative session checks.** A clerk whose logout missed Valkey could still see stock. Django `coresvc/identity/authn.py` calls Auth `authsvc/app.py` on every request. Auth checks PostgreSQL even on cache hits. A committed revoke denies access, outages block reports with 503. The added latency is measured in [§12](AUTH-ARCHITECTURE.md#12-evidence). Covered by `test_resilience.py`.
- **Single-flight and one-time rotation.** Parallel reports must share one refresh. Auth consumes a token once under a session lock and audits and revokes on reuse. A lost reply costs another login. See `test_sessions.py` for the race, synthetic client and recovery tests. Mobile implementation belongs to T04.
