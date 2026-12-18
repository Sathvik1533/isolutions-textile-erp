# Data flows (cumulative)

How data moves end to end. Each flow is **Planned** until implemented and tested; then it gets file paths, tests and status **Implemented** / **Verified**. Source design: [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md), [DESKTOP-SYNC.md](DESKTOP-SYNC.md), [AI-HARNESS.md](AI-HARNESS.md).

Template per flow: trigger → hops (file/function, data shape, auth/tenant check, timeout/retry, failure behaviour) → persistence → sync/async boundaries → diagram → tests → NFR IDs → status.

## F-01 Login and workspace selection — Planned (M2)
```mermaid
sequenceDiagram
  participant App as Mobile app
  participant Auth as FastAPI Auth
  participant Core as Django core API
  participant Ver as ERP verifier (mock in dev)
  participant PG as PostgreSQL
  App->>Auth: POST /api/v1/auth/login (username, password)
  Auth->>Ver: Verify credentials with a short timeout
  Ver-->>Auth: Verified ERP identity or stop on failure
  Auth->>Core: POST /internal/v1/identity/resolve
  Core-->>Auth: Active user, tenant and epochs or deny
  Auth->>PG: Store device session and refresh token hash
  Auth-->>App: Access token and rotating refresh token
  App->>Core: GET /api/v1/context (company → branch → outlet → FY)
  Core->>Core: Verify Ed25519 signature and claims
  Core->>Auth: Introspect every protected request
  Auth->>PG: Check committed session, identity and time limits
  Auth-->>Core: Active identity or stop (inactive or unavailable)
  Core->>Core: Check live membership and permissions
  Core-->>App: Authorized choices only
```
Failure: verifier unavailable → fail closed (no login). Password never stored or logged.

### Session renewal (T00.2 spike, mobile implementation T04)
1. The clerk resumes the app. Stock and inward reports share one refresh operation.
2. Auth locks the PostgreSQL session and consumes the token once. The app stores the new pair atomically before resuming safe requests.
3. Lost response → clear protected state and sign in again. Reuse → revoke the device session and audit. Logout → the next protected check denies access even before cache cleanup.

## F-02 Report Search (manual) — Planned (M3)
User fills filters → taps **Search** (no auto-load) → Core checks permission + tenant → runs approved parameterised report query → stores ordered result IDs as a stable snapshot → returns summary first + first page (25–50 rows) → next pages by cursor within the snapshot, permissions re-checked each page. Stale responses discarded.

## F-03 Desktop ERP → cloud sync — Planned (M4, blocked on O01)
ERP transaction commits business row + outbox event in one transaction → .NET connector polls outbox → HTTPS POST to FastAPI sync ingress with idempotency key (event_id) → dedupe + version check → write read-model projection → ack only after durable commit → reconciliation job compares totals.

## F-04 AI Smart Entry — Planned (M6)
Photo/voice → FastAPI AI service (HTTP 202 + task ID) → Celery job → provider adapter → typed extraction → validation against master data via Django API → editable preview → human approval → app-owned staging + Excel export. No ERP posting.

### T01 Slice 5 local readiness request

1. A developer calls `GET http://127.0.0.1:18001/readyz`. Docker sends it to
   Nginx. The listener fixes the destination as `auth:8000`. Ports 18000 and 18002
   select core and ai-sync respectively.
2. Nginx checks the exact path and method. It forwards a validated or newly
   generated request ID. Auth reads PostgreSQL on the private network and returns
   its readiness result with that ID. The ai-sync readiness check reads its broker.
3. Nginx passes the result back. An unknown path receives a local 404. A failed
   upstream connection receives a bounded 503 with the same ID. Nginx records
   the listener, status, duration and ID. Internal identity and introspection
   calls use private service names. Their authenticated exchange belongs to Slice 6.

## F-05 Auth -> Core internal service check — Implemented locally (T01 Slice 6 + Unit A fixes)

- **Trigger & hops:** `authsvc.core_client.check_core_service(config, request_id)` sends `GET http://core:8000/internal/v1/service-check` over the private `isolutions_default` network (`SERVICE_CALL_TIMEOUT_SECONDS = 2.0`), passing `X-Service-Token` (mounted from `/run/secrets/service_token_from_auth`) and `X-Request-ID`.
- **Core validation (`services/core/core/internal.py`):** `ServiceCheckView` (`# shortcut:` proof endpoint until T04 replaces it with `/internal/v1/identity/resolve` and `/internal/v1/identity/events`) uses `InternalView` + `ServiceCredential`, verifying `X-Service-Token` with `hmac.compare_digest` (rejects user `Bearer` tokens, missing, or wrong tokens with `401` `application/problem+json` `SERVICE_UNAUTHORIZED` and echoed `X-Request-ID`). On valid credential, returns `200 {"status": "ok"}` with `Cache-Control: no-store`.
- **External ingress boundary (`infra/compose/nginx.conf`):** Nginx rejects `/internal/v1/service-check` on host port `127.0.0.1:18000` with `404 NOT_FOUND` before reaching `core`.
- **Failure fallback (`services/auth/authsvc/core_client.py` + `problems.py`):** Both injected-client (`client is not None`) and owned-client (`client is None`) paths catch `(httpx.HTTPError, httpx.InvalidURL)` (timeouts, refused connections, invalid URLs), upstream `>= 500` status codes, and non-JSON/non-dict responses (e.g., HTML gateway error pages), logging only the sanitized error type + `request_id` (never token, URL, or raw body) and returning `(503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), echoed_rid)` with `retryable: true` — never `500`.
- **Tests & status:** `services/core/tests/test_internal.py` (6/6), `services/auth/tests/test_core_client.py` (13/13, real local `127.0.0.1` server + fault injection + no-leak negative test) pass locally (`development evidence only`); Slice 6 `Compose foundation (CI amd64)` passed on `5ac8cc1` (PR #6 run `50166619823`); Unit A `503 AUTH_UNAVAILABLE` hardening on `slice/T01-fixes` is `CI NOT RUN (local only)`. NFRs: N01, N08, N16.

```mermaid
sequenceDiagram
  participant Auth as FastAPI Auth (core_client)
  participant Core as Django Core (/internal/v1/service-check)
  Auth->>Core: GET /internal/v1/service-check (X-Service-Token, X-Request-ID)
  alt Valid X-Service-Token
    Core-->>Auth: 200 {"status": "ok"} (Cache-Control: no-store, X-Request-ID)
  else Missing / wrong / Bearer token
    Core-->>Auth: 401 problem+json SERVICE_UNAUTHORIZED (X-Request-ID)
  else Timeout / ConnectError / non-JSON / >=500
    Auth->>Auth: Log sanitized error class + request_id only
    Auth-->>Auth: 503 problem+json AUTH_UNAVAILABLE (retryable: true)
  end
```

## F-06 AI/Sync durable task idempotency & late-ack recovery — Implemented locally (T01 Slice 7)

- **Trigger & hops:** Caller enqueues `aisync.mock_ai(idempotency_key, text, tenant_id=...)` on queue `isolutions.aisync` in the **broker** Valkey instance (`noeviction` + AOF persistence, JSON-only serialization, `task_ignore_result=True`).
- **Validation & retry policy (`services/ai-sync/aisync/tasks.py` & `celery_app.py`):** `require_idempotency_key` (`^[A-Za-z0-9_.:-]{16,128}$`) and `require_tenant_id` (`^[A-Za-z0-9_.:-]{1,64}$`) fail immediately on invalid input (`ValueError`, not retried). `TransientError` retries with exponential backoff (`retry_backoff=2`, `retry_backoff_max=300`, `retry_jitter=True`, `max_retries=5`), bounded by `VISIBILITY_TIMEOUT_SECONDS = 1800` (`> SOFT_TIME_LIMIT_SECONDS = 60` / `HARD_TIME_LIMIT_SECONDS = 90` + retry budget).
- **Atomic claim + effect (`services/ai-sync/aisync/idempotency.py` & `db.py`):** `claim_and_record_effect(...)` opens a single `psycopg` transaction (`connect_timeout=2`) and inserts `(tenant_id, task_name, idempotency_key)` into `aisync.idempotency_claims` (`PRIMARY KEY (tenant_id, task_name, idempotency_key)`) with `ON CONFLICT DO NOTHING RETURNING idempotency_key`. Only when a row is returned does it insert into `aisync.mock_effects` (`effect_count = 1`) and commit.
- **Late-ack & crash recovery:** Because `task_acks_late=True` and `task_reject_on_worker_lost=True` (`worker_prefetch_multiplier=1`), a worker killed (`SIGKILL`) *before* commit leaves 0 rows and redelivers cleanly; a worker killed *after* commit but *before* ack triggers broker redelivery where `ON CONFLICT DO NOTHING` returns `False` and skips duplicate effects. Separate `tenant_id` values never block each other.
- **Tests & status:** `services/ai-sync/tests/test_idempotency.py`, `test_celery.py`, `test_app.py` (84/84 on `slice/T01-slice9`, `development evidence only`); live Compose Valkey 9.2.2 + Celery 5.7.0 acceptance (`infra/compose/verify.py`: run, dedup, tenant isolation, countdown/ETA, retry, retry exhaustion, `kill -9` recovery, broker restart) is `CI NOT RUN (local only)` (Valkey remains **CONDITIONAL D2**). NFRs: N05, N09, N16.

## F-07 Tenant routing and relocation (ADR-61) — Planned (routing T05/T06 in M2; relocation drill T24/T25 in M7)
```text
 Routing (every protected request)
  token (tid) --verify--> live membership --> registry: tenant -> server, database, state
     state = active      -> take a pooled connection from the lazy, bounded pool, run the request
     state = relocating  -> reads allowed, writes get 503 + Retry-After (write fence)
     state = disabled    -> 403; any client-supplied database or host is ignored

 Relocation (one tenant, planned window)
  1 verify target + fresh backup  2 registry: relocating (fence writes)  3 pause ERP sync at a checkpoint
  4 backup -> restore on target   5 reconcile (row counts, checksums, roles, grants)
  6 cutover: registry points to target, pools drain and reconnect   7 resume sync from the checkpoint
  8 keep source read-only until verified; rollback = flip the registry back   9 unfence, audit entry
```
Failure points to test: target unreachable, restore mismatch (stop before cutover), crash after cutover, Valkey down during the fence, sync resuming from a stale checkpoint. Clients keep using `api.isolutionsaiii.com`; nothing in the app changes.

## F-08 Organization context selection (T05) — Implemented locally (T05.1 to T05.3)
```text
 GET options -> token (tid, sid) -> live grants -> visible tree (company > branch > outlet > year)
   one authorized option at a level -> auto-select; outlets disabled for the organization -> skip the level
   zero companies -> state no_access (business endpoints: 403 CONTEXT_NO_ACCESS)
 PUT context -> validate all four against the same tree -> upsert one row per (user, session)
 any business endpoint -> require_context: reload the stored selection, revalidate against live grants NOW
   grant removed or entity deactivated -> delete the selection, 403 CONTEXT_REVOKED (client clears its state)
```
Evidence: 40 tests in `services/core/tests/test_context.py`; six safeguards and four tenant filters each proven by a mutation that makes a test fail. Development evidence until the CI run is linked.

Row-level security (T06.3): every orgctx table has a forced policy `tenant_id = current_setting('app.tenant_id')`. The repository sets that value per transaction (`set_config(..., true)`), so it never leaks through a pooled connection, and an unset value matches no row. 13 leak tests run as a non-superuser role; four safeguards (setting never applied, session-level setting, always-true policy, always-true write check) were each broken on purpose and caught.

