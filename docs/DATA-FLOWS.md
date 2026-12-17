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
