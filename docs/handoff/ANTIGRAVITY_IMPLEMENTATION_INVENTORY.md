# Antigravity Implementation Inventory — Mobile App V1 (A–H)

- **Workspace:** `/Users/k.sathvik/Downloads/isolutions-textile-erp`
- **Branch:** `agent/antigravity-implementation`
- **Code Head Audited:** `38ff525210f8173ff76c71a81e1d16bed9ce8032` (vs upstream base `336e0f5078377170faebe605fec563dfa1762be8`)
- **Review Status:** `REVIEW PENDING`

---

## A. Architecture & Specification Reconciliation
- **R1 Reconciliation Pack (`558235d`):**
  - `./SPECIFICATION_EVOLUTION_MASTER_REPORT.md` — full inventory of git clones/worktrees, Desktop `_UPDATED` folders, Downloads specs, governing source hierarchy (Ranks 1–6), and evolution matrix (`v3.6` -> post-v3.6 owner decisions -> live repo baseline).
  - `./POST_V3_6_OWNER_DECISIONS_AND_CHANGE_REGISTER.md` — reconciles `OD-01`–`OD-20`, `PC-02`, `DECISIONS #69/#71/#72/#74/#75/#77`, and resolves conflicts `C-01`–`C-07` (including `OD-03`/`MD-01` superseded by `OD-20`, 15 global credits `1 task = 1 credit`, and `336e0f5` `v1.json` contract drift).
  - `./AUTHORITATIVE_REQUIREMENTS_BASELINE.md` — authoritative Mobile App V1 matrix (`MOB-AUTH-01` through `MOB-SES-01`) and cross-slice security/parity rules.
  - `./OPEN_OWNER_DECISIONS_REGISTER.md` — isolates Category D decisions (`CAT-D-01`–`CAT-D-06`) so dependency-ready Mobile work proceeds without guessing accounting, pricing, or vendor terms.
- **R4 Handoff & Coordination Docs (`558235d`, `0a5527b`, + current audit sync):**
  - `./SHARED_ENGINEERING_CONTROL.md` — single-writer coordination ledger between Antigravity (implementation) and Claude (independent review).
  - `./ANTIGRAVITY_IMPLEMENTATION_HANDOFF.md`, `./REQUIREMENTS_IMPLEMENTATION_TRACEABILITY.md`, `./CLAUDE_INDEPENDENT_REVIEW.md`, `./CLAUDE_REVIEW_FINDINGS.md`, plus the 5 comprehensive audit-disclosure files added in this commit.
- **4-App Compatibility (`OD-01`, `OD-11`, `OD-18`):** Zero edits to `apps/web/`, `connector/`, `services/`, `packages/contracts/`, `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md`, `docs/DECISIONS.md`, or sibling checkouts. Mobile consumes shared contracts strictly over HTTP without duplicating central identity, entitlement, or credit wallet authority.

---

## B. Implementation by Milestone (`336e0f5..38ff5252`)

| Milestone / Commit | Scope & Exact Files | Status |
|---|---|---|
| **Base (`336e0f5`)** | Upstream `feat/MR1-t09-t11-grid-tree-tabs` (Auth, Context, Org Setup, MR1 Reports PRs `#70` & `#73`, `364/364` tests). | Inherited Baseline |
| **M0 (`558235d`, `0a5527b`)** | Initial `docs/handoff/*.md` R1 reconciliation + R4 baseline + `SHARED_ENGINEERING_CONTROL.md`. | `IMPLEMENTED` (`REVIEW PENDING`) |
| **M1 (`3020b3c`)** | `apps/mobile/eas.json`, `app/_layout.tsx`, `app/index.tsx`, `src/theme/platform.ts`, `src/components/PrivacyMask.tsx`, `src/components/ScreenErrorBoundary.tsx`, `src/diagnostics/clientLogger.ts`, `src/auth/apiClient.ts`, `src/reports/reportsApi.ts`, plus 6 new/updated `__tests__/` files (`15` files total, `+1841/-72`). | `IMPLEMENTED` (`REVIEW PENDING`) |
| **M2 (`6d2f38b`)** | `apps/mobile/src/network/resilientFetch.ts`, `src/cache/sessionScopedCache.ts`, `src/components/OfflineBanner.tsx`, `app/(tabs)/_layout.tsx`, `src/context/OrgContextProvider.tsx`, plus 3 new test suites (`cachePurge.test.ts`, `networkResilience.test.ts`, `offlineBanner.test.tsx`) + `SHARED_ENGINEERING_CONTROL.md` (`9` files, `+2878/-84`). | `IMPLEMENTED` (`REVIEW PENDING`) |
| **Gate 2 Repair (`38ff5252`)** | `app/(tabs)/_layout.tsx` (`H-01`), `src/auth/apiClient.ts` (`L-01`), `src/diagnostics/clientLogger.ts` (Finding 1 & `L-02`), `src/cache/sessionScopedCache.ts` (Findings 2 & 3), `src/network/resilientFetch.ts` (Finding 4 & `L-02`), plus 4 test files (`9` files, `+427/-29`). | `IMPLEMENTED` (`REVIEW PENDING`) |
| **M3 (`T18` / `T15` / `BUG-T09-2`)** | 5 `react-native-svg` BI charts, Exports list (`GET /exports`, `/download`, 5s->30s polling), A4 print adapter, `409 STALE_SNAPSHOT` export disable, search abort wiring. | `NOT IMPLEMENTED` |
| **M4 (Mobile AI V1 & Credits)** | Unified Input Box (`ASK`, `EXPLAIN`, `CAPTURE`), non-AI helpers (`REMEMBER`, `WATCH`, `AUTOMATE` contract adapter), 15-credit UI (`PR #77` + `Idempotency-Key`). | `NOT IMPLEMENTED` |
| **M5 (Sessions / `F09` / A11y)** | `GET/DELETE /api/v1/auth/sessions` UI, `F09` manual share & comm status adapter, WCAG 2.2 AA & 200% font @ `320dp` audit. | `NOT IMPLEMENTED` |

---

## C. Authentication & Security
- **Implemented & Unit-Tested (`apps/mobile/`):**
  - Login, Ed25519 JWT + opaque refresh rotation, single-flight refresh, 15-min idle `AUTH_SESSION_EXPIRED`, `expo-secure-store` token storage, current/global logout (`src/auth/sessionManager.ts`, `src/auth/tokenStorage.ts`, `app/index.tsx`).
  - `DEVICE_GATE` build-profile isolation (`apps/mobile/eas.json`): `DEVICE_GATE="1"` and `EXPO_PUBLIC_DEVICE_GATE="1"` permitted strictly on `'device-gate'` (`__tests__/device-gate-network.test.ts`).
  - PII-free `formatDeviceLabel()` (`src/theme/platform.ts`, `app/index.tsx`): strips emails, serials/IMEIs, possessive device names, clamps to `48` chars.
  - CSPRNG `createRequestId()` (`src/auth/apiClient.ts:64-87`): uses `crypto.randomUUID()` / `crypto.getRandomValues()` (resolved `L-01`).
  - Caller `AbortSignal` composition (`src/auth/apiClient.ts`): rejects pre-aborted signals immediately with `REQUEST_ABORTED` (`retryable: false`), separates caller aborts from `REQUEST_TIMEOUT` (`retryable: true`), and removes listeners in `finally`.
  - Redacted structured diagnostic logger (`src/diagnostics/clientLogger.ts`): strips `Authorization`, tokens, passwords, `Bearer`/`Basic`, `eyJ...` JWTs, URL `user:pass@`, HTTP(S)/custom-scheme/relative URL query strings, inline `code`/`jwt`/`x-api-key`/camelCase tokens, and `Error.stack`; clones details into `Object.create(null)` skipping `__proto__`/`constructor`/`prototype`; bounds depth (`3`), array length (`10`), object keys (`20`), string length (`200`), and ring buffer (`200`).
  - Opaque solid `PrivacyMask` (`src/components/PrivacyMask.tsx`) triggered on `AppState` `inactive`/`background` (zero `expo-blur`, mounted outside `ScreenErrorBoundary` in `app/_layout.tsx`).
  - `SessionScopedCache` (`src/cache/sessionScopedCache.ts`): `Map`-backed, rejects prototype-pollution keys and control chars, normalizes segments/filters via `.normalize('NFC').trim()`, validates `maxEntries` & `ttlMs` (rejects `NaN`/non-positive constructor options; `ttlMs <= 0` deletes/skips store), and purges synchronously on logout/401/idle/`CONTEXT_REVOKED`/context switch.
- **`NOT VERIFIED`:** Live FastAPI/Django token/permission roundtrips against unmerged PRs (`CAT-D-01`), live `T12` C# Desktop ERP password verifier relay (`CAT-D-02`, `MockOrganizationResolver` still active), and `15-min` idle / `D6` revocation on physical Android/iOS hardware.

---

## D. Mobile UI/UX
- **Token & Hygiene Compliance:** `@isolutions/design-tokens` enforced across `app/`, `src/components/`, and `src/theme/` via `__tests__/safety.test.ts` and `__tests__/login-hygiene.test.ts` (zero raw hex/rgb/rgba/numeric literals, zero `expo-blur`/`expo-linear-gradient`/`RN.Animated`, `'iSolutions.aiii'` wordmark enforced).
- **Implemented Components & Parity Foundation:**
  - `PlatformAdapter` (`src/theme/platform.ts`): 48dp Android / 44pt iOS targets, `drawDistance 250`, `maxElevation 3`, `edgeSwipeBack` wired to Stack `gestureEnabled` in `app/_layout.tsx`, `safeAreaBottomClearance` (`16` iOS / `0` Android), `registerHardwareBackHandler`.
  - `ScreenErrorBoundary` (`src/components/ScreenErrorBoundary.tsx`): masked `"Reload section"` fallback card + redacted `ui.render_error` logging.
  - `OfflineBanner` (`src/components/OfflineBanner.tsx`): token-compliant (`elevation[1]`, `surfaceRaised`, `border`), `accessibilityRole="status"`, `accessibilityLiveRegion="polite"`, `48dp`/`44pt` Retry button.
  - `SkeletonGate` (`src/components/SkeletonGate.tsx`): `200ms` delay (`tokens.layout.skeletonDelayMs`), `reduceMotion`-aware Reanimated pulse.
- **Explicit UI/UX Gaps:**
  - Native iOS `Xcode.app` / `simctl` / `eas` builds and iOS Simulator / physical iPhone runs **`NOT RUN`**.
  - Native Liquid Glass (`UIVisualEffectView`/`expo-glass-effect`) unpinned and unimplemented (refined token-compliant surface/elevation depth used instead; `PrivacyMask` remains opaque solid).
  - `safeAreaBottomClearance` is wired in `org-setup.tsx`, `context.tsx`, `no-access.tsx`, `(tabs)/reports.tsx`, and `reports/[id].tsx`, but **missing** in `app/(tabs)/index.tsx`, `app/(tabs)/more.tsx`, and `app/(tabs)/ai.tsx`.
  - Real-device `320dp` @ `200%` font scale, Android `TalkBack`, and iOS `VoiceOver` tests **`NOT RUN`**.

---

## E. Business Workflows
- **Org Setup (`app/org-setup.tsx`, `src/auth/orgSetup/*`):** Uses `MockOrganizationResolver` until `T12` real directory/verifier (`CAT-D-02`).
- **Context Cascade (`app/context.tsx`, `app/no-access.tsx`, `src/context/*`):** Dynamic Company -> Branch -> Outlet -> FY selection, auto-select single option, `X-Permission-Epoch` tracking, `No-Access` handling, plus M2 `OrgContextProvider` cache-purge & diagnostic hooks.
- **Home (`app/(tabs)/index.tsx`):** Fetches `/api/v1/me` and active context summary; deterministic BI charts (`T18`) not yet implemented (M3).
- **AI Studio (`app/(tabs)/ai.tsx`):** Still the T03 disabled placeholder (`testID="ai-empty-state"` preserved for `login.test.tsx`).
- **Read-Only + Staged Draft Boundary (`DECISIONS #04`, `OD-05`):** Preserved strictly; zero ERP write endpoints or approval flows exist.

---

## F. Reporting & Barcode
- **Inherited MR1 (`336e0f5`):** Dynamic metadata-driven catalogue, search, filter rows, virtualized grid, group tree/drill, open tabs, favourites, and last-10 recents (`app/(tabs)/reports.tsx`, `app/reports/[id].tsx`, `src/components/Report*.tsx`, `src/reports/*`).
- **M1 Hardening (`3020b3c`):** `src/reports/reportsApi.ts` forwards `signal?: AbortSignal` across all 12 API methods, forces `'live'` default in release builds without silent mock fallback (`PW-M04`), and exposes `getReportsTransportDiagnostic()`.
- **Incomplete / Open Reporting Items:**
  - `T18` 5 approved BI charts (`MOB-BI-01`) — `NOT IMPLEMENTED` (M3).
  - `T15` async Exports list (`GET /exports`, `/download`), visible-column export request, and A4 print UI (`MOB-EXP-01`) — `NOT IMPLEMENTED` (M3).
  - `BUG-T09-2` (`409 STALE_SNAPSHOT` disabling export actions) and `reports/[id].tsx` search cancellation wiring — `NOT IMPLEMENTED` (M3).
  - Barcode/QR scanning (`MD-06`) — `EXCLUDED` (`CAT-D-06`) unless explicitly promoted by owner.

---

## G. Offline Cache & Synchronization
- **Implemented (`6d2f38b` + `38ff5252`):**
  - `src/network/resilientFetch.ts`: 300ms debounce, `dedupeInFlight` single-flight GET deduplication with ref-counted `AbortSignal`, 3-retry exponential backoff + CSPRNG jitter strictly on idempotent GETs, 4s slow-connection callback + `reportAbort()` reset on post-4s abort, pluggable `NetworkStatusProvider`.
  - `src/cache/sessionScopedCache.ts`: In-memory `Map`-backed bounded LRU+TTL cache keyed by `(tenantId, userId, companyId, branchId, outletId, fyId, permissionEpoch, key)`, server-UTC `"as of"` watermark, headless synchronous purge on logout/401/15-min idle/`CONTEXT_REVOKED`/context switch.
  - `app/(tabs)/_layout.tsx` (`H-01` fix): `OfflineBanner` `Retry` executes non-destructive `contextApi.getContext()` probe (`retryProbeInFlightRef`), keeping `<Tabs>` mounted and `sessionScopedCache` intact on `NETWORK_ERROR`.
- **Explicit Gaps:**
  - `reportsApi.ts` and report screens are not yet wired to `resilientFetch.ts` / `sessionScopedCache.ts` (scheduled with M3).
  - `@react-native-community/netinfo` (OS radio connectivity) and `expo-sqlite` (persistent offline cache across app restarts) await `VERSION-PINS.md` approval (`CAT-D-04`).
  - Synchronization (`T13a`–`T13c`) is strictly server/Desktop-connector mediated (`OD-05`); Mobile never writes directly to Desktop ERP or SQLite sync queues.

---

## H. Shared AI Platform Integration
- **Implementation Status:** **`NOT IMPLEMENTED` (Scheduled for M4).**
  - `apps/mobile/app/(tabs)/ai.tsx` remains the unmodified T03 disabled placeholder (`"AI experiences not enabled in T03"`, preserving `testID="ai-empty-state"`).
  - Zero AI client code, mocked AI UI, `ASK`/`EXPLAIN`/`CAPTURE` components, `REMEMBER`/`WATCH`/`AUTOMATE` helpers, or credit-wallet UI exist on `agent/antigravity-implementation` yet.
- **Specification-Level Alignment Only (Documented in `docs/handoff/`):**
  - Reconciled `OD-20` (AI in V1 across all 4 apps), `OD-04`/`OD-12`–`OD-15` (15 one-time global free credits, `1` completed usable task = `1` credit, 5-check order), `OD-16` (`T20` contract-only until provider authorization), `PR #77` `{ credits, reserved, available }` wallet schema, and `SHARED-PLATFORM` §7 `{ action, input_ref }` + `Idempotency-Key` header.
  - Live AI provider/STT/DPA (`CAT-D-03`), `CAPTURE` 1st document fields/20–30 masked samples (`CAT-D-03`), `AUTOMATE` outbound sending (`OD-19`), and IAP/pricing (`CAT-D-05`) remain unresolved Category D items.
