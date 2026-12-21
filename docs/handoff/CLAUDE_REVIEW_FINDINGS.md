# Claude Review Findings — Mobile App V1 (`agent/antigravity-implementation`)

- **Reviewed commit range:** `336e0f5..ec3c11cc9930aaa56f27b0b1e415db8fc31818aa` (code head `38ff5252`).
- **Reviewer:** Claude (Opus 5.5), 21 Dec 2026. Review method and evidence: [CLAUDE_INDEPENDENT_REVIEW.md](./CLAUDE_INDEPENDENT_REVIEW.md).
- **Severity:** `CRITICAL` | `HIGH` | `MEDIUM` | `LOW` | `INFO`.
- **Lifecycle:** `OPEN` → `ACCEPTED` → `ASSIGNED` → `FIXED` → `VERIFIED`, or `DEFERRED (reason)`.
- **Ownership note (21 Dec takeover):** the owner made Claude the Mobile execution owner. Claude fixes its own findings. A fix written by Claude is `FIXED`, never `VERIFIED`, until someone other than its author verifies it.

## 1. New findings from Claude's independent review

| ID | Severity | Area | File / location | Evidence (reproducible) | Impact | Required correction | Regression test | Status |
|---|---|---|---|---|---|---|---|---|
| **CR-01** | `HIGH` | M2 not wired into the app | `src/network/resilientFetch.ts`, `src/cache/sessionScopedCache.ts`, `src/components/OfflineBanner.tsx`, `app/(tabs)/_layout.tsx:36-64` | `grep -rn "reportFailure\|executeWithBackoff\|dedupeInFlight\|resilientFetch(" app src` finds callers only inside `(tabs)/_layout.tsx` retry handler. `grep -rn "sessionScopedCache\.\(set\|get\)" app src` finds no writer. | In the real app nothing reports a network failure, so `OfflineBanner` can never appear. No request gets backoff, dedupe or slow notice; the cache never stores anything. The M2 "offline resilience" and "OfflineBanner" claims are true only at library and unit-test level. | Report every `apiClient` transport failure and success to `networkStatusMonitor`. Route idempotent report GETs through `executeWithBackoff` and `dedupeInFlight`. Cache report summaries in `sessionScopedCache` with the server watermark. Change status docs to "library implemented, not wired" until done. | An integration test that makes one real `apiClient` call fail with a network error and asserts that the banner renders. | `ACCEPTED` → `ASSIGNED: Claude (M3 resilience wiring)` |
| **CR-02** | `MEDIUM` | Test evidence | `apps/mobile` Jest screen suites | Same commit `ec3c11c`, same machine: warm cache gives `24/24` suites, `477/477` passing in 4.9 s. Cold cache (`bun run test -- --ci --no-cache`) gives `7` failed suites, `25` failed tests, 85 s (timeouts in `contextScreens`, `login`, `login-polish`, `reportsChallenge`, `reportsScreens`, `reportsT09T11`, `reportsT09T11Challenge`). Base `336e0f5` cold: `5` failed suites, `7` failed tests. | Pre-existing at the base commit, and made worse by this branch. Antigravity's "477/477 in 6 s" is warm-cache evidence only. A fresh CI runner can go red with no code defect. | Make screen suites deterministic under a cold cache (per-suite timeout, or limit workers for screen suites in CI), then prove it with a cold run in CI. | A cold-cache CI run shows `0` failures. | `ACCEPTED` → `ASSIGNED: Claude` |
| **CR-03** | `MEDIUM` | Privacy / governance | `docs/handoff/*.md` (7 files), all six Antigravity commits | `gh repo view Sathvik1533/isolutions-textile-erp --json visibility` returns `PUBLIC`. The diff `336e0f5..ec3c11c` added `71` lines with the owner's home-folder paths, sibling-worktree layout and private-folder names. The docs call the remote "private". | Local machine layout is published on a public repository. The "authorized private branch" push condition in the control file is not met. | Scrub the paths (done in Claude's first commit: `71` lines replaced with placeholders). Correct the "private remote" statement. The owner decides whether the repo becomes private. Old commits still hold the paths; only a history rewrite would remove them, and that needs owner approval. | `grep -rnE 'k\.sathvik\|/Users/' docs/handoff` returns `0` lines. | `FIXED` (scrub, by Claude, unverified) / push `BLOCKED: owner confirmation` |
| **CR-04** | `MEDIUM` | Privacy screen on real devices | `src/components/PrivacyMask.tsx`, `src/theme/platform.ts:208,231` | The mask is a React overlay drawn after an `AppState` change. Android captures the Recents thumbnail at `onPause`, and iOS takes the app-switcher snapshot right after `inactive`. A JavaScript re-render is not guaranteed to land before either one. There is no `FLAG_SECURE` (Android) or native snapshot cover. Only Jest tests exist. | Report data may stay visible in the Android Recents screen or the iOS app switcher. | Use a native mechanism: `expo-screen-capture` (needs a `VERSION-PINS.md` approval) or a config plugin that sets `FLAG_SECURE`, plus an iOS native snapshot cover. Prove it with a device screenshot of Recents. | Device test D-PRIV-1, Android Recents and iOS app switcher. | `OPEN` — `BLOCKED: dependency pin approval (CAT-D-04)` |
| **CR-05** | `LOW` | Diagnostics retention | `src/diagnostics/clientLogger.ts` ring buffer (200 events) | `grep -rn "clientLogger.clear" app src` finds no non-test caller. | Request IDs and API paths (path segments can hold record IDs) from the previous user survive logout in memory. | Call `clientLogger.clear()` on session end, next to `sessionScopedCache.purgeAll`. | `cachePurge.test.ts` "CR-05: clears the previous user diagnostics ring buffer when the session ends" (failed before the fix, passes after). | `FIXED` in `89891db` (by Claude; awaits independent verification) |
| **CR-06** | `INFO` | Release config | `apps/mobile/eas.json` `preview`, `production` | `EXPO_PUBLIC_API_BASE_URL` is unset in both. `apiClient` fails closed with `CONFIG_ERROR` (good). `EXPO_PUBLIC_REPORTS_TRANSPORT` is read nowhere (confirms OBS-EAS-01). | Release builds cannot reach any backend until the production API host is set. | Owner/infra: choose the API host (DNS policy: `.com` primary). Engineering: remove the unused key. | `expo config` shows the host for `production`. | `OPEN` — `BLOCKED: production API host decision` |

## 2. Verdicts on Antigravity's internal Gate 2 findings

`VERIFIED` here means Claude read the changed code **and** the regression test passed in Claude's own run.

| ID | Claude verdict | Basis |
|---|---|---|
| H-01 retry wipes cache | `VERIFIED` | `app/(tabs)/_layout.tsx:28-73` calls `loadInitialContext()` only when the server context differs. A `403 CONTEXT_*` goes to `recoverFromContextProblem`. A double tap is guarded by `retryProbeInFlightRef`. `offlineBanner.test.tsx` passes. Note: the banner still cannot appear in production (CR-01). |
| L-01 CSPRNG request id | `VERIFIED` | `apiClient.ts:64-87` prefers `crypto.randomUUID`, then `getRandomValues`. The `Math.random` fallback remains only when neither exists. |
| G2B-F1 / L-02 logger redaction | `VERIFIED` | `clientLogger.ts` patterns cover Bearer/Basic, JWT, URL credentials, absolute, custom-scheme and relative query strings, and inline key=value secrets. The prototype keys are skipped, with an `Object.create(null)` clone. |
| G2B-F2 / F3 cache bounds, TTL, NFC | `REVIEWED (test evidence only)` | `cachePurge.test.ts` passes. The code is not exercised by the app (CR-01). |
| G2B-F4 slow flag reset | `REVIEWED (test evidence only)` | `networkResilience.test.ts` passes. Not wired (CR-01). |
| M-01 / L-02 docs sync | `REVIEWED` with correction | The docs are consistent with the commits, but they overstate M2 as functional (CR-01) and the remote as private (CR-03). |
| OBS-EAS-01 | `CONFIRMED` | Folded into CR-06. |

## 3. What Antigravity got right (verified)

- Scope discipline: `git diff --name-only 336e0f5..ec3c11c` touches only `apps/mobile/` and `docs/handoff/`.
- `apiClient.ts`: caller `AbortSignal` composition; a cancel is told apart from a timeout; the listener is removed in `finally`; failures log method plus path only (no query string).
- `reportsApi.ts` `PW-M04`: release builds default to `live` and never fall back to mock without telling anyone.
- `eas.json`: `DEVICE_GATE=1` only on the `device-gate` profile.
- Static gates pass in Claude's own run (see the review report).
