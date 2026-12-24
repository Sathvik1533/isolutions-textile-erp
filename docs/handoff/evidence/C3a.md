# C3a — report loading, empty and error states

Date: 2026-12-24. Branch: `codex/C3a-report-states`. Base: `a3cd11d`.
Status: implemented; Claude review pending. Owner authorized one commit and a push to `codex/C3a-report-states` on 2026-12-24; no merge authorized.
Feature types: UI-COMPONENT, API-CLIENT, PURE-LOGIC. NFRs: N04, N08, N11, N12, N13 (local automated evidence only).

## Matrix row

| Check | State | Evidence | Remaining blocker |
|---|---|---|---|
| C3 | PARTIAL; C3a implemented locally | This report; `apps/mobile/__tests__/reportStates.test.tsx` | OG-05: offline/stale behavior unchanged. Device and live integration evidence not collected. |

## File scope

- `apps/mobile/__tests__/reportStates.test.tsx`
- `apps/mobile/app/reports/[id].tsx`
- `apps/mobile/src/components/ReportGridView.tsx`
- `apps/mobile/src/components/ReportGroupTreeView.tsx`
- `apps/mobile/src/components/ReportResultsView.tsx`
- `apps/mobile/src/reports/reportInput.ts`
- `apps/mobile/src/reports/reportsApi.ts`
- `docs/PROGRESS.md`
- `docs/handoff/evidence/C3a.md`

No K-task implementation file changed. No dependency, native module, contract or schema change.
The reports API changes are limited to rejecting unsafe input/response text for safe state rendering; existing query, cache, retry, permission and search behavior is retained for valid input.
`reportInput.ts` checks control characters (including CR/LF, C0/C1 and Unicode line separators) before any normalization, and requires HTTP(S) URL text to have a syntactically valid host. It does not perform DNS resolution. These text checks are not complete response-schema validation.

## Fixes and before/after proof

CLOSED means a local regression test fails before and passes after; it is not independent sign-off.

| Gap | Severity | Local result | Regression test |
|---|---|---|---|
| C3a-G1 missing route ID never leaves loading | Medium | CLOSED | C3a missing report ID shows an error and back action without requesting a report |
| C3a-G2 pending search displays search-required | Low | CLOSED | C3a pending search announces loading instead of search-required |
| C3a-G3 expanded group has no empty feedback | Medium | CLOSED | C3a expanded empty group displays no records after loading completes |
| C3a-G4 report text/control characters and malformed HTTP(S) URLs accepted | Medium | CLOSED for tested report boundaries | C3a rejects unsafe server report text; C3a rejects unsafe user filter before network (parameterized) |
| C3a-G5 unsafe server support code rendered | Medium | CLOSED | C3a rejects a control character in a server support code |
| C3a-G6 grid page pending has no visible loading message | Low | CLOSED | C3a pending page announces loading and prevents duplicate pagination |

### Before: original application code, tests added first

Command: `bun run test -- reportStates --runInBand` (exit 1).
Actual failure excerpts follow; control characters in names are escaped for this document. Render trees/stack traces omitted.

```text
  ● C3a report states › C3a missing report ID shows an error and back action without requesting a report

    Unable to find an element with testID: report-invalid-id

  ● C3a report states › C3a pending search announces loading instead of search-required

    Unable to find an element with testID: report-search-loading

  ● C3a report states › C3a expanded empty group displays no records after loading completes

    Unable to find an element with testID: report-group-records-empty-empty

  ● C3a report states › C3a rejects unsafe server report text "Bad\nname"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "Bad\rname"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "Bad\tname"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "Bad\u0000name"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "Bad\u007fname"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "Bad\u0085name"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "Bad\u2028name"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "https://"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "https:///missing-host"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe server report text "https://?query"

    Unable to find an element with testID: reports-error-state

  ● C3a report states › C3a rejects unsafe user filter "bad\nfilter" before network

    expect(received).rejects.toMatchObject(expected)

  ● C3a report states › C3a rejects unsafe user filter "https://" before network

    expect(received).rejects.toMatchObject(expected)

  ● C3a report states › C3a rejects unsafe user filter "https:///missing-host" before network

    expect(received).rejects.toMatchObject(expected)


Test Suites: 1 failed, 1 total
Tests:       16 failed, 19 passed, 35 total
Snapshots:   0 total
Time:        251.429 s
Ran all test suites matching reportStates.
error: script "test" exited with code 1
```

### Before: support-code case, before its fix

```text
$ jest reportStates --runInBand -t "C3a rejects a control character in a server support code"
FAIL __tests__/reportStates.test.tsx
  ● C3a error text boundary › C3a rejects a control character in a server support code

    expect(received).toBeNull()

    Received: <Text selectable={true} style={{"color": "#475569", "fontSize": 13, "fontVariant": ["tabular-nums"], "lineHeight": 18}}>Support code: bad
    code</Text>

Test Suites: 1 failed, 1 total
Tests:       1 failed, 54 skipped, 55 total
Snapshots:   0 total
Time:        1.77 s, estimated 6 s
Ran all test suites matching reportStates with tests matching "C3a rejects a control character in a server support code".
error: script "test" exited with code 1
```

### Before: pagination case, before its fix

```text
$ jest reportStates --runInBand -t "C3a pending page"
FAIL __tests__/reportStates.test.tsx
  ● C3a grid paging state › C3a pending page announces loading and prevents duplicate pagination

    Unable to find an element with testID: report-page-loading


Test Suites: 1 failed, 1 total
Tests:       1 failed, 55 skipped, 56 total
Snapshots:   0 total
Time:        1.037 s, estimated 5 s
Ran all test suites matching reportStates with tests matching "C3a pending page".
error: script "test" exited with code 1
```

### After: all of the named regression tests plus existing/new state coverage

```text
$ jest reportStates
Test Suites: 1 passed, 1 total
Tests:       59 passed, 59 total
Snapshots:   0 total
Time:        5.278 s
Ran all test suites matching reportStates.

```
Exit 0. The suite grew after the first baseline run to include unit and lifecycle coverage. G5/G6 each have their own pre-fix runs above.

## State coverage and six test categories

- Unit: `C3a input unit and edge cases` exercises text/URL validation, nested values and depth-bounded cyclic input.
- Integration: catalogue loading → empty → Retry → list; detail manifest loading → error → Retry → search-required, using real providers and report client with synthetic fetch responses.
- Automated: Jest runs the cases under the existing test script; no test runner or dependency added.
- Edge: control characters, null/undefined/wrong types, blank text, malformed or credential-bearing URLs, Unicode text, nested input and cycles. Blank filter text is allowed; blank route IDs get a recovery action.
- Scenario: SCENARIO/SYSTEM/PROVES/WITHOUT description in the test file; pending search, empty group, failed manifest, Retry recovery and duplicate-page prevention are explicit cases.
- NFR: error/support text is not echoed; invalid user filters cause no fetch; pending pagination prevents duplicate actions. Existing full-suite accessibility/privacy/isolation tests also run. Native timing, 200% font rendering and screen-reader behavior remain unmeasured.

Existing catalogue/error/offline tests were preserved. Existing search empty/error tests are in `reportsScreens.test.tsx`; group empty/error cases are in `reportsT09T11.test.tsx`. They are included in the full regression run. Existing offline and stale code was not expanded.

## Required command output

Node selection: `nvm use 24` → `Now using node v24.22.3 (npm v11.11.0)`.

### bun run lint (exit 0)
```text
$ eslint app src __tests__ *.config.* *.mjs && prettier --check "app/**/*.{ts,tsx}" "src/**/*.{ts,tsx}" "__tests__/**/*.{ts,tsx}"
Checking formatting...
All matched files use Prettier code style!

```

### bun run typecheck (exit 0)
```text
$ tsc --noEmit

```

### bun run test -- reportStates (exit 0)
```text
$ jest reportStates
Test Suites: 1 passed, 1 total
Tests:       59 passed, 59 total
Snapshots:   0 total
Time:        5.278 s
Ran all test suites matching reportStates.

```

### Full regression: bun run test -- --runInBand (exit 0)
```text
$ jest --runInBand

Test Suites: 28 passed, 28 total
Tests:       602 passed, 602 total
Snapshots:   0 total
Time:        19.295 s
Ran all test suites.
Jest did not exit one second after the test run has completed.

'This usually means that there are asynchronous operations that weren't stopped in your tests. Consider running Jest with `--detectOpenHandles` to troubleshoot this issue.

```

## NFR audit

| Area | Result |
|---|---|
| A1/A2 input checks / fail closed | Covered for report text and HTTP(S) URL host checks; not a full response-shape validator |
| A3 named constants | Control-character range and recursion depth are named; copy uses existing component conventions |
| A4 safe errors | Invalid support text replaced with generated request ID and safe error message; existing auth error mapping preserved |
| A5 shortcuts | No offline/stale extension, dependency or new service; depth cap is a defensive parser limit |
| B1/B2/B3 loading/empty/error | Added regressions and existing report suites run; native visual inspection NOT RUN |
| B4 offline | DEFERRED OG-05; existing behavior retained |
| B5 recovery | Catalogue/detail Retry integration; duplicate pagination blocked |
| B6/B7 accessibility/layout | Existing StateBanner reused; device screen readers, contrast and font-scaling screenshots NOT RUN |
| B8 lifecycle | Existing request lifecycle and full regression suite retained; no cancellation architecture changed |
| C1–C4 request timing/retry | Existing client paths retained; full suite run; live server timing/rate-limit evidence NOT RUN |
| C5 unexpected response shape | Text validation added; comprehensive schema validation remains outside this slice |
| C6/C7 duplicate/lifecycle | Pending pagination test plus existing report regression suite |
| D/E | No auth architecture or background job implementation changed |
| F1–F6 | CI/release/device/performance/security sign-off remain external gates; no release claim |

## Risks / not checked

- No device, emulator, native screenshots, live API, release build or CI run in this session.
- OG-05 and other owner/backend gates remain open. This slice does not close the complete C3 checklist item.
- URL validation is syntactic, not a network/DNS or destination-authorization check. General API schema validation is not supplied by these checks.
- Existing full-suite delayed-exit warning is recorded above; diagnostic follow-up recorded below when complete.
- Local UI-SYSTEM file was unavailable; existing native components/tokens were reused, with no new design choices or libraries.
- No graph output exists in this checkout; a new model-backed graph/index was not generated within this bounded scope.
- No actual credentials, customer records or paid services were used. Tokens/cost not measured.

## Rollback and next action

Rollback: revert the single C3a commit after owner authorization, preserving unrelated work.
Next action: Claude reviews the C3a branch. Do not merge, start C1, or start a gap-register task.


## Delayed-exit diagnostic follow-up

`bun run test -- --runInBand --detectOpenHandles` exited 0 and printed no open-handle report:

```text
$ jest --runInBand --detectOpenHandles

Test Suites: 28 passed, 28 total
Tests:       602 passed, 602 total
Snapshots:   0 total
Time:        30.708 s
Ran all test suites.

```
This does not establish a root cause for the earlier warning; retain it as a test-runtime observation.

## Scope checks before commit approval

`git diff --check` exited 0 with no output. The working diff plus new task files matched the initial 11-file plan at that time (superseded by the nine-file review scope below); the pre-existing untracked communications proposal is excluded and untouched.

`git diff --name-only $(git merge-base HEAD origin/agent/antigravity-implementation) HEAD` produced no output because all C3a work is still uncommitted. This is not the final pre-push check. After explicit approval and commits, rerun it and require exact equality with the planned list before pushing.


## Owner review corrections — 2026-12-24

- `HANDOFF.md` restored byte-for-byte to `origin/agent/antigravity-implementation`; no change included.
- `CLAUDE_REVIEW.md` did not exist at the base; the untracked task-created file was removed. No change included.
- `docs/PROGRESS.md` retained as the ninth file: its only addition records C3a implementation, test evidence, remaining gates and the Claude-review next step. It changes no other milestone status and no runtime behavior. This is the scope exception explained at the owner's request.
- Historical before/after proof above is preserved unchanged. New regression outputs are appended below.
- One commit only: `feat: report loading, empty and error states (C3a)`; only permitted push target is `origin codex/C3a-report-states`.

### Data-layer checks mapped to C3a states

| Check / call site | C3a state served | Behavior beyond state presentation / risk |
|---|---|---|
| `reportInput.ts`: `isReportText` requires a string | Error: malformed text is rejected instead of rendered | This is input rejection, not just a visual change; the recursive payload checker still accepts valid JSON primitive numbers/booleans/null for non-text fields. |
| `isReportText`: rejects C0/C1 control characters, DEL, CR/LF and Unicode line/paragraph separators | Error: prevent unsafe labels, filter text and support codes appearing in report states | Rejects previously accepted multiline text anywhere in the checked report payload, including business labels and filter values. |
| `isReportText`: HTTP(S) authority-prefix check before URL parsing | Error: reject empty-host/repaired URLs rather than presenting them as valid report text | Strings starting with HTTP(S) are treated as URLs even if a caller intended a literal label. Other schemes are not classified as URLs by this helper. |
| `isReportText`: URL parser plus nonempty hostname and DNS-label/IPv6 syntax checks | Error: reject malformed HTTP(S) URLs with no syntactically usable host | Syntactic checks only; no DNS lookup, allowlist or destination authorization. A stricter host rule may reject text previously accepted by the server. |
| `isReportText`: reject URL username/password fields | Error: keep credential-bearing URL text out of report displays | Rejects otherwise parseable HTTP(S) URLs; no network action is taken by this checker. |
| `isReportPayload`: recursion depth capped at 32 | Error: safely reject excessively nested/cyclic payloads rather than overflow while selecting a state | A legitimate payload deeper than 32 levels is now rejected. Cycles are depth-bounded, not independently tracked. |
| `isReportPayload`: arrays, object keys and values checked recursively | Error: catch unsafe text in nested rows/options/summary fields before rendering | One unsafe field rejects the entire response or request, rather than only suppressing that field; large payloads require an additional traversal. |
| `isReportPayload`: permit null/undefined/boolean/finite numbers; reject other primitives and nonfinite numbers | Error: prevent unsupported values from entering report state processing | Changes request acceptance for nonfinite numbers/functions/symbols; this is not comprehensive response-schema validation and does not enforce object prototypes or required fields. |
| `reportsApi.ts`: `requestIdFromResponse` checks raw header text before trimming | Error: use a fallback/generated support code rather than unsafe server header text | The displayed correlation ID can differ from the server's invalid ID, complicating support lookup. |
| `parseReportProblemResponse`: validate error body and raw request-ID header before shared parsing/logging | Error: return a safe message and generated support code for unsafe error payloads | Invalid problem responses bypass the shared parser, are marked non-retryable, and lose its retry-after handling; this can change retry behavior beyond presentation. Valid problem responses retain the existing path. |
| `parseReportProblemResponse`: retain only a safe uppercase/underscore error code when replacing invalid error text | Error: preserve known authorization/context mappings without echoing unsafe text | Invalid/unrecognized code text becomes `INVALID_REPORT_RESPONSE`; refresh/context behavior can differ for malformed errors. Safe recognized codes retain existing handling. |
| `parseJsonOrThrow`: validate successful JSON payload text before returning it | Error instead of ready/empty: reject unsafe data before screens use it | Previously accepted successful data can now produce an error; the catalogue will not cache that rejected response. Existing offline fallback code is unchanged. |
| `assertReportInput`: validate report IDs for catalogue actions, manifest, options, search and preferences, plus snapshot IDs for page/group/drill | Error: reject unsafe identifier text before transport | Also changes acceptance for favourite/opened/preference operations outside pure loading/empty/error presentation, as required by the earlier text-check rule. Generic payload validation is not a complete identifier type/format validator. |
| `assertReportInput`: validate options/search/page/group/drill/preference request bodies before transport selection | Error: reject unsafe filter/request text without a network request | Applies to both mock and live modes; previously accepted input may now fail before session/network handling. Trusted mock responses and previously cached payloads do not pass through the live response parser. |

These behavior changes are disclosed for Claude review, not represented as purely cosmetic or as full C2/security coverage. No data-layer implementation changes were made in this review-fix round.


### Review-fix regression commands (Node 24.22.3)

#### bun run test -- --runInBand (exit 0)
```text
$ jest --runInBand

Test Suites: 28 passed, 28 total
Tests:       602 passed, 602 total
Snapshots:   0 total
Time:        18.924 s, estimated 31 s
Ran all test suites.
```

#### bun run test -- reportsT09T11 (exit 0)
```text
$ jest "reportsT09T11"

Test Suites: 2 passed, 2 total
Tests:       36 passed, 36 total
Snapshots:   0 total
Time:        1.843 s, estimated 2 s
Ran all test suites matching reportsT09T11.
```

#### bun run test -- reportsApi (exit 0)
```text
$ jest reportsApi
Test Suites: 1 passed, 1 total
Tests:       54 passed, 54 total
Snapshots:   0 total
Time:        0.766 s, estimated 1 s
Ran all test suites matching reportsApi.
```

### Final nine-file scope expected from the committed-scope command

```text
apps/mobile/__tests__/reportStates.test.tsx
apps/mobile/app/reports/[id].tsx
apps/mobile/src/components/ReportGridView.tsx
apps/mobile/src/components/ReportGroupTreeView.tsx
apps/mobile/src/components/ReportResultsView.tsx
apps/mobile/src/reports/reportInput.ts
apps/mobile/src/reports/reportsApi.ts
docs/PROGRESS.md
docs/handoff/evidence/C3a.md
```
The exact command is run again after the single commit and before push; its result is reported in the session.
