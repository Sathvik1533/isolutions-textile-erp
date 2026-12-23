# Mobile Gaps and Recommendations (Finding Register)

> Discovery pack file (audit prompt §19, §21). Evidence: `main` @ `1b43199`. "Verified" = seen in code or in an executed local run; "Investigate" = needs more evidence. Recommendations are **Proposed**; none are implemented.

## 1. Findings

| ID | Severity | Finding | Evidence | iOS impact | Android impact | Ecosystem impact | Recommended next step | Verified? |
|---|---|---|---|---|---|---|---|---|
| MF-01 | High | Organization setup uses a **mock** resolver only; the type allows `source: 'mock'` only | [orgSetupService.ts:21](../../apps/mobile/src/auth/orgSetup/orgSetupService.ts); [types.ts:18](../../apps/mobile/src/auth/orgSetup/types.ts) | Cannot onboard real tenants | Same | Blocks real multi-tenant use on every client | Backend resolver endpoint (API-15), rate-limited, no enumeration | Verified |
| MF-02 | High | Reports tab is a static placeholder; no report APIs on `main` | `apps/mobile/app/(tabs)/reports.tsx:113-123` | Core product absent | Same | Report engine is the V1 product (#63) | Merge the T08–T11 report APIs, then build the manifest-driven client | Verified (open PRs not inspected) |
| MF-03 | High | No printable output path on mobile (no PDF view, download, share or print dependency) | apps/mobile/package.json | Owner-approved requirement unmet | Same | Reporting architecture undecided | Reporting POC (Sales Invoice), then MD-04/MD-05 | Verified |
| MF-04 | High | No local data layer and no remote-state cache (expo-sqlite, TanStack Query planned, not installed) | MOBILE-ENGINEERING.md:3 vs package.json | No offline read; re-fetches | Same | Offline policy undecided (#09) | Decide MD-03/OFF-10; add the planned libraries in a reviewed task | Verified |
| MF-05 | High | No connectivity awareness or offline indicators | No NetInfo; generic network error | Poor field UX | Same; low-end phones on weak networks | PRD:42 requires offline states | OFF-06 | Verified |
| MF-06 | Medium | Production EAS profile has no API base URL; there is no staging profile and no iOS profile | [eas.json:29-37](../../apps/mobile/eas.json) | No iOS build path | The production build fails closed until configured | Release pipeline incomplete | Add staging and iOS profiles in a release task | Verified |
| MF-07 | Medium | No device identity: the app sends no device label, id, platform or version | [app/index.tsx:370](../../apps/mobile/app/index.tsx); [apiClient.ts:265-274](../../apps/mobile/src/auth/apiClient.ts) | No device list or per-device revoke | Same | Push, audit and device-loss handling need it | SEC-06 / API-08 (MD-12) | Verified |
| MF-08 | Medium | No crash reporting or client diagnostics | package.json | Blind to crashes | Same | Release health unknown | Choose a tool (Sentry candidate, #14) after privacy review | Verified |
| MF-09 | Medium | No E2E test suite (Maestro candidate) | No flows in the repo | No release-build journey proof | Same | Quality gates | TST-02 | Verified |
| MF-10 | Medium | `sync-status` endpoint is a stub (`{"status":"ok"}`) | [views.py:88-94](../../services/core/core/identity/views.py) | No freshness shown | Same | Users cannot judge data age | API-07 / SYNC-06 (T16) | Verified |
| MF-11 | Medium | AI Studio tab is visible but disabled, while AI scope is disputed | `apps/mobile/app/(tabs)/ai.tsx:113-114`; `apps/mobile/app/(tabs)/_layout.tsx:170-177` | A dead tab in a shipped build | Same | Scope clarity | MD-01; hide the tab until approved | Verified |
| MF-12 | Medium | Portrait-only shell, but iOS `supportsTablet: true` | [app.json:7,11](../../apps/mobile/app.json) | iPad gets a stretched phone UI | Tablets same | Wide reports need landscape | MD-09 | Verified |
| MF-13 | Low | Local run used Node 25.8.1; the README requires Node 24 (Expo SDK 58 does not support 25) | apps/mobile/README.md:7 | — | — | Reproducibility | Use Node 24 locally (CI pin not checked) | Verified (local) |
| MF-14 | Low | Lint warning: unused eslint-disable directive | `__tests__/device-gate-network.test.ts:106` | — | — | Hygiene | Remove the directive in the next mobile PR | Verified |
| MF-15 | Low | Mobile README is stale ("T03 … zero network calls") | apps/mobile/README.md:3, 45-48 | — | — | Onboarding confusion | Update the README in a docs PR | Verified |
| MF-16 | Medium | No biometric app lock; no root/jailbreak signal; no screen-capture protection | package.json | Device-loss risk | Same | Enterprise readiness | MD-08, MD-18 | Verified |
| MF-17 | Medium | No iOS device evidence of any kind | M2-CLOSEOUT "NOT RUN" | Unknown behaviour | — | Android-first by #71 | iOS gate after Android | Verified |
| MF-18 | Informational | Desktop ERP source and module list not available | — | — | — | Desktop mapping provisional | Ask the Desktop ERP developer (MD-17, MD-20) | Verified |
| MF-19 | Informational | Web ERP not scaffolded | [apps/web/README.md](../../apps/web/README.md) | — | — | Web Reporting technology open | MD-11 | Verified |
| MF-20 | Informational (positive) | HTTPS enforced outside dev; cleartext only in the gate build to loopback, pinned off in production | apiClient.ts:110-118; app.config.js | Good | Good | Good | Keep | Verified |
| MF-21 | Informational (positive) | Robust session layer: single-flight refresh, rotation recovery, logout-all, context revoke re-check | sessionManager.ts; contextManager.ts; 207 tests | Good | Good | Reusable pattern for web | Keep | Verified (local tests) |
| MF-22 | Low | Doc vs code drift: MOBILE-ENGINEERING says the access token is held in memory; code persists it in SecureStore with the refresh token | MOBILE-ENGINEERING.md:5; tokenStorage.ts:173-180 | Low | Low | Documentation accuracy | Decide which is intended; align the doc or the code | Verified |
| MF-23 | High | Prompt-stated backend (.NET) differs from the implemented backend (Django + FastAPI) | DECISIONS #03, #32, #37 | — | — | Six core documents must state one truth | MD-10 | Verified |

## 2. Group A — Reuse (keep)

| Item | Business value | Feasibility | iOS/Android | Dependencies | Complexity | Risks | Priority |
|---|---|---|---|---|---|---|---|
| Session/auth layer (apiClient, sessionManager, tokenStorage) | Secure sign-in on every device | Done | Both | Auth service | — | Low | Keep |
| Context selection and revoke handling | Correct company/branch/outlet/FY scoping | Done | Both | Core context API | — | Low | Keep |
| Platform adapter (`platform.ts`) | One place for OS differences | Done | Both | — | — | Low | Keep |
| Design tokens package | Shared look across mobile and web | Done | Both | — | — | Low | Keep |
| problem+json error model + support codes | Supportable errors | Done | Both | Backend | — | Low | Keep |
| Test suite (207 tests) | Regression safety | Done | Both | — | — | Low | Keep |

## 3. Group B — Improve

| Item | Value | Feasibility | Dependencies | Complexity | Risks | Priority |
|---|---|---|---|---|---|---|
| Org setup: mock → real resolver | Real onboarding | High | API-15 | Low–Medium | Enumeration | P1 |
| Home: profile → KPI dashboard + freshness | Daily use | High | Summaries, API-07 | Medium | Stale data | P2 |
| More: add devices list, sync status, language, notifications | Control and trust | High | API-08 | Medium | — | P2 |
| Build profiles: staging + iOS | Release path | High | EAS, Apple account | Low | Signing | P2 |
| Hide AI Studio until approved | Honest UI | High | MD-01 | Low | — | P1 |
| Send device label/id at login | Device management | High | API-08 | Low | Privacy of the device name | P2 |

## 4. Group C — Build later (after approval)

| Item | Value | Feasibility | Dependencies | Complexity | Risks | Priority |
|---|---|---|---|---|---|---|
| Manifest-driven report client | Core product | High | T08–T11 APIs | High | Performance on low-end phones | **P1** |
| Outputs: PDF view/download/share/print | Owner-approved | Medium (POC) | MD-04/05 | Medium | Large PDFs | **P1** |
| Offline read cache | Field use | Medium | MD-03, encryption POC | Medium | Data on lost phones | P2 |
| Push notifications | Timely action | Medium | Provider, device registry, MD-07 | Medium | Payload leaks | P3 |
| Barcode scanning | Speed | Medium (POC) | Label format, MD-06 | Medium | Label quality | P3 |
| Approvals | Control on the go | Low–Medium | ERP write contract, MD-02 | High | Integrity | P4 |
| Bluetooth printing | Field print | Low (POC) | Printer models | High | Fragmentation | P4 |
| AI-01/02/03 | Premium | Medium | MD-01, M6 tasks | High | Cost, privacy | Per MD-01 |
