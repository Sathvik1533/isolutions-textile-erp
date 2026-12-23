# /quality — Universal quality command

**Works in:** Kiro, Codex, Cursor, Claude, ChatGPT, or any coding agent.
**Trigger:** type `/quality` followed by a task ID or description.
**Meaning:** "Audit this feature against its NFRs before review."

This command is **dynamic**. It first identifies the feature type,
then selects only the NFR items that apply to that type.
It never runs the full list blindly — that wastes time and produces
noise. It runs the right checklist for the right feature.

> **For agents reading this file:** when the user types /quality,
> follow Steps 1 through 4 below exactly. Do not skip steps.
> Do not combine items. Do not mark anything COVERED without naming
> the exact file and line or test that covers it.

---

## Step 1 — Identify the feature type

Before checking anything, classify the feature. State all types
that apply — a feature can be more than one.

| Type | What it means | Examples in this project |
|---|---|---|
| PURE-LOGIC | Function with no UI, no network, no storage | `buildShareOptions`, `validateFeedback`, `aiPromptCheck` |
| UI-COMPONENT | Renders something the user sees | `SharePanel`, `OfflineBanner`, `ExportStatusCard` |
| API-CLIENT | Calls an external service | `reportsApi`, `walletApi`, `authService` |
| AUTH-FLOW | Touches login, tokens, sessions, credentials | `tokenStorage`, `sessionManager`, login screen |
| BACKGROUND | Runs outside the UI thread | export job poller, outbox retry loop, sync worker |
| INFRA | Config, CI, build, environment, migrations | `jest.config`, `eas.json`, a database migration |

The NFR checklist runs the **union** of all applicable sections.
State which sections will run before starting the audit.

---

## Step 2 — Run the NFR checklist

For each item, state exactly one of:

- **COVERED** — handled. Name the exact file and line, or the test name that proves it.
- **N/A** — genuinely does not apply. One sentence explaining why.
- **OPEN** — not handled. State what breaks or what risk exists if this ships as-is.
- **DEFERRED** — known gap, acceptable at this stage. State the milestone or trigger that will close it.

---

### Section A — Feature-level NFRs (every feature, every type)

These apply regardless of what the feature does.

**A1. Input validation**
Every input is validated before use. Bad input returns a clear
error or is rejected. Validation happens at runtime, not only
at compile time.
> TypeScript note: TypeScript types disappear at runtime. The
> running code is plain JavaScript. A `string` type annotation
> does not stop a number arriving at runtime. Explicit `typeof`
> checks in the code are the only real protection.

**A2. Fail-closed behaviour**
On bad input, missing data, or unexpected state: the feature
returns an error or does nothing. It never silently produces
a wrong result that looks correct.

**A3. No magic numbers or inline strings**
Every limit, prefix, threshold, label, or timeout is a named
constant. Changing it means changing one line, not searching
across ten files.

**A4. Error messages are user-safe**
No stack traces, no internal error codes, no field names
exposed to the user. Errors say what happened in plain language
and what the user can do next.

**A5. Shortcuts documented**
Every shortcut (a provisional limit, an unconfirmed business
rule, a deferred decision) is marked in code:
`// SHORTCUT: <reason>, <upgrade trigger>`
and listed in `docs/TECH-DEBT.md`.

---

### Section B — UI-COMPONENT NFRs

> Skip entirely for PURE-LOGIC, API-CLIENT (no UI), INFRA.

**B1. Loading state**
The user sees something while waiting. Not a blank screen,
not a frozen UI. A spinner, a skeleton, or a progress indicator.

**B2. Empty state**
When there is no data, the user sees a clear message.
Not a blank list. Not an invisible component.

**B3. Error state**
When something fails, the user sees a plain-language message
and a way to recover: retry, go back, or contact support.

**B4. Offline state**
When there is no network, the user knows. The app does not
silently fail or show stale data without labelling it as stale.

**B5. Retry and recovery**
The user can retry a failed action. Retrying does not submit
the same request twice (duplicate submission prevented).

**B6. Accessibility**
- All interactive elements have accessible labels (`accessibilityLabel`)
- Touch targets: at least 44pt on iOS, 48dp on Android
- Colour contrast: WCAG 2.2 AA minimum
  > NOTE for this project: contrast cannot be fully verified
  > until the design system palette is approved (O06).
  > Mark as DEFERRED with milestone reference until then.
- Reduced motion: animations respect the user's reduced-motion setting
- Error messages readable by screen readers

**B7. Responsive layout**
Layout does not break at 320px wide (smallest common phones).
Large text (accessibility text scaling turned up) does not
overflow or clip content.

**B8. Navigation safety**
In-flight requests are cancelled when the user navigates away.
No state leaks between screens. No action completes silently
after the user has left the screen.

---

### Section C — API-CLIENT NFRs

> Skip entirely for PURE-LOGIC, UI-COMPONENT with no API calls, INFRA.

**C1. Timeout defined**
Every API call has an explicit timeout. On timeout: the caller
receives a clear error, not a hanging promise.

**C2. Network interruption**
If the network drops mid-request, the caller receives an error.
The app does not freeze or wait indefinitely.

**C3. Server error (5xx)**
Handled. The user sees a message and a retry option.
The raw server error is logged internally, not shown to the user.

**C4. Rate limit (429)**
Detected and handled separately from other errors. Not retried
immediately. Backoff applied before retry.

**C5. Unexpected response shape**
If the API returns a shape the app does not expect, the app
fails closed. It does not crash or silently use `undefined` values
as if they were real data.

**C6. Duplicate submission**
Submitting the same request twice (double-tap, network retry)
does not create duplicate records. An idempotency key or a UI
lock (disable button while in-flight) is applied.

**C7. Request lifecycle**
In-flight requests are tracked and can be cancelled. No orphaned
promises after component unmount or navigation away.

---

### Section D — AUTH-FLOW NFRs

> Skip entirely for PURE-LOGIC, UI-COMPONENT with no auth, INFRA.

**D1. Expired token**
Detected before or on the first 401 response. User redirected
to login cleanly. No crash. No sensitive data visible after expiry.

**D2. Revoked session**
Detected on the next request. Not served from cache.
User redirected to login. Session cleared locally on detection.

**D3. Credentials never logged**
No token, password, or key appears in: `console.log`, error
messages, analytics events, URLs, or any storage outside the
approved secure store (`expo-secure-store` in this project).

**D4. Session restored after restart**
App killed and relaunched: session restored if still valid,
or user asked to log in again. No corrupt state from a partial restore.

**D5. Token refresh**
If a refresh token exists, used silently before expiry.
The user is not asked to log in while the refresh token is valid.

**D6. Tenant isolation**
One user cannot see, modify, or trigger actions on another
user's data. Checked at every service boundary, not only on login.

---

### Section E — BACKGROUND job NFRs

> Skip entirely unless the feature runs outside the UI thread.

**E1. Bounded concurrency**
The job does not spawn unlimited parallel workers.
A maximum concurrency is defined and enforced.

**E2. Explicit timeout**
The job has a maximum run time. On timeout, it stops and
reports failure clearly. It does not hang indefinitely.

**E3. Idempotent execution**
Running the same job twice produces the same result.
No duplicate records, no double charges, no duplicate messages.

**E4. Retry with backoff**
On failure, the job retries with increasing delay (backoff).
A maximum retry count is defined — it does not retry forever.

**E5. Durable state**
Job state is written to durable storage before the job starts
and updated after it ends. App killed mid-job does not lose the
job or leave data in a corrupt half-written state.

**E6. User isolation**
The job only processes data belonging to the user who triggered
it. It cannot accidentally process another user's data.

---

### Section F — Production-level NFRs

These are **milestone-level**, not per-task. For individual tasks,
flag when the task affects one of these. Mark as TRACKING for
tasks that do not directly touch them.

**F1. CI pipeline**
Lint, typecheck, and tests run automatically on every push to a
PR branch. A failing check blocks merge.
Check `.github/workflows/` for current status.

**F2. Test coverage**
- Unit tests: all pure logic modules
- Integration tests: all API client behaviour
- E2E tests: critical user journeys (login, share, export, report view)
> E2E deferred until K1–K9 are merged and the UI layer exists.

**F3. Performance**
No blocking operations on the main thread. Lists are virtualised
(never render all items at once). API responses are paginated,
never loaded whole into memory.

**F4. Security**
No raw credentials in any file tracked by Git. No production data
in development or CI environments. Dependencies pinned and checked
for known CVEs before each milestone release.

**F5. Release readiness** *(milestone end only)*
Signed build produced and tested on a real device.
Store metadata complete: privacy disclosures, permission
explanations, screenshots.
Crash reporting wired and verified sending real events.

**F6. Rollback plan**
Every migration or destructive change has a documented rollback
procedure written before it ships. Not after.

---

## Step 3 — Produce the audit report

Use this exact format:

```
TASK: [ID]
FEATURE TYPE: [from Step 1 — list all that apply]
NFR SECTIONS RUN: [list sections A through F that applied]

--- Section A: Feature-level ---
A1. Input validation:       [COVERED / N/A / OPEN / DEFERRED]
A2. Fail-closed:            [status]
A3. Named constants:        [status]
A4. User-safe errors:       [status]
A5. Shortcuts documented:   [status]

--- Section B: UI (if applicable) ---
B1. Loading state:          [status]
B2. Empty state:            [status]
B3. Error state:            [status]
B4. Offline state:          [status]
B5. Retry and recovery:     [status]
B6. Accessibility:          [status]
B7. Responsive layout:      [status]
B8. Navigation safety:      [status]

--- Section C: API client (if applicable) ---
[C1 through C7]

--- Section D: Auth flow (if applicable) ---
[D1 through D6]

--- Section E: Background job (if applicable) ---
[E1 through E6]

--- Section F: Production (flag if affected) ---
[F1 through F6 — TRACKING or AFFECTED]

BLOCKS (must fix before READY FOR REVIEW):
  [list every OPEN item that is a blocker]

DEFERRED (acceptable now, tracked):
  [list every DEFERRED item with milestone or trigger]

VERDICT: READY FOR REVIEW / BLOCKED
```

---

## Step 4 — After the audit

**If BLOCKED:**
List the blocking items clearly. Ask:
"These items are blocking. Fix now, or document as known gaps
in the evidence file with an explicit upgrade trigger?"
Wait for the owner's answer. Do not decide alone.

**If READY FOR REVIEW:**
1. Add the full audit output to `docs/handoff/evidence/<ID>.md`
2. Confirm the branch is pushed
3. Confirm the evidence file is committed
4. State: "Ready for Claude review."

---

## Claude review visibility — mandatory on every task

Claude reviews after a session reset. It has no memory of
previous sessions. Every task must leave enough in the evidence
file that Claude can review it without asking any questions.

**Required in every `docs/handoff/evidence/<ID>.md`:**

- [ ] Task ID and what it does — one paragraph
- [ ] Feature type (from Step 1)
- [ ] Every file created or changed, with the reason for each
- [ ] Pre-build gap list — each item CLOSED, OPEN, or DEFERRED
- [ ] Full NFR audit output (this command's output)
- [ ] Verbatim command output — lint, typecheck, tests
- [ ] What was not checked, and why
- [ ] What could still go wrong
- [ ] Every shortcut taken, with the upgrade trigger
- [ ] Branch name and base commit hash

If any item in this list is missing, the task is **not ready**
for Claude review. Complete the evidence file first.
