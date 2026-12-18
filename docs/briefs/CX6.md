# Brief: CX6 workload-control building blocks in ai-sync (lane B, PRIORITY 3)

Status: **Approved for assignment by Sathvik, 18 Dec 2026.** Template: docs/TASK-BRIEF-TEMPLATE.md. Reviewer: Claude. Report: docs/reports/CODEX.md. Builder: Codex.

Written for: the Codex builder and Sathvik.

## Why
ADR-61 section 2 requires **enforceable** noisy-neighbour protection, not dashboards. This brief builds the schema-independent primitives in `ai-sync`, the service that already owns Celery, Valkey and idempotency, so lane A can wire them into core and auth later. It is also the first step of TASKS row "T08/T10/T13 (workload controls)".

## Context to read
HANDOFF.md (top), docs/adr/0061-database-per-tenant-workload-isolation.md (sections 2, 3, 9), docs/NFR-SLO.md N21 to N25, DECISIONS #41, #42, #52, #61, #62, docs/reports/CODEX.md (CX1), `services/ai-sync/aisync/{config,celery_app,tasks,idempotency,db}.py`.

## File ownership
**You own:** `services/ai-sync/**` (new package `aisync/workload/`, tests, one Alembic migration), `docs/reports/CODEX.md`. Never edit `services/auth`, `services/core`, `apps/mobile`, `packages`, `.github`, compose files, DECISIONS, TECH-DEBT, PROGRESS, HANDOFF. New dependencies: none (psycopg, redis and Celery are already pinned).

## Scope
**In** (pure, typed, unit-testable logic first; real Valkey and PostgreSQL in the CI job that already has both services):
1. **Capacity classes and budgets:** `auth`, `report`, `sync`, `export`, `ai`. Configuration through the existing bounded-config pattern (DECISIONS #42): every limit is a positive bounded integer; a missing, zero, negative or absurd value refuses to start. **No configuration can mean "unlimited".** Authentication and light requests have reserved headroom that heavy classes cannot take.
2. **Admission controller:** per-tenant and global concurrency limits per class, atomic acquire and release (Valkey Lua script or one transaction, never read-then-write), TTL on every key so a crashed worker cannot leak a slot, separate key namespace from sessions and rate limits (#41), bounded key cardinality.
3. **Valkey-failure behaviour (ADR-61):** if Valkey is unreachable, fall back to a bounded in-process budget (global budget divided by configured worker count), **shed heavy classes** with a typed `Overloaded` result carrying `retry_after_seconds` (the service maps it to `503` and `Retry-After`), keep `auth` working on its in-process limit, log and count the failure, and never become unlimited. Recovery is automatic with a short hold-down so it does not flap.
4. **Tenant-fair scheduling:** a deficit or weighted round-robin chooser over per-tenant queues so one tenant cannot fill the workers while others have queued work; wire it into the existing `mock_ai` task path for tests (no real AI).
5. **Load shedding and backpressure:** reject heavy work early with `retry_after_seconds` when the class budget is spent or the pressure level is high; lightweight and `auth` work is never shed by heavy pressure.
6. **Protective-action controller (state machine):** input is a pressure signal (a plain number per class from an interface; real database and CPU sensors are NOT part of this brief), output is a concurrency cap per class with **hysteresis** (separate enter and exit thresholds, minimum dwell time, step-wise recovery). Every automatic action is written to an audit table `aisync.protective_actions` created by an **Alembic migration** (CX1 baseline exists): action, class, tenant (nullable), reason, old and new cap, observed value, time. The runtime role may INSERT and SELECT only (as for claims). No action ever provisions or buys anything.
7. Idempotency and retries stay as they are (existing claims, capped jittered retry policy); add tests that a shed task is retried with backoff and jitter and a duplicate does not double-apply.

**Out:** wiring into core or auth, real resource sensors, dashboards, any cloud resource, any change to existing task behaviour beyond the admission wrapper.

## Acceptance (each safety row needs a negative test and a control)
| # | Criterion | Evidence |
|---|---|---|
| 1 | Limits are bounded; zero, negative, huge, empty and non-numeric values refuse to start | config tests with failing controls |
| 2 | Per-tenant and global concurrency never exceeded under 50 and 200 concurrent attempts | real Valkey test in CI, counts exact |
| 3 | A crashed holder releases its slot by TTL; no leak after `kill -9` of a worker | CI test |
| 4 | Valkey down: heavy classes shed with `retry_after`, `auth` still admitted, never unlimited; automatic recovery without flapping | fault-injection test with Valkey stopped and restarted |
| 5 | Fair scheduling: a heavy tenant with 1,000 queued jobs cannot starve a light tenant with 5 | measured wait times, both tenants |
| 6 | Hysteresis: a noisy signal around the threshold causes at most one throttle and one recovery cycle; dwell time respected | state-machine tests on scripted signals; failing control with hysteresis disabled |
| 7 | Every automatic action is audited; runtime role cannot UPDATE or DELETE audit rows | real PostgreSQL grant tests (same style as claims) |
| 8 | `auth` and light requests are never shed by heavy pressure | test at maximum heavy pressure |
| 9 | Existing 119 ai-sync database tests, lint, mypy, pip-audit still pass; migrations upgrade and downgrade cleanly | CI amd64 |

## Real-world tests
Tenant ids with regional digits, trailing newline, 65 characters; clock jumps (use monotonic time for dwell and TTL decisions); two workers racing for the last slot; Valkey data loss (flush) mid-run; the same release twice; a huge burst; database down while auditing (the action still applies and the audit failure is logged and retried, never silently dropped).

## Time and handover
Give Sathvik your estimate first. Claude's expectation, a lower bound: **about 4 to 6 hours** including about 30 minutes of CI. Branch `feat/CX6-workload-controls`, one DRAFT PR from the latest `main`, CI green on the exact head SHA, report updated at each stop, never merge. Evidence is "CI amd64" with run links; local results are "development evidence only". Do not claim production readiness.
