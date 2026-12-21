# Shared Engineering Control Ledger — Mobile App V1 (`agent/antigravity-implementation`)

- **Workflow Status (Claude-Owned Final Verdict):** `REVIEW PENDING` *(Neither M0, M1, nor M2 is marked `REVIEWED` or `VERIFIED` until Claude completes independent review.)*

---

## 1. Repository Identity and Verified Baseline

- **Repository:** `/Users/k.sathvik/Downloads/isolutions-textile-erp` (`https://github.com/Sathvik1533/isolutions-textile-erp.git`)
- **Verified Base Commit:** `336e0f5078377170faebe605fec563dfa1762be8` (`feat/MR1-t09-t11-grid-tree-tabs`, `0` behind `origin/main` `3c0c64f`, includes MR1 PRs `#70` & `#73` with `364/364` baseline Jest tests)
- **4-App Ecosystem Boundary (`OD-01`, `OD-11`, `OD-18`):**
  - Exclusive implementation scope for this branch: **Mobile App (Android & iOS)** under `apps/mobile/` and coordination/handoff docs under `docs/handoff/`.
  - Shared contracts and flows remain 4-app compatible (Desktop ERP, Web ERP, Mobile App, Standalone Website).
  - Zero modifications permitted to `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md`, `docs/DECISIONS.md`, `apps/web/`, `connector/`, `services/`, or `packages/contracts/`.
- **Preserved Sibling Workspaces (Untouched):**
  - `/Users/k.sathvik/Downloads/iSolutions-V1-Claude-Developer-Pack` (`docs/mobile-discovery-and-handoff`, `89ce7af`, uncommitted `AGENTS.md`/`CLAUDE.md`/`HANDOFF.md` + `docs/reconciliation/`)
  - `/Users/k.sathvik/Downloads/iSolutions-mobile-discovery-v2` (detached `1331271`, `docs/mobile-discovery-v2/`)
  - All linked worktrees (`iSolutions-docs-worktree`, `iSolutions-tests-worktree`, `/Users/k.sathvik/cx1-*` through `cx6-*`)
- **Handoff & Reconciliation Index (`docs/handoff/`):**
  - [SPECIFICATION_EVOLUTION_MASTER_REPORT.md](./SPECIFICATION_EVOLUTION_MASTER_REPORT.md) (R1)
  - [POST_V3_6_OWNER_DECISIONS_AND_CHANGE_REGISTER.md](./POST_V3_6_OWNER_DECISIONS_AND_CHANGE_REGISTER.md) (R1)
  - [AUTHORITATIVE_REQUIREMENTS_BASELINE.md](./AUTHORITATIVE_REQUIREMENTS_BASELINE.md) (R1)
  - [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md) (R1)
  - [REQUIREMENTS_IMPLEMENTATION_TRACEABILITY.md](./REQUIREMENTS_IMPLEMENTATION_TRACEABILITY.md) (R4)
  - [ANTIGRAVITY_IMPLEMENTATION_HANDOFF.md](./ANTIGRAVITY_IMPLEMENTATION_HANDOFF.md) (R4)
  - [CLAUDE_INDEPENDENT_REVIEW.md](./CLAUDE_INDEPENDENT_REVIEW.md) (R4)
  - [CLAUDE_REVIEW_FINDINGS.md](./CLAUDE_REVIEW_FINDINGS.md) (R4)

---

## 2. Current Branch and Latest Synchronized Commit

- **Active Implementation Branch:** `agent/antigravity-implementation`
- **Latest Synchronized Commit on `origin/agent/antigravity-implementation`:** `0a5527b4525b8ddf52a5062fe1e89c5c239d4bbd` (`docs(handoff): add SHARED_ENGINEERING_CONTROL.md coordination ledger`, `PUSHED / ORIGIN SYNCHRONIZED`)
- **Current Working Milestone Commit:** M2 implementation + this updated control ledger (`feat(mobile): M2 network resilience, session-scoped cache purge & OfflineBanner`), queued for immediate commit and `git push origin agent/antigravity-implementation` after `check_repo.py` and `git diff --check`.

---

## 3. Agent Responsibilities and Operating Rules

Both agents must contribute to and keep the same `SHARED_ENGINEERING_CONTROL.md` updated, without editing simultaneously or overwriting each other's updates.

| Responsibility | Antigravity | Claude |
|---|---|---|
| Create initial file | Owner | Reviewer |
| Implementation status | Update | Read |
| Commit and push register | Update | Verify |
| Review findings | Read | Update |
| Correction status | Update | Verify |
| Test evidence | Record | Independently assess |
| Final verification status | Read | Update |
| Owner decisions | Record approved decisions | Flag pending decisions |

### Operational Guardrails & Workflow State Machine
1. **Single-Writer Rule:** Antigravity updates only Antigravity-owned sections (`Active Milestones and Implementation Status`, `Implementation Commit Register`, `Correction Tracking`, `Verification Evidence and Test Results`, approved owner decisions, and Antigravity next actions). Claude updates only Claude-owned sections (`Review Queue` verdicts, `Review Findings and Severity`, `Final Verification Status`, verification column in `Implementation Commit Register` / `Correction Tracking`, and flagged pending decisions).
2. **Operational Confirmation Rule (§9):** **The shared workflow is not declared operational until Claude also confirms it can read the same file and inspect the same Git history.**
3. **Workflow State Machine (Canonical Labels):**
   - Standard progression: `PLANNED` → `IMPLEMENTING` → `IMPLEMENTED` → `REVIEW PENDING` → `REVIEWED` → `VERIFIED`
   - Review failure path: `REVIEW PENDING` → `CORRECTION REQUIRED` → `IMPLEMENTED` → `REVIEW PENDING`
4. **Evidence-First Rule:** Never mark any milestone `REVIEWED`, `VERIFIED`, or production-ready without directly observed verification output and explicit `NOT RUN` / **Production-Readiness Gaps** disclosure.
5. **Git Safety:** Never force-push, amend shared commits, push to `main`, merge, or deploy from this ledger workflow.

---

## 4. Active Milestones and Implementation Status

*(Every milestone reports workflow state, scope, ALL 5 Verification Levels [`Implemented` | `Build verified` | `Unit-test verified` | `Integration-test verified` | `Database verified`], AND explicit Production-Readiness Gaps.)*

| Milestone / Slice | Scope & Deliverables | Workflow State | Implementation Verification Status (5 Levels) | Production-Readiness Gaps | Claude Review Status |
|---|---|---|---|---|---|
| **M0** | Branch cut from `336e0f5` (`agent/antigravity-implementation`), R1 reconciliation pack & R4 baseline docs in `docs/handoff/` (`558235d`), and initial control ledger (`0a5527b`). | `IMPLEMENTED` / `REVIEW PENDING` | **Implemented:** Yes (branch & `docs/handoff/*.md`)<br>**Build verified:** N/A (docs-only)<br>**Unit-test verified:** Baseline Jest verified (`17/17` suites, `364/364` tests)<br>**Integration-test verified:** No (`NOT RUN`)<br>**Database verified:** No (`NOT RUN`) | Docs-only baseline; live M3/M4 backend PRs (`CAT-D-01`) and real ERP DB (`CAT-D-02`) unmerged/blocked; native iOS/Android builds not executed. | `REVIEW PENDING` |
| **M1** | Auth/transport hardening & Android/iOS parity foundation (`3020b3c`): `deviceLabel` on login, caller `AbortSignal` composition (`src/auth/apiClient.ts`), redacted `clientLogger`, `reportsApi` transport safety guard, iOS `eas.json` profiles (`DEVICE_GATE=1` strictly on `'device-gate'`), `safeAreaBottomClearance` + `edgeSwipeBack` + Android hardware-back hooks (`src/theme/platform.ts`, `app/_layout.tsx`), solid `PrivacyMask` (no `expo-blur`), and `ScreenErrorBoundary`. | `IMPLEMENTED` / `REVIEW PENDING` | **Implemented:** Yes (`apps/mobile/` 15 files)<br>**Build verified:** Partial (`tsc --noEmit` & ESLint/Prettier pass; native Android/iOS EAS builds `NOT RUN`)<br>**Unit-test verified:** Yes (`21/21` Jest suites, `406/406` tests pass)<br>**Integration-test verified:** No (`NOT RUN` — mocked HTTP/synthetic fixtures only)<br>**Database verified:** No (`NOT RUN` — `MockOrganizationResolver` & synthetic fixtures) | Native iOS & Android EAS/release builds `NOT RUN`; physical/simulator Android (D5/D6/D9/D12/TalkBack) & iOS (VoiceOver) runs `NOT RUN`; `MockOrganizationResolver` active until `T12` (`CAT-D-02`); live M3 report endpoints (`#66`–`#71`/`#76`) unmerged (`CAT-D-01`). | `REVIEW PENDING` |
| **M2** | Network resilience, session-scoped cache purge & tab banner: `src/network/resilientFetch.ts` (300ms `createDebouncedTask`/`debounce`, `dedupeInFlight` single-flight GETs with ref-counted `AbortSignal`, `executeWithBackoff` max 3 retries + jitter strictly for idempotent GETs, 4s `onSlowConnection` timer cleared in `finally`, pluggable `NetworkStatusProvider`), `src/cache/sessionScopedCache.ts` (`Map`-backed bounded LRU+TTL keyed by `(tenantId, userId, companyId, branchId, outletId, fyId, permissionEpoch, key)`, prototype-pollution key guards, server-UTC `"as of"` watermark, direct subscriptions to `sessionManager` & `contextManager` for synchronous headless purge on logout/401/15-min idle expiry/`CONTEXT_REVOKED`/context switch), `src/components/OfflineBanner.tsx` (token-only `elevation[1]`/`surfaceRaised`/`border`, `"as of"` & 4s slow-connection copy, `48dp`/`44pt` retry button, `accessibilityRole="status"`), `app/(tabs)/_layout.tsx` mount, and `src/context/OrgContextProvider.tsx` purge + redacted diagnostic hooks. | `IMPLEMENTED` / `REVIEW PENDING` | **Implemented:** Yes (`apps/mobile/` 5 source files + 3 test suites)<br>**Build verified:** Partial (`tsc --noEmit` & ESLint/Prettier pass; native Android/iOS EAS builds `NOT RUN`)<br>**Unit-test verified:** Yes (`24/24` Jest suites, `472/472` tests pass; 66 new M2 assertions)<br>**Integration-test verified:** No (`NOT RUN` — mocked transport/timers/React Native Testing Library only)<br>**Database verified:** No (`NOT RUN` — in-memory `Map` cache only; `expo-sqlite` awaits `VERSION-PINS.md` approval) | `@react-native-community/netinfo` & `expo-sqlite` await `VERSION-PINS.md` approval (`CAT-D-04`, so offline/slow state uses transport-derived `NetworkStatusProvider` until `netinfo` is pinned); offline/poor-network testing on real Android/iOS devices (`320dp`/TalkBack/VoiceOver) `NOT RUN`; native EAS/Xcode/Gradle builds `NOT RUN`; `reportsApi.ts` / screen callers not yet wired through `resilientFetch` (scheduled alongside M3 search cancellation). | `REVIEW PENDING` |
| **M3** | `T18` 5 approved `react-native-svg` BI charts, `T15` visible-column exports + polling list (`5s->30s` background-pausing) + A4 print adapter, `BUG-T09-2` stale snapshot guard (`409 STALE_SNAPSHOT`), search abort wiring. | `PLANNED` | **Implemented:** No<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | `T18` formulas (`CAT-D-04`), R2 bucket approval (`CAT-D-04`), `expo-print`/`expo-sharing` pins (`CAT-D-04`), live M3 backend merge (`CAT-D-01`). | `REVIEW PENDING` |
| **M4** | Mobile AI V1 (`ASK`, `EXPLAIN`, `CAPTURE` + `REMEMBER`, `WATCH`, contract-typed `AUTOMATE`), deterministic-first router, Global 15-credit UI & 5-check guard (`{credits, reserved, available}`, `Idempotency-Key`, `402`/`403` fallback, preserving `testID="ai-empty-state"`). | `PLANNED` | **Implemented:** No<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | Provisional `CAPTURE`/`WATCH` specs (`CAT-D-03`), live `T20` provider/DPA (`OD-16`/`CAT-D-03`), `AUTOMATE` sending (`OD-19`), PR `#77` merge (`CAT-D-01`), IAP (`CAT-D-05`). | `REVIEW PENDING` |
| **M5** | Device session management (`GET/DELETE /api/v1/auth/sessions`), `F09` manual share & read-only comm status adapter, WCAG 2.2 AA & 200%@320dp checks, final Android/iOS parity verification. | `PLANNED` | **Implemented:** No<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | Comm provider choice (`OD-19`/`CAT-D-05`), field-border contrast (`CAT-D-05`), Apple/Google store accounts (`CAT-D-05`), physical device a11y evidence. | `REVIEW PENDING` |

### Platform Status Summary (M2 Update)
- **Android (`apps/mobile/`):** TypeScript, ESLint/Prettier, Jest unit/component suite (`24/24` suites, `472/472` tests), `OfflineBanner` `48dp` retry touch target + `tokens.elevation[1]` hairline card styling, and `PlatformAdapter` verified in static/Jest checks; **NOT RUN:** release APK/AAB build, real-device Vivo V60E poor-network / TalkBack / `320dp` verification.
- **iOS (`apps/mobile/`):** `OfflineBanner` `44pt` retry touch target, token compliance (`safety.test.ts`, `login-hygiene.test.ts`), and `eas.json` iOS profiles verified in static/Jest checks; **NOT RUN:** native iOS EAS/Xcode build, iOS Simulator run, physical iPhone VoiceOver / poor-network verification (`CAT-D-05` Apple Developer account).

---

## 5. Implementation Commit Register (Antigravity Updates / Claude Verifies)

| Order | Commit SHA | Branch | Commit Message / Scope | Remote Push Status (`origin`) | Claude Verification |
|---|---|---|---|---|---|
| **Base** | `336e0f5078377170faebe605fec563dfa1762be8` | `feat/MR1-t09-t11-grid-tree-tabs` | Upstream base commit (`test(MR1): give full-screen T09-T11 UI tests a 30 s timeout for shared CI runners`) | `PUSHED / ORIGIN SYNCHRONIZED` | Base SHA verified |
| **M0** | `558235dd687ae17d9bbc62766877845ac8ea3150` | `agent/antigravity-implementation` | `docs(handoff): add R1 specification reconciliation and R4 handoff baseline` (`8` files in `docs/handoff/`) | `PUSHED / ORIGIN SYNCHRONIZED` | `REVIEW PENDING` |
| **M1** | `3020b3ce299dabd9059961e2ac051654b99fdd7f` | `agent/antigravity-implementation` | `feat(mobile): M1 platform parity, PrivacyMask, ScreenErrorBoundary, AbortSignal & redacted diagnostics` (`15` files in `apps/mobile/`) | `PUSHED / ORIGIN SYNCHRONIZED` | `REVIEW PENDING` |
| **Control Init** | `0a5527b4525b8ddf52a5062fe1e89c5c239d4bbd` | `agent/antigravity-implementation` | `docs(handoff): add SHARED_ENGINEERING_CONTROL.md coordination ledger` (`docs/handoff/SHARED_ENGINEERING_CONTROL.md`) | `PUSHED / ORIGIN SYNCHRONIZED` | `REVIEW PENDING` |
| **M2** | *Pending immediate commit right after `check_repo.py`* | `agent/antigravity-implementation` | `feat(mobile): M2 network resilience, session-scoped cache purge & OfflineBanner` (`8` files in `apps/mobile/` + updated `docs/handoff/SHARED_ENGINEERING_CONTROL.md`) | Queued for immediate `git push origin agent/antigravity-implementation` | `REVIEW PENDING` |

---

## 6. Review Queue (Claude-Owned Verdicts)

| Queue Item | Commit SHA | Scope | Submitted By | Review Status | Reviewer Notes |
|---|---|---|---|---|---|
| **M0 Baseline Pack** | `558235dd687ae17d9bbc62766877845ac8ea3150` | `docs/handoff/*.md` (R1 + R4 baseline docs) | Antigravity | `REVIEW PENDING` | Verify branch origin `336e0f5`, zero non-handoff edits, `check_repo.py` 5/5. |
| **M1 Hardening & Parity** | `3020b3ce299dabd9059961e2ac051654b99fdd7f` | `apps/mobile/` (15 files: auth/transport/logger/parity/boundaries/tests) | Antigravity | `REVIEW PENDING` | Verify negative security tests (`AbortSignal`, redaction, `DEVICE_GATE`, `PrivacyMask`, `reportsApi` transport guard) and Production-Readiness Gaps. |
| **Control Ledger Init** | `0a5527b4525b8ddf52a5062fe1e89c5c239d4bbd` | `docs/handoff/SHARED_ENGINEERING_CONTROL.md` | Antigravity | `REVIEW PENDING` | Confirm Claude read access to file + Git history per §9 operational rule. |
| **M2 Resilience & Cache Purge** | *M2 commit SHA (pushed right after write)* | `apps/mobile/` (`resilientFetch.ts`, `sessionScopedCache.ts`, `OfflineBanner.tsx`, `(tabs)/_layout.tsx`, `OrgContextProvider.tsx`, 3 test suites) + `SHARED_ENGINEERING_CONTROL.md` | Antigravity | `REVIEW PENDING` | Verify headless synchronous purge (`F04`/`N04`), prototype-pollution key guards, GET-only backoff, 4s slow-timer cleanup, and §1.3 static hygiene compliance. |

---

## 7. Review Findings and Severity (Claude-Owned Section)

- **Status:** `PENDING INDEPENDENT REVIEW`
- **Canonical Review Ledgers:** [CLAUDE_INDEPENDENT_REVIEW.md](./CLAUDE_INDEPENDENT_REVIEW.md) and [CLAUDE_REVIEW_FINDINGS.md](./CLAUDE_REVIEW_FINDINGS.md)
- *Reserved exclusively for Claude. No findings have been logged yet; nothing is marked `REVIEWED` or `VERIFIED`.*

---

## 8. Correction Tracking (Antigravity Updates / Claude Verifies)

| Finding ID | Slice | Fix Commit SHA | Antigravity Correction Summary | Workflow State | Claude Verification Status |
|---|---|---|---|---|---|
| *(None yet)* | — | — | *No Claude review findings raised yet (`PENDING INDEPENDENT REVIEW`).* | `N/A` | `REVIEW PENDING` |

---

## 9. Verification Evidence and Test Results

### 9.1 M0 Baseline Evidence (`558235dd687ae17d9bbc62766877845ac8ea3150`)
- **Toolchains:** `bun 1.3.11`, `node v25.8.1`, `python3 3.11.15`
- **`python3 scripts/check_repo.py .`:** `PASS` (5/5: `required`, `links`, `env`, `forbidden`, `pins`)
- **`git diff --check`:** Passed (exit code `0`)
- **Mobile Baseline (`cd apps/mobile`):** `bun run lint` (`0` errors, `1` pre-existing warning fixed in M1), `bun run typecheck` (`0`), `bun run test -- --ci` (`17/17` suites, `364/364` tests pass).

### 9.2 M1 Evidence (`3020b3ce299dabd9059961e2ac051654b99fdd7f`)
- **`python3 scripts/check_repo.py .`:** `PASS` (5/5)
- **Mobile Suite (`cd apps/mobile`):**
  - `bun run lint`: Passed (`0` errors, `0` warnings; Prettier clean)
  - `bun run typecheck`: Passed (`tsc --noEmit`, exit code `0`)
  - `bun run test -- --ci`: Passed (`21/21` suites, `406/406` tests, `9.532 s`)
  - `bun audit --audit-level=high`: Passed (`bun audit v1.3.11`, exit code `0`)

### 9.3 M2 Evidence (Current Milestone)
- **Toolchains:** `bun 1.3.11`, `node v25.8.1`, `python3 3.11.15`
- **Mobile Suite (`cd /Users/k.sathvik/Downloads/isolutions-textile-erp/apps/mobile`):**
  - `bun run lint`: Passed (`0` errors, `0` warnings; Prettier `All matched files use Prettier code style!`)
  - `bun run typecheck`: Passed (`tsc --noEmit`, exit code `0`)
  - `bun run test -- --ci`: Passed (`24/24` suites, `472/472` tests, `0` failed, `0` skipped, `5.773 s`)
    - `__tests__/networkResilience.test.ts`: Passed (300ms debounce cancellation & prior `AbortController` abort, single-flight `dedupeInFlight` + multi-caller `AbortSignal`, 3-retry exponential backoff + jitter for GETs only, non-retry on `REQUEST_ABORTED`/400/401/403/404/409/422/`CONFIG_ERROR`/POST/PUT/PATCH/DELETE, 4s slow-connection timer cleanup in `finally`, pluggable `NetworkStatusProvider`)
    - `__tests__/cachePurge.test.ts`: Passed (strict composite key isolation across `(tenantId, userId, companyId, branchId, outletId, fyId, permissionEpoch, key)`, `__proto__`/`constructor`/`prototype` key rejection, bounded LRU eviction, TTL expiration + server-UTC `"as of"` watermark, headless synchronous purge without React on `sessionManager.logout()`, 401/15-min `AUTH_SESSION_EXPIRED`, `CONTEXT_REVOKED`, and `OrgContextProvider` context switches/resets + redacted `clientLogger` assertions)
    - `__tests__/offlineBanner.test.tsx`: Passed (hidden when healthy, offline + `"as of <time>"` watermark copy, offline no-saved-data copy, 4s slow-connection copy, `accessibilityRole="status"`, `accessibilityLiveRegion="polite"`, `48dp`/`44pt` retry button, reactive mounting inside `TabsLayout`)
  - `bun audit --audit-level=high`: Passed (`bun audit v1.3.11`, exit code `0`)
- **SPEC §1.3 Liquid Glass UI/Performance & Security Hardening Verification:**
  - **Refined Liquid Glass Compliance:** `OfflineBanner` uses `@isolutions/design-tokens` (`tokens.elevation[1]`, `palette.surfaceRaised`, `palette.border`, `tokens.radius.md`, `tokens.spacing.*`) with zero raw hex/rgb/rgba/numeric style literals and zero banned blur/animation libraries — verified by `__tests__/safety.test.ts` and `__tests__/login-hygiene.test.ts` (both passing).
  - **Performance & Cancellation Compliance:** 300ms debounce, single-flight GET dedup, `AbortController` propagation, and `finally`-cleaned 4s slow-connection timer implemented in `src/network/resilientFetch.ts`.
  - **Security Hardening Compliance:** `SessionScopedCache` is `Map`-backed, rejects `__proto__`/`constructor`/`prototype` and control characters, normalizes identifiers with `.normalize('NFC')`, purges synchronously on logout/401/idle/`CONTEXT_REVOKED`, and emits redacted `clientLogger` diagnostics without PII/tokens/query params.
- **Repo Hygiene & Diff Checks (executed post-edit before commit):**
  - `python3 scripts/check_repo.py .` & `git diff --check` (recorded in final step output).

### 9.4 Explicitly `NOT RUN` Verification Scope (Honest Disclosure)
- **Native Builds:** Android EAS/Gradle APK/AAB build and iOS EAS/Xcode build are **`NOT RUN`**.
- **Device & Simulator Runs:** Physical Android device testing (Vivo V60E D5/D6/D9/D12/TalkBack, poor-network throttling, `320dp`) and iOS Simulator / physical iPhone runs (VoiceOver, `edgeSwipeBack`, `PrivacyMask`) are **`NOT RUN`**.
- **Live Integration & Database Runs:** Live HTTP integration tests against unmerged M3/M4 backend PRs (`CAT-D-01`), live Docker Compose / Valkey / PostgreSQL 17.11 tests, real Desktop ERP database verification (`CAT-D-02`), and `expo-sqlite` / `@react-native-community/netinfo` native adapters (`CAT-D-04`) are **`NOT RUN`**.

---

## 10. Open Owner Decisions

### 10.1 Approved Owner Decisions Recorded (Antigravity)
- **`OD-01` / `OD-11` / `OD-18` (`OWNER APPROVED`):** One shared central ecosystem platform; 4 independent apps; transitional co-location with strict Mobile boundary (`apps/mobile/` + `docs/handoff/` only).
- **`OD-03` (`SUPERSEDED`) & `OD-20` (`OWNER-DIRECTED`):** Mobile AI V1 is IN scope (`ASK`, `EXPLAIN`, `CAPTURE` + free deterministic helpers `REMEMBER`, `WATCH`, `AUTOMATE` draft/read-only); `MD-01` deferral superseded.
- **`OD-04` / `OD-12`–`OD-16` (`OWNER APPROVED`):** 15 one-time global free AI credits per central customer account (`1` completed usable task = `1` credit; 5-check order; `T20` contract-only until provider authorization).
- **`OD-05` (`OWNER-DIRECTED`):** Single authoritative ERP writer per company; Mobile stays read-only + staged drafts + Excel export.
- **`OD-06`–`OD-08` / `OD-17` / `PC-02` (`OWNER APPROVED`):** `T15` visible-column exports, A4 print, private R2 (7-day retention, 5-min signed links, in-app Exports list, no push); `T18` 5 approved deterministic BI charts.
- **`DECISIONS #69 / #71 / #72 / #74 / #75 / #77` (`OWNER APPROVED`):** Android gates first then iOS on shared RN codebase; dedicated UI/UX workstream post-integration; Supabase Mumbai for dev only; Antigravity Mobile takeover.

### 10.2 Pending Category D Decisions (Isolated — Flagged for Owner / Claude Review)
Full register maintained in [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md):
- **`CAT-D-01`:** Open PR merge queue (`#59`, M3 `#66`–`#71`+`#76`, M4 `#60`–`#74`, `#77`, `#75`) into `main`.
- **`CAT-D-02`:** Real Desktop ERP schema, C# password verifier relay, `GlobalId` mapping, and `D12` org-setup flow confirmation (`T12`).
- **`CAT-D-03`:** Mobile AI V1 details (`CAPTURE` 1st doc type/fields/20–30 masked samples, `WATCH` threshold limits, 0-credit how-to classification, `Q-L1`–`Q-L6` settlement edge cases, `T30` AI/STT vendor DPA, `OD-19` `AUTOMATE` outbound send).
- **`CAT-D-04`:** `T18` accounting formulas, Cloudflare R2 account check/approval, and `VERSION-PINS.md` approval for `expo-print`, `expo-sharing`, `expo-sqlite`, `@react-native-community/netinfo`.
- **`CAT-D-05`:** Final commercial pricing, Apple/Google IAP rules, Apple Developer account ($99/yr), `OD-19` communication provider (SES vs Postmark; WhatsApp O08 payer), field-border contrast (`1.2:1` vs `3:1`), password-reset route (`FEA-14`), MFA policy.
- **`CAT-D-06`:** Candidate exclusions (`PC-01`/`MD-02` approvals, `MD-06` barcode/QR, `MD-07` push, `MD-08` biometric lock, `MD-18` root/jailbreak block).

---

## 11. Risks and Blockers

1. **Unapproved Native Pins (`CAT-D-04`):** `@react-native-community/netinfo` and `expo-sqlite` await `VERSION-PINS.md` approval; M2 isolates connectivity behind `NetworkStatusProvider` and keeps cache in-memory so zero unapproved native dependencies were added, but OS-level radio reachability detection awaits `netinfo` pinning.
2. **Unmerged Backend PRs (`CAT-D-01`):** M3/M4 backend endpoints (`#66`–`#71`, `#76`, `#77`) are not merged into `main`, blocking live HTTP integration verification.
3. **Real ERP Schema & Auth Verifier (`CAT-D-02`):** `MockOrganizationResolver` remains active until `T12` Desktop ERP schema and verifier relay are finalized.
4. **Native Build & Physical Device Coverage:** Android/iOS EAS builds and real-device accessibility/poor-network checks remain `NOT RUN` until native build environment + Apple Developer account (`CAT-D-05`) are provisioned.

---

## 12. Next Actions with Responsible Agent

- **Antigravity:**
  1. Run `python3 scripts/check_repo.py .` and `git diff --check`, commit M2 + updated `SHARED_ENGINEERING_CONTROL.md` on `agent/antigravity-implementation`, and push to `origin/agent/antigravity-implementation`.
  2. Proceed to **Milestone M3** (`T18` 5 deterministic `react-native-svg` BI charts, `T15` async exports + A4 print UI, search `AbortController` wiring, `BUG-T09-2` stale snapshot fix) while addressing any M0/M1/M2 findings if Claude sets `CORRECTION REQUIRED`.
- **Claude:**
  1. Confirm read visibility of `docs/handoff/SHARED_ENGINEERING_CONTROL.md` and Git history on `origin/agent/antigravity-implementation` (required before declaring shared workflow operational).
  2. Independently review M0 (`558235d`), M1 (`3020b3c`), Control Init (`0a5527b`), and M2 commits (`REVIEW PENDING` → `REVIEWED` or `CORRECTION REQUIRED`) and record verdicts in Sections 5–8 and `./CLAUDE_INDEPENDENT_REVIEW.md` / `./CLAUDE_REVIEW_FINDINGS.md`.

---

## 13. Last Updated Timestamp and Updating Agent

- **Last Updated:** `2026-12-21T13:46:00Z`
- **Updating Agent:** **Antigravity** (M2 verified locally; queued for M2 commit & push to `origin/agent/antigravity-implementation`)
