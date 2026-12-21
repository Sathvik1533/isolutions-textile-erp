# Mobile V1 Implementation Completion Report

- **Owner of this file:** Claude (primary implementation engineer and sole Git writer since 21 Dec 2026).
- **Branch / head:** `agent/antigravity-implementation` @ `51910cd` (plus the docs commit that adds this file).
- **Scope:** `apps/mobile/` (Android and iOS) only.
- **Status words:** `DONE` (code and tests on this branch) · `PARTIAL` · `BLOCKED (who/what)` · `NOT STARTED`. `DONE` here never means device-tested or release-ready; see [MOBILE_V1_TEST_AND_RELEASE_READINESS.md](./MOBILE_V1_TEST_AND_RELEASE_READINESS.md).

## 1. Milestone summary

| Milestone | State | Key commits |
|---|---|---|
| M0 baseline and reconciliation | `DONE` (docs) | `558235d`, `0a5527b`, `ec3c11c`, Claude scrub `8b060a1` |
| M1 auth, transport, platform parity | `DONE` except the native privacy screen (CR-04) | `3020b3c`, `38ff525`, `89891db` |
| M2 network resilience and session cache | `DONE` and wired into the report screens | `6d2f38b`, `38ff525`, `a5532ac`, `c987943`, `1fdddf3` |
| M3 reports completion (T15, T18, cancel, states) | `PARTIAL` | `81f93a4` |
| M4 Mobile AI and credits | `PARTIAL`: credit balance done; AI task flow blocked | this commit |
| M5 sessions, sharing, accessibility, parity | `NOT STARTED` | — |

## 2. Item status

| Item | State | Notes |
|---|---|---|
| Report requests: GET retry (3, jitter), single-flight, writes sent once | `DONE` `a5532ac` | `resilienceIntegration.test.tsx` |
| Offline banner driven by real request failures | `DONE` `a5532ac` | A user cancel does not count as offline. |
| Report catalogue cache per tenant, user, context and permission epoch; used only when the network is lost | `DONE` `c987943` | A 403 never falls back to the cache; another user never sees the copy. |
| Logout and session change purge cache, log buffer and in-flight reads | `DONE` `89891db`, `a5532ac` | |
| Report states: loading, empty, error, offline, **saved-copy warning** | `DONE` `d666628` (MOB-A2, CR-11) | A saved list now says it is a saved copy and when it was saved. `reportStates.test.tsx`. |
| Accessibility guards (text scaling, fixed widths) | `DONE` `2d2011d` (MOB-A1) | Code-level only; device proof `NOT RUN`. Finding CR-10: report data text capped at 130% (open). |
| Search snapshot / page caching | `NOT STARTED` (by design) | Snapshots expire on the server; needs an explicit "expired" state first (OG-05). |
| Search cancelled on screen close or report change | `DONE` `81f93a4` | |
| `BUG-T09-2` stale snapshot disables output | `DONE` in base `33b3c3c` | Antigravity listed it as open; corrected. |
| T15 exports (create, list, download, A4 print, share) | `BLOCKED` | Contract has only `POST /snapshots/{id}/exports`; there is no list or download endpoint. `expo-print` and `expo-sharing` are not pinned. Export files need the R2 bucket (owner purchase). |
| T18 five BI charts | `BLOCKED (Mama: chart definitions; backend: chart data endpoint)` | No chart data contract exists. `react-native-svg` is installed. No formula is invented on the phone. |
| M4 credit balance (AI tab) | `DONE` | `src/billing/walletApi.ts`, `src/components/CreditBalanceCard.tsx`. Reads the shared wallet `{credits, reserved, available}` (PR #77); the phone never decides spending. A malformed balance is rejected, never shown; the balance is never cached (server sends `no-store`). Live use needs PR #77 merged; this branch's TEMP contract still has the superseded money-style wallet. `creditWallet.test.tsx` (30 tests). |
| M4 AI task submit / poll (`ASK`, `EXPLAIN`, `CAPTURE`) | `BLOCKED (owner + backend)` | The shared contract's `task_kind` values are `speak_to_erp`, `bi_assistant`, `export`; nothing approved maps `ASK`/`EXPLAIN`/`CAPTURE` to them, and `CAPTURE` has no image input. The task status has no result field and there is no "not enough credits" answer. Building the screen now would invent these rules. Needs decision 8 below. |
| `REMEMBER`, `WATCH`, `AUTOMATE` | Not in V1 scope | Not approved as V1 features. |
| M5 device session list / revoke one device | `BLOCKED (backend)` | The auth service has only `logout` and `logout-all`; no list or single-device revoke endpoint. "Sign out of all devices" already works from More. |
| M5 F09 manual share | `BLOCKED` | Needs the share package pin and the export file (T15). |
| M5 accessibility: 320 dp width, 200% text | `NOT STARTED` | Can be done with Jest layout checks; final proof needs a device. |
| Privacy screen on Recents / app switcher (CR-04) | `BLOCKED (owner: pin expo-screen-capture)` | |
| Production API host (CR-06) | `BLOCKED (owner)` | Release builds fail closed with `CONFIG_ERROR` until set. |

## 3. Engineering order from here

1. M4 typed wallet and AI task client with tests (contract-first, mock transport only).
2. M3 report screen states (loading, empty, error, offline, stale) audit and gaps.
3. M5 accessibility checks at 320 dp and 200% text.
4. Regression run, readiness report update.

## 4. Owner decisions needed (superseded by the consolidated register: [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md) section 0, D1 to D10; the list below is kept for history)

| # | Decision | Unblocks |
|---|---|---|
| 1 | Open a **draft** pull request from `agent/antigravity-implementation`, for CI only, never merged without you | First CI run on this branch (OG-01) |
| 2 | Approve version pins: `expo-screen-capture`, `expo-print`, `expo-sharing` (Expo SDK 58 versions) | CR-04, T15 print, F09 share |
| 3 | Production API host name | CR-06, any release build |
| 4 | Mama: the five chart definitions (what each chart counts, which dates, which filters) | T18 |
| 5 | Merge order for backend PRs (#66–#71, #76 for reports; #77 for the credit wallet) | Live integration tests |
| 6 | R2 bucket purchase | Export files (T15) |
| 7 | Backend task: session list and single-device revoke in the auth service | M5 sessions screen |
| 8 | Approve the AI V1 strategy (AI-D1..D10) and T20, including which contract `task_kind` each Mobile action uses; backend adds a task result field, an insufficient-credit problem code and a `CAPTURE` image input | M4 AI task screens |

## 5. Evidence levels per milestone (22 Dec 2026, honest)

`Yes` means evidence exists. `Partial` means some parts only. `No` means none. "Reviewed" means someone other than the author checked it.

| Level | M3 reports | M4 AI and credits | M5 sessions, sharing, accessibility |
|---|---|---|---|
| Implemented | Partial (search cancel, resilience, catalogue cache; exports and charts not built) | Partial (credit balance only) | No |
| Integrated with a real backend | No (backend PRs unmerged) | No (PR #77 unmerged) | No (endpoints do not exist) |
| Unit tested | Yes for what exists (532/532 locally and in CI) | Yes for the balance (30 tests) | No |
| Integration tested | No | No | No |
| Independently reviewed | No (Claude's own fixes are `FIXED`, not `VERIFIED`) | No | No |
| Device tested | No | No | No |
| Staging ready | No | No | No |
| Production ready | No | No | No |

No milestone is complete. Each unresolved dependency is a numbered decision in the register (D1 to D10).
