# Mobile API Integration Audit + Mobile API and Backend Requirements

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. Labels: see [README](README.md). Endpoints are listed only where they exist in code; nothing is invented.

## Part A — Audit (Existing)

### A1. HTTP client

| Item | Existing behaviour | Evidence | Status |
|---|---|---|---|
| Base URL | `EXPO_PUBLIC_API_BASE_URL`; dev default `http://127.0.0.1:18000`; **https required outside development**, except gate-only loopback | [apiClient.ts:48-131](../../apps/mobile/src/auth/apiClient.ts) | Implemented and verified |
| Client | Native `fetch` (no axios) | apiClient.ts:226 | Implemented |
| Timeout | 10 s per request through `AbortController` | apiClient.ts:49, 216-241 | Implemented and verified |
| Error mapping | RFC 7807 `application/problem+json` → typed `ApiError` (`code`, `retryable`, `retryAfterSeconds`, request id) | apiClient.ts:19-42, 195-210, 283 | Implemented and verified |
| Retry policy | No automatic retry except **one** replay after a successful token refresh on 401; `Retry-After` parsed and surfaced to the UI (default 60 s on 429) | sessionManager.ts:443; apiClient.ts:137, 195-197 | Implemented |
| Auth header | Bearer access token through `sessionManager.authorizedFetch` | sessionManager.ts | Implemented and verified |
| Token refresh | Single-flight, generation-guarded; rotation-pending state survives app kill | sessionManager.ts:157, 293-405 | Implemented and verified (lost-response tests, M2-CLOSEOUT) |
| Request id | `createRequestId()` sent and shown as support code | (tabs)/index.tsx:8 | Implemented |
| Cancellation | Timeout abort only; no cancellation on screen unmount or context switch for future report calls | — | Partial |
| Pagination | None yet on main (report paging reported in an open PR, T09) | — | Missing on main |
| File upload / download | None | — | Missing |
| API versioning | URL prefix `/api/v1/`; contract artifacts in `packages/contracts/openapi` | core/urls.py | Implemented (prefix); no client version negotiation |
| Connectivity awareness | No NetInfo; offline shows the generic network error | — | Missing |
| Idempotency keys | Not sent by the client (no write endpoints yet) | — | Not applicable yet |

### A2. Endpoint inventory (Existing on `main`)

| Endpoint | Service | Used by mobile | Reusable by WPF / Web |
|---|---|---|---|
| `POST /api/v1/auth/login` | FastAPI auth ([app.py:236](../../services/auth/authsvc/app.py)) | Yes | Yes. Plain REST + JSON, no mobile-specific shape |
| `POST /api/v1/auth/refresh` | FastAPI auth (app.py:283) | Yes | Yes |
| `POST /api/v1/auth/logout` | FastAPI auth (app.py:328) | Yes | Yes |
| `POST /api/v1/auth/logout-all` | FastAPI auth (app.py:333) | Yes | Yes |
| `GET /api/v1/me` | Django core ([urls.py:13](../../services/core/core/urls.py)) | Yes (Home) | Yes |
| `GET /api/v1/context/options` | Django core (urls.py:15) | Yes | Yes |
| `GET / PUT / DELETE /api/v1/context` | Django core (urls.py:16) | Yes ([contextApi.ts:120-171](../../apps/mobile/src/context/contextApi.ts)) | Yes |
| `GET /api/v1/sync-status/` | Django core (urls.py:14) | Background poll, does not extend idle | Stub: returns `{"status":"ok"}` only ([views.py:88-94](../../services/core/core/identity/views.py)) |
| `/internal/v1/*` (jwks, introspect, revoke-all, identity resolve/events) | auth + core | No (service-to-service) | n.a. |
| `GET /healthz`, `/readyz` | core | No | Ops |

**Conclusion:** the existing APIs are client-neutral. WPF, Web ERP and mobile can share them as they are, with no mobile-only backend.

## Part B — Mobile API and Backend Requirements (Proposed unless marked)

| ID | Requirement | Why mobile needs it | Status |
|---|---|---|---|
| API-01 | Every business endpoint under `/api/v1`, problem+json errors, no 500 for auth failures | One client contract across Desktop, Web, Mobile | **Selected** (CLAUDE.md, DECISIONS #25) |
| API-02 | Server-derived tenant and context on every call; the client never sends tenant id as authority | Tenant isolation (ADR-61) | **Selected** |
| API-03 | Report manifest API: groups, definitions, filter schema, columns, summary formulas, outputs; versioned with an ETag | Dynamic report engine without app releases (DECISIONS #63) | **Captured** (PRD F03); endpoint not on main |
| API-04 | Report run API: manual Search → snapshot id → summary first → cursor pages → drill by snapshot | Small screens, poor networks, stable paging (CLAUDE.md "summary-first, paging, stable snapshots") | **Captured**; reported in open PRs T08/T09 |
| API-05 | Favourites, last 10 recents, per-user grid preferences, synced across devices | PRD F07 | **Captured** |
| API-06 | Output API: request PDF / Excel for a snapshot → async job → short-lived signed download URL → audit row | Printable reports on mobile (owner-approved requirement §23) | **Captured** requirement; design Proposed (see Reporting doc) |
| API-07 | Client-facing sync status and data freshness per company (replace the stub) | Users must see how fresh the data is (ADR-40, T16) | **Captured** |
| API-08 | Device registration fields: installation id, platform, OS version, app version, push token, label | Device list, revoke a lost phone, push, support | Proposed (MD-12) |
| API-09 | Push notification fan-out service with per-user, per-company preferences | Approvals and alerts, if approved (MD-07) | Proposed |
| API-10 | Live permission and revocation signal (selective WebSocket or push + epoch check) | PRD F04 live permission updates | **Selected** direction (DECISIONS #25) |
| API-11 | Idempotency-Key header on every write (staging drafts, approvals, preferences) | Mobile retries on flaky networks must never duplicate | **Selected** principle (T13/T20/T32 resilience rows); per-endpoint design Proposed |
| API-12 | Cursor pagination with server-enforced page size caps; never return thousands of rows | Mobile memory and performance (N03, N04, N06) | **Captured** |
| API-13 | Request cancellation honoured server-side for long report runs (statement timeout, cancellation endpoint or job cancel) | User switches context or leaves the screen | Proposed |
| API-14 | Attachment upload (photos, documents) through pre-signed object-storage URLs with size/type limits and virus scanning | Smart Entry photos, quality inspection, if approved | Proposed. **Needs object storage, which is an R2 purchase (DECISIONS #48)** |
| API-15 | Organization resolver endpoint (workspace code → tenant display info, rate-limited, no enumeration) | Replaces the mock resolver (S2) | **Captured** (DECISIONS #65); endpoint missing |
| API-16 | Minimum-supported-client-version response (HTTP 426 or header) and forced-update screen | Safe API evolution with store-installed apps | Proposed |
| API-17 | Rate limiting per user, device and tenant with Retry-After | Already parsed by the client | **Selected** for auth (DECISIONS #41); extend to report and output APIs |
| API-18 | Audit log for Search, Excel, PDF, Print, share, WhatsApp, email | DOMAIN-REPORTING audit rules | **Captured** |

### Additional backend capabilities mobile requires (summary)
Report manifest and run, output generation and signed download, sync and freshness status, device registry, push notifications, organization resolver, attachment storage (if approved), client-version gate, live permission signal.
