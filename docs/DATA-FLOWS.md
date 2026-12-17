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
  Core->>Core: Verify signature, session and live permissions
  Core-->>App: Authorized choices only
```
Failure: verifier unavailable → fail closed (no login). Password never stored or logged.

## F-02 Report Search (manual) — Planned (M3)
User fills filters → taps **Search** (no auto-load) → Core checks permission + tenant → runs approved parameterised report query → stores ordered result IDs as a stable snapshot → returns summary first + first page (25–50 rows) → next pages by cursor within the snapshot, permissions re-checked each page. Stale responses discarded.

## F-03 Desktop ERP → cloud sync — Planned (M4, blocked on O01)
ERP transaction commits business row + outbox event in one transaction → .NET connector polls outbox → HTTPS POST to FastAPI sync ingress with idempotency key (event_id) → dedupe + version check → write read-model projection → ack only after durable commit → reconciliation job compares totals.

## F-04 AI Smart Entry — Planned (M6)
Photo/voice → FastAPI AI service (HTTP 202 + task ID) → Celery job → provider adapter → typed extraction → validation against master data via Django API → editable preview → human approval → app-owned staging + Excel export. No ERP posting.
