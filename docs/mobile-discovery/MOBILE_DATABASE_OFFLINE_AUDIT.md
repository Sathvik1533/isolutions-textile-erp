# Mobile Database & Offline Audit + Mobile Database and Offline Requirements

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. Labels: see [README](README.md).

## Part A — Audit

### A1. Local storage technologies present

| Technology | Present | Used for | Evidence |
|---|---|---|---|
| expo-secure-store | Yes | Session envelope (tokens, sid, expiry, rotation flag); organization setup record | tokenStorage.ts:150-185; orgSetupStorage.ts |
| SQLite / expo-sqlite | **No** | — | Planned in MOBILE-ENGINEERING.md:3 |
| AsyncStorage / MMKV / Realm / WatermelonDB | No | — | package.json |
| File system cache | No | — | package.json |

Business data storage: **none**. Preferences: none persisted locally. Temporary cache: none. Secure credentials: SecureStore only. **Good**: nothing sensitive is in insecure storage.

### A2. Offline capability (§10 of the audit prompt)

| Question | Answer | Classification |
|---|---|---|
| Can the app open without internet? | It launches and shows Login. A stored session cannot be validated, so context loading shows an error with Retry and Sign out | Partially implemented |
| Which screens work offline? | None show data offline; error states are handled | Not implemented |
| Create or edit records offline? | No | Not implemented |
| Where are pending writes stored? | Nowhere; there are no writes | Not applicable (V1 has no ERP writes) |
| Synchronization queue? | None on the client | Not implemented |
| Retries? | One replay after token refresh; user-driven Retry buttons | Partially implemented |
| Failed operations recoverable? | Token rotation survives app kill (rotation-pending flag) | Implemented (auth only) |
| Duplicate submission prevention? | UI disables buttons while busy; no idempotency keys | Partially implemented |
| Conflicting edits detected? | n.a. | Not applicable |
| App closed during sync? | n.a. (auth rotation handled) | Not applicable |
| Pending sync shown to users? | No indicator | Not implemented |
| Inspect sync status? | No; the server endpoint is a stub | Not implemented |

## Part B — Offline and Online Product Strategy (Proposed)

The safe default for an ERP whose source of truth is SQL Server at the client site: **mobile is online-first, with bounded offline read and no offline financial or stock writes.**

| Workflow | Proposed classification | Reason |
|---|---|---|
| Login, org setup, context selection | **Online-only** | Needs server verification and live permissions (SEC-08) |
| Report library (groups, favourites, recents) | **Offline-read supported** (cached manifest, read-only) | Low sensitivity, speeds up start |
| Report results already searched | **Offline-read supported**, time-boxed (e.g. 24 h lease, owner to set), labelled "as of <time>", wiped on logout or revoke | Field staff with weak network; staleness must be visible |
| New report Search | **Online-only** | Live authorization and fresh data are mandatory |
| Downloaded PDF (invoice, ledger, challan) | **Offline-read supported**, sandboxed, retention-limited | Show the document to a party with no signal |
| Dashboard KPIs | Offline-read of the last snapshot with a staleness badge | Monitoring value |
| Master lookup (party, item, quality) | Offline-read **only if** the owner approves a bounded subset | Personal and commercial data on a device (MD-03) |
| Smart Entry draft (AI-03, staging only) | **Offline-write requiring later approval**: the draft is saved locally and encrypted, then uploaded, validated and approved online | Never posts to the ERP directly (DECISIONS #04) |
| Approvals (if approved, MD-02) | **Online-only** | Approval must re-check permission, version and freshness |
| Sales / purchase / stock / payment transactions | **Not suitable for offline operation** in V1 | Duplicates, stock and ledger integrity; V1 does not write to the ERP |
| Barcode stock lookup | Online-only (offline only with a cached, approved subset) | Stock must be current |
| Preferences (grid, favourites) | **Offline-write supported**: queued, last-write-wins per user per report | Low risk, user-owned data |

### Database and offline requirements

| ID | Requirement | Status |
|---|---|---|
| OFF-01 | expo-sqlite for bounded cache and drafts; encryption (SQLCipher or platform-backed) only after a compatibility test | **Selected** direction (MOBILE-ENGINEERING.md:3); POC needed |
| OFF-02 | Cache keys scoped to tenant + user + context; one tenant's data never readable in another session | **Selected** (MOBILE-ENGINEERING.md:5) |
| OFF-03 | Wipe on logout, inactive account, permission revoke, lease expiry | **Selected** |
| OFF-04 | Every cached result shows "as of" time and source watermark | Proposed |
| OFF-05 | Outbox table for user-owned writes (preferences, drafts), with idempotency key, attempt count, last error and user-visible state | Proposed |
| OFF-06 | Connectivity detection (NetInfo) + a global offline banner + per-screen "needs connection" state | Proposed (PRD:42 requires offline states) |
| OFF-07 | Retention limits: cached reports N hours, PDFs N days, drafts until approved or 30 days (owner sets N) | Unresolved (MD-15) |
| OFF-08 | Schema migrations for the local DB, versioned and tested on upgrade | Proposed |
| OFF-09 | Never cache a full ERP dataset; caps on rows and bytes per report and per device | **Selected** (PRD scope: "no full DB download") |
| OFF-10 | Offline lease length and offline verification policy | **Unresolved** (DECISIONS #09) |
