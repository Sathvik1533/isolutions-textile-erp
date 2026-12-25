# Quality checklist (repo copy of the /quality standard)

Written for: Kiro, Codex and the reviewer (Claude). Use it for every feature before it is marked READY FOR REVIEW.

This file is the same standard as the /quality command on the owner's machine. Where it says TARGET, use the task, feature, file or branch named in the prompt. Where it says the owner's go, stop and wait.


This is the production quality gate. Run it before marking any feature READY FOR REVIEW. It adapts to the feature: you run only the sections that apply, and every skipped section is stated in one line with its reason.

TARGET: the task, feature, file or branch named in your prompt.
If the target is empty, ask one question: which task, feature, file, screen or branch should be audited. Do nothing else until it is answered.

## Step 0: Ground yourself (no edits yet)

1. Read the code the target touches, every caller, and every test that uses it. Use search, not guesses.
2. Read the project's own rules, if any exist (for example CLAUDE.md, AGENTS.md, or a rules file named in the README). Project rules win over this command. If there are none, say so and continue.
3. Detect the stack from the project files (package.json, pyproject.toml, pubspec.yaml, go.mod, and so on). Note the platforms the feature runs on: mobile app, browser UI, desktop UI, server, background worker, or none.
4. Write the happy path in one short paragraph. List the files you read.

## Step 1: Classify the feature

State every type that applies. A feature can have several. Only the sections for the types you name are run.
PURE-LOGIC, UI-COMPONENT, API-CLIENT, API-SERVER, AUTH-FLOW, BACKGROUND, INFRA, DATA-LAYER, REAL-TIME, FILE-IO, INTEGRATION.

Also name the platform tags that apply: MOBILE, BROWSER-UI, DESKTOP-UI, SERVER, ANY. Platform-tagged items run only on the matching platform. An item tagged ANY runs everywhere.

## Step 2: Run the sections that apply

For each item you run, state one of:
- COVERED: name the file, line or test.
- N/A: one sentence on why it does not apply.
- OPEN: the risk if this ships as it is.
- DEFERRED: the milestone or trigger that closes it.

For each section you skip, write one line: "Section X skipped: <reason>". Never skip silently.

### Section A: every feature (no skip rule)
- A1 Input validated at runtime (typeof, schema checks) at every boundary: API, files, user input, environment. ANY.
- A2 Fail closed: bad input returns a clear error, never a plausible wrong result. Null and undefined are explicit. Default deny. ANY.
- A3 Named constants for every limit, prefix, threshold, label, timeout, retry count and page size, with units in the name. ANY.
- A4 User-safe errors: no stack traces, codes, field names or SQL shown to users. Plain next step. Technical details logged with a request ID. ANY.
- A5 Shortcuts documented: `// SHORTCUT: <reason>, <upgrade trigger>` in code, and listed in the project's tech-debt file. ANY.
- A6 Boundary validation: length limits, explicit type coercion. ANY.
- A7 Every error path has a test. No bare try/catch that hides the error. Errors logged with context. ANY.

### Section B: UI-COMPONENT
Skip for: PURE-LOGIC, API-SERVER, INFRA, DATA-LAYER, and any BACKGROUND feature with no screen.
- B1 Loading state. B2 Empty state with a helpful message. B3 Error state with plain words and a recovery action. B4 Offline state: never show stale data as current. B5 Retry does not submit twice. B8 In-flight requests cancelled on leaving the screen. B9 Focus moves sensibly after actions. B10 Form data not lost on accidental leave. ANY screen.
- B6 Accessibility: labels on interactive elements, WCAG 2.2 AA contrast, reduced motion, keyboard order, labelled inputs, errors announced. ANY screen.
- B6a Touch targets at least 44pt (iOS) or 48dp (Android). MOBILE only.
- B6b Keyboard focus visible and Escape closes dialogs. BROWSER-UI and DESKTOP-UI only.
- B7 Works at the smallest supported width and at 200% text size. ANY screen.
- B11 Background app or window switch does not leak sensitive content. MOBILE and DESKTOP-UI only.

### Section C: API-CLIENT
Skip for: PURE-LOGIC, UI-COMPONENT with no network call, API-SERVER, INFRA, DATA-LAYER without external calls.
- C1 Explicit timeout on every call. C2 Network drop handled, no hanging promises. C3 5xx shows a retry, full error logged separately. C4 429 backs off before retry. C5 Unexpected response shape fails closed (schema check). C6 No double submit (key, dedupe or UI lock). C7 Requests cancellable on unmount. C8 Circuit breaker after repeated failures. C9 Every call logged with request ID, duration and status, no credentials. C10 Credentials only in headers, over HTTPS. ANY.

### Section D: API-SERVER
Skip for: everything except API-SERVER.
- D1 Rate limits with 429 and Retry-After. D2 Size limits on body, headers and URL. D4 Content-Type checked. D6 Consistent error format (problem+json or equivalent), no stack traces. D7 /health and /ready endpoints. D8 Request logging with request and tenant IDs. D9 Graceful shutdown. D10 Idempotency keys on writes that can be repeated. SERVER.
- D3 CORS explicit, no wildcard in production. Only if browsers call the server.
- D5 Security headers on HTTP responses. Only for HTTP responses.

### Section E: AUTH-FLOW
Skip for: any feature that does not create, check, refresh or revoke sessions, credentials or user identity.
- E1 Expired token: clean redirect, no protected data left on screen. E2 Revoked session detected on the next request, not cached. E3 No tokens or passwords in logs, URLs or unapproved storage. E4 Session restore after restart, corrupt state impossible. E5 Silent token refresh. E6 Tenant and user isolation enforced at every boundary (API, query, file). ANY.
- E7 Passwords hashed with a modern algorithm, single-use time-limited reset tokens. Only if the feature stores passwords.
- E8 MFA flow tested. Only if the product has MFA.
- E9 Session ID regenerated after login. Only for server-side sessions.
- E10 CSRF protection on state changes. Only for cookie-based browser sessions.

### Section F: BACKGROUND
Skip for: any feature that does not run outside the request-response cycle (workers, jobs, scheduled tasks, queues).
- F1 Bounded concurrency. F2 Timeout that stops gracefully. F3 Idempotent: running twice gives the same result. F4 Retry with exponential backoff and a maximum. F5 Durable state, resumable after a crash. F6 Only the triggering user's or tenant's data. F7 Dead-letter queue, never silent drop. F8 Job status and duration observable. F9 Poison messages do not block the queue. F10 Memory, CPU and disk limits. ANY.

### Section G: DATA-LAYER
Skip for: any feature that does not read or write a database or persistent store.
- G1 Schema validated at write time. G2 Related writes atomic. G3 References validated, deletes explicit. G4 Reversible migrations, tested on a copy, rollback plan written. G6 Retention and deletion policy for personal data. G7 Connection pooling. G8 Short transactions, deadlocks retried. G9 Parameterised queries only. ANY store.
- G5 Indexed queries (query plan checked), no N+1, pagination above 100 rows. Any SQL or document store.
- G10 Backup and restore tested if critical data changes. Only when critical data changes.

### Section H: REAL-TIME
Skip for: everything except features that keep a connection open (websockets, server-sent events, long polling).
- H1 Connection lifecycle and reconnect. H2 Slow clients cannot block the server. H3 Heartbeat, dead connections cleaned up. H4 Message ordering where it matters. H5 Duplicate messages handled. H6 Authenticated before sensitive data. H7 Per-connection rate limit. H8 Fallback to polling or manual refresh. ANY.

### Section I: FILE-IO
Skip for: any feature that does not read or write files, uploads or downloads.
- I1 Path traversal impossible. I2 Size limit enforced before the full read. I3 Type checked by content, not extension. I5 Temp files cleaned up on success and error. I6 Atomic writes. I7 Per-user file permissions. I8 Large files streamed. ANY.
- I4 Uploads scanned before use. Only when users upload files.

### Section J: INTEGRATION
Skip for: any feature that does not call a third-party service.
- J1 Third-party keys in secure storage, rotatable. J4 Idempotent calls, safe retries. J5 Third-party failure does not crash the app. J6 Circuit breaker. J7 Timeouts. J8 HTTPS, no credentials in URLs. J9 Only necessary data sent. J10 Vendor abstracted. ANY.
- J2 Webhook signatures verified. J3 Replay protection. Only for webhooks.

### Section K: project-wide
Skip for: every single feature. Section K is reviewed once per release, not per feature. For a feature, mark each item TRACKING unless the feature changes it. Mark AFFECTED only where the feature changes it.
- K1 CI runs lint, typecheck and tests on every change. K2 Unit, integration and critical-journey tests. K3 Performance budgets (startup and response times, no blocking of the main thread, lists virtualised, pagination). K4 Security: no credentials in version control, no production data in test, dependency scan, input sanitised. K5 Observability: structured logs, errors with context and no personal data, metrics, alerts for user-impacting failures. K6 Rollback plan and feature flags for risky changes. K7 Documentation: public API documented, decisions recorded. K8 Staging before production, smoke tests after deploy. K9 Pinned dependencies, lockfiles committed, unused removed. K10 Configuration externalised and validated at startup. ANY.

### Section L: money, records, users or release (beyond the standard)
Skip for: features that touch no money, no business records, no user accounts and no release. Write one line stating that.
- L1 Money and tax: exact decimal handling, one rounding rule shared by client and server, and the server is authoritative for totals and tax. The client may display a total but must not be the only place it is computed. Only where money is computed.
- L2 Audit trail: every create, edit and delete of a business record records who, when, what changed (before and after) and from which device or session. Audit entries cannot be edited or deleted by normal users. Only for business records.
- L3 Soft delete: records use a deleted flag or timestamp. Hard deletes only where the written policy says so, and never on financial or audit records. Only where records are deleted.
- L4 Time and timezone: store times in UTC, show them in the user's zone. Test period boundaries (end of month, end of financial year, day change). A wrong device clock cannot silently create a record dated in the future or past. Only where dates or times are recorded.
- L5 Number and locale formatting: separators and currency follow the user's locale, tested for at least one grouping style that differs from the default (for example Indian or Western grouping). Input parsing accepts what the locale formats. Only where numbers or dates are shown to users.
- L6 Compatibility: old client versions still work with the new server, or the app shows a forced-upgrade message. API and local-cache schemas carry a version number and have a migration. Only when a client and server, or a local cache, ship separately.
- L7 Kill-and-restart safety: killing the app in the middle of a write leaves no half-saved record, and the pending action is retried or shown as pending on restart. Only for apps with local writes.
- L8 Low-memory and low-end devices: no unbounded lists or caches, survives an OS memory warning, startup within the project's budget on the slowest supported device. MOBILE only.
- L9 Permission denial: every OS permission the feature asks for (camera, files, notifications, photos) has a denied path and a "go to settings" path, tested. Only where the feature asks for a permission.
- L10 Feature flags and kill switch: risky features sit behind a flag that can be turned off without a release, and the off state is tested. Only for risky changes.
- L11 Supply chain: every new dependency has a licence check, an advisory check, a pinned version, and owner approval. The lockfile is committed and matches the manifest. Only when a dependency is added or changed.
- L12 Crash and release health: crash reports are symbolicated where the platform needs it, contain no personal data, and are tied to a version. Only for apps shipped to users.
- L13 Telemetry consent: analytics and crash reports respect the user's consent setting, and the consent state is tested on and off. Only where analytics or crash reports exist.
- L14 Clipboard, share and screenshot leaks: copied or shared text never carries tokens or hidden personal data. Sensitive screens block screenshots and window previews where the platform allows. Only where the feature copies, shares or shows sensitive data.
- L15 Deterministic tests: tests control time, randomness and network. No test depends on the real clock or on test order. Run the suite twice with no changes; the results must match. ANY.
- L16 Mutation check: for each proof test, break the fix on purpose and show the test fails. A test that still passes with the fix removed proves nothing. ANY where a fix is claimed.
- L17 Store and privacy readiness: the data-safety and privacy declarations match what the code collects and sends. Each permission has a stated reason. Only for store releases.
- L18 Known limits for the user: anything the user cannot do yet, or that is only sample data, is said plainly in the app or the release notes. ANY user-facing feature.

## Step 3: Fix, with proof (after the owner's "go" if the audit found gaps)

For every CRITICAL and HIGH gap, and every MEDIUM gap inside the target:
1. Write the test first. Run it. Show that it FAILS on the current code, with the real output.
2. Make the smallest correct fix.
3. Run the test again. Show that it PASSES, with the real output.
4. Only then mark the gap CLOSED, with the test name.

A gap that never failed before the fix is NOT CLOSED. Mark it NO DEFECT REPRODUCED.

Rules that always apply:
- Change only the files the audit planned. Ask before touching another file.
- No new dependency, native module or install without asking first.
- No secrets, tokens, personal paths or personal data in any file or log.
- Never push to main, never merge, never force-push.
- Never write "production ready", "verified" or "approved" for your own work. Say which device run, review or owner decision is still missing.

## Step 4: Tests (the six categories)

Show a result for each category, or state why it has none. A category may be skipped only with a stated reason. Silence is a gap.
1. Unit tests: every input and output path.
2. Integration tests: modules together.
3. Automated: all pass in the project's CI command, none flaky.
4. Edge cases: null, empty, boundary, wrong type, concurrent actions, network or disk failure, expired credentials.
5. Real-world scenario tests: at least one per user path, with realistic data and at least one mid-flow failure the flow must recover from.
6. Non-functional: accessibility, performance, security and privacy items that ran, with results pasted verbatim.
7. Mutation check (L16): for each proof test, reintroduce the bug and show the test fails. Report the result per test.

## Step 5: Checks

Run the project's own lint, typecheck and tests (from the manifest or the README). Paste the real output. Do not claim a check passed without its output.

## Step 6: Evidence

Write the evidence file where the project keeps them (look for a docs or evidence folder, or ask). It must contain: the task and a one-paragraph summary, the feature type and platform tags, every file changed and why, the gap list (CLOSED, OPEN or DEFERRED, with reasons), the skipped sections with their reasons, the audit above, the verbatim command output, what was not checked, the shortcuts with upgrade triggers, and the branch and base commit. If any item is missing, do not mark READY FOR REVIEW.

## Step 7: Report

```
QUALITY REPORT: <target>
FEATURE TYPE: <all that apply>
PLATFORM TAGS: <all that apply>
SECTIONS RUN: <list>
SECTIONS SKIPPED: <list, with one-line reasons>
MUTATION CHECK: <each proof test, and whether it failed when the fix was removed>
HAPPY PATH: <one line>
GAPS BY SEVERITY: <counts>
GAPS CLOSED: <ID, severity, test name, before and after>
NO DEFECT REPRODUCED: <ID and test name>
OPEN GAPS: <ID, severity, reason>
DEFERRED: <ID, milestone or trigger>
TEST CATEGORIES: <six, each with its result or reason>
FILES CHANGED: <exact list>
COMMAND OUTPUT: <pasted>
NOT CHECKED: <what, and why>
RISKS: <what could still go wrong>
VERDICT: READY FOR REVIEW, or BLOCKED
```

BLOCKED: list the blocking items and ask the owner: "Fix now, or document as known gaps with an upgrade trigger?" Wait for the answer. Do not decide alone.
