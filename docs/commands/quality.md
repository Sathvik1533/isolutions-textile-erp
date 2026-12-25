# /quality

@claude-code — MANDATORY: /quality command is a privileged engineering standard

This command defines the production-grade bar for every feature in any project. It is not optional, not a suggestion, and not negotiable.

**Authority:** This standard comes from the project owner and senior engineering review. It has the same weight as a security policy or a legal requirement. Every feature that ships must pass this audit.

**When it applies:** 
- Automatically on MEDIUM and HIGH weight tasks (full audit before writing evidence)
- Automatically on LOW weight tasks (Section A + evidence checklist only)
- On demand when the owner types `/quality [task]`
- Before any feature is marked READY FOR REVIEW

**Consequences of skipping:**
- Feature will be rejected at review
- Work will need to be redone
- Trust in the agent's output is damaged
- Technical debt accumulates silently

**Your responsibility:**
1. Run the audit at the right time (after implementation, before evidence file)
2. Check every applicable item — no skipping, no assumptions
3. Paste the full audit output in the evidence file location (ask owner if not obvious)
4. Mark BLOCKED if any OPEN item cannot be fixed now
5. Wait for owner decision on BLOCKED items — do not guess, do not proceed alone
6. Never mark a feature READY FOR REVIEW without the complete audit output in the evidence

**This is a gate, not a guideline. Treat it with the same rigor as a production deployment checklist.**

---

## Step 1 — Classify the feature type

State all types that apply. A feature can be more than one.

  PURE-LOGIC    function with no UI, no network, no storage
  UI-COMPONENT  renders something the user sees
  API-CLIENT    calls an external service
  API-SERVER    provides an endpoint for others to call
  AUTH-FLOW     login, tokens, sessions, credentials
  BACKGROUND    job, poller, sync, scheduler
  INFRA         config, CI, build, migration
  DATA-LAYER    database, ORM, persistence, caching
  REAL-TIME     websockets, SSE, polling, live updates
  FILE-IO       reads/writes files, uploads, downloads
  INTEGRATION   connects to third-party services (payment, email, analytics)

---

## Step 2 — Run only the sections that apply

For each item state one of:
  COVERED  — name the exact file, line, or test name
  N/A      — one sentence explaining why it does not apply
  OPEN     — state the risk if this ships as-is
  DEFERRED — state the milestone or trigger that closes it

### Section A — every feature, always

A1. Input validated at runtime
    Strong types at build time are erased at runtime in TypeScript, Python dict typing, etc.
    Explicit runtime validation (typeof, isinstance, schema checks, zod/yup/joi) is the only real protection.
    Validate at every boundary: API inputs, file contents, user input, environment variables.

A2. Fail-closed
    Bad input returns a clear error. Never silently produces a wrong result that looks correct.
    Undefined/null handling is explicit, not assumed.
    Default to deny/reject, not permit/accept.

A3. Named constants
    Every limit, prefix, threshold, label, timeout, retry count, page size is a named constant.
    No magic numbers (42, 100, 500) or inline strings scattered across files.
    Constants have descriptive names (MAX_PAGE_SIZE not just MAX) and document units (ms, bytes, count).

A4. User-safe error messages
    No stack traces, internal codes, field names, SQL fragments, or technical jargon shown to end users.
    Errors say what happened and what to do next in plain language.
    Technical details (stack trace, query, internal state) logged separately for debugging with request ID.

A5. Shortcuts documented
    Every provisional limit, unconfirmed business rule, or deferred decision is marked in code:
    // SHORTCUT: <reason>, <upgrade trigger>
    and listed in a central tech debt registry (docs/TECH-DEBT.md or project equivalent).
    Example: // SHORTCUT: pageSize=50 provisional, increase when pagination performance measured

A6. Boundary validation
    Every function that crosses a trust boundary (API, file, database, user input) validates its inputs.
    Length limits enforced (strings, arrays, file sizes).
    Type coercion is explicit, not implicit.

A7. Error handling coverage
    Every possible error path has a test.
    No bare try/catch with generic "something went wrong".
    Errors are logged with enough context to diagnose (request ID, user ID, operation, input summary - no PII).

### Section B — UI-COMPONENT only
Skip for PURE-LOGIC, API-SERVER, INFRA, DATA-LAYER.

B1. Loading state — user sees something while waiting (spinner, skeleton, progress bar, message), not blank screen
B2. Empty state — user sees a helpful message when there is no data (not an empty list/grid/table)
B3. Error state — user sees a plain-language message + recovery action (retry, go back, contact support)
B4. Offline state — user knows there is no network; app does not silently fail or show stale data as current
B5. Retry/no duplicate — user can retry failed actions; retrying does not submit twice (idempotency or UI lock)
B6. Accessibility — 
    - Screen reader labels (accessibilityLabel, aria-label) on all interactive elements
    - Touch targets ≥44pt (iOS) / 48dp (Android) / 44px (web)
    - Contrast meets WCAG 2.2 AA (4.5:1 for normal text, 3:1 for large text, 3:1 for UI components)
    - Reduced motion respected (prefers-reduced-motion, AccessibilityInfo.isReduceMotionEnabled)
    - Keyboard navigation works (Tab order logical, focus visible, Escape closes modals)
    - Form labels associated with inputs (for/htmlFor, accessibilityLabelledBy)
    - Error messages announced to screen readers (aria-live, accessibilityLiveRegion)
B7. Responsive — layout works at smallest supported width (320px mobile) and with 200% text scaling
B8. Navigation safety — in-flight requests cancelled on navigate away; no memory leaks from unmounted components
B9. Focus management — focus moves logically after actions (modal open → first input, modal close → triggering button)
B10. State persistence — form data not lost on accidental navigation or app background (warn before leaving or autosave)

### Section C — API-CLIENT only
Skip for PURE-LOGIC, UI-COMPONENT with no API calls, API-SERVER, INFRA, DATA-LAYER without external calls.

C1. Timeout — every API call has an explicit timeout defined and enforced (not infinite, typically 10-30s)
C2. Network drop — handled cleanly, no hanging promises or unhandled rejections
C3. 5xx server error — shown to user with retry option; full error logged separately, not shown to user
C4. 429 rate limit — handled separately from other errors, exponential backoff before retry (not immediate)
C5. Unexpected response shape — fails closed, never uses undefined/null as real data; schema validation on responses
C6. Duplicate submission — idempotency key, request deduplication, or UI lock prevents double submit
C7. Request lifecycle — in-flight requests tracked and cancellable on component unmount or route change
C8. Circuit breaker — after N consecutive failures, stop calling failing service temporarily (open circuit)
C9. Request logging — every API call logged with request ID, duration, status code, error (sanitized of credentials)
C10. Credentials safety — API keys/tokens never in URLs or logs; passed in headers with HTTPS only

### Section D — API-SERVER only
Skip for PURE-LOGIC, UI-COMPONENT, API-CLIENT, AUTH-FLOW without server, INFRA, DATA-LAYER.

D1. Rate limiting — requests per user/IP limited; abuse returns 429 with Retry-After header
D2. Request size limits — body size, header size, URL length capped; oversized requests rejected early
D3. CORS properly configured — allowed origins explicit, not wildcard in production; credentials handling correct
D4. Content-Type validation — request Content-Type checked; unexpected types rejected (not silently parsed)
D5. Response headers — security headers set (X-Content-Type-Options, X-Frame-Options, CSP where applicable)
D6. Error responses consistent — structured error format (problem+json or equivalent); no stack traces in production
D7. Health endpoints — /health (liveness), /ready (readiness) for orchestration; no auth required
D8. Request logging — every request logged with method, path, status, duration, user/tenant ID, request ID
D9. Graceful shutdown — in-flight requests complete before shutdown; new requests rejected during shutdown
D10. Idempotency — POST/PUT/PATCH endpoints support idempotency keys where duplicate submission is possible

### Section E — AUTH-FLOW only
Skip for PURE-LOGIC, UI-COMPONENT with no auth, API-CLIENT/SERVER with no auth, INFRA, DATA-LAYER.

E1. Expired token — redirects to login cleanly, no crash, no protected data visible after expiry
E2. Revoked session — detected on next request, not cached; local session cleared immediately
E3. No credential logging — no token/password/API key/secret in console logs, error messages, URLs,
    or storage outside approved secure stores (Keychain, SecureStore, Vault, HSM, encrypted at rest)
E4. Session restore after restart — valid session restored correctly; corrupt/partial state impossible
E5. Token refresh — happens silently before expiry when possible; user not asked to re-login unnecessarily
E6. Tenant/user isolation — one user cannot see or act on another user's data;
    isolation enforced at every service boundary (API, database query, file access), not just on initial login
E7. Password security — 
    - Passwords hashed with modern algorithm (bcrypt, scrypt, argon2) with high work factor
    - Never stored in plain text or reversibly encrypted
    - Password reset tokens single-use and time-limited
E8. MFA support — if applicable, second factor flow tested; fallback codes available; device trust managed
E9. Session fixation prevention — session ID regenerated after login; old session invalidated
E10. CSRF protection — state-changing requests protected (CSRF token, SameSite cookies, or custom header requirement)

### Section F — BACKGROUND only
Skip unless the feature runs outside the UI thread (workers, jobs, cron, queues).

F1. Bounded concurrency — maximum parallel workers/threads defined and enforced
F2. Explicit timeout — job cannot hang indefinitely; on timeout stops gracefully and reports failure
F3. Idempotent — running the same job twice produces the same result; no duplicate side effects (charges, emails, records)
F4. Retry with backoff — exponential backoff between retries; maximum retry count defined (typically 3-5)
F5. Durable state — job state persisted; app/server crash mid-job leaves no corrupt data; job resumable
F6. User isolation — job only processes data belonging to the user/tenant who triggered it; no cross-contamination
F7. Dead letter queue — jobs that fail after max retries go to DLQ for manual investigation; not silently dropped
F8. Job observability — job status queryable (queued, running, failed, completed); duration and error logged
F9. Poison message handling — malformed messages don't block queue; moved to DLQ after one failure
F10. Resource limits — memory, CPU, disk usage bounded; job killed if exceeds limits (not crash entire system)

### Section G — DATA-LAYER only
Skip for PURE-LOGIC, UI-COMPONENT, API-CLIENT without persistence, AUTH-FLOW, BACKGROUND without DB.

G1. Schema validation — data written matches schema; malformed data rejected at write time (not silently truncated)
G2. Transaction boundaries — related writes are atomic; partial writes impossible (use BEGIN/COMMIT, not auto-commit for multi-step)
G3. Referential integrity — foreign keys/references validated; orphaned records prevented; cascading deletes explicit
G4. Migration safety — 
    - Schema changes are reversible (down migration exists)
    - Migrations tested on copy of production data
    - Zero-downtime migrations (add column nullable first, backfill, make non-null in separate migration)
    - Rollback plan documented
G5. Query performance — 
    - Queries use indexes (EXPLAIN ANALYZE run on critical queries)
    - N+1 queries prevented (use JOIN, batch loading, or dataloader)
    - Pagination enforced on queries that can return >100 rows
    - Full table scans identified and justified or eliminated
G6. Data retention — 
    - PII/sensitive data has defined lifecycle and deletion policy
    - Soft deletes or hard deletes chosen deliberately
    - Retention policy documented and enforced (not "keep forever by default")
G7. Connection pooling — database connections pooled and reused; not opened/closed per request
G8. Deadlock handling — transactions kept short; deadlocks detected and retried (not hung forever)
G9. Data sanitization — user input sanitized before storage; SQL injection impossible (parameterized queries or ORM)
G10. Backup verification — if this feature changes critical data, backup/restore tested (not assumed working)

### Section H — REAL-TIME only
Skip unless feature uses websockets, SSE, long polling, or other persistent connections.

H1. Connection lifecycle — connection established, maintained, and closed cleanly; reconnection logic on disconnect
H2. Backpressure handling — slow clients don't block server; messages queued with limit or dropped if client too slow
H3. Heartbeat/keepalive — connection liveness checked; dead connections cleaned up (not leaked)
H4. Message ordering — if order matters, sequence numbers or other mechanism guarantees order
H5. Exactly-once delivery — if applicable, message deduplication prevents processing same message twice
H6. Authentication — connection authenticated before receiving sensitive data; auth checked per message if long-lived
H7. Rate limiting — messages per connection limited; abuse disconnects client (not crashes server)
H8. Graceful degradation — if real-time fails, fallback to polling or manual refresh available

### Section I — FILE-IO only
Skip unless feature reads/writes files, handles uploads/downloads.

I1. Path validation — file paths validated; directory traversal (../) impossible; paths not user-controlled without sanitization
I2. File size limits — max upload/download size enforced; oversized files rejected early (not after full read)
I3. MIME type validation — file type validated by content (magic bytes), not just extension; mismatch rejected
I4. Virus scanning — if accepting user uploads, files scanned before storage/processing; infected files quarantined
I5. Temporary file cleanup — temp files cleaned up after use or on error; not leaked to disk
I6. Atomic writes — files written atomically (write to temp, then rename); no partial writes on crash
I7. Permission checks — file access respects user permissions; one user can't read another's files
I8. Streaming for large files — large files streamed, not loaded entirely into memory

### Section J — INTEGRATION only
Skip unless feature integrates with third-party services (payment, email, SMS, analytics, etc).

J1. API key security — third-party API keys in secure storage, not code; rotatable without code change
J2. Webhook signature verification — incoming webhooks verified with signature; unsigned webhooks rejected
J3. Webhook replay protection — webhook replay attacks prevented (timestamp check, nonce tracking)
J4. Idempotency handling — third-party calls idempotent where possible; retries safe
J5. Failure isolation — third-party service failure doesn't crash main app; degraded mode or error shown to user
J6. Circuit breaker — repeated third-party failures open circuit; retries pause temporarily
J7. Timeout on third-party calls — calls to third-party services have timeout; not infinite wait
J8. Credentials in transit — API calls to third party use HTTPS; credentials never in URLs
J9. Data minimization — only necessary data sent to third party; PII minimized
J10. Vendor lock-in mitigation — integration abstracted; switching vendors doesn't require full rewrite

### Section K — Production level
Flag if this task affects one of these. Mark TRACKING if it does not.

K1. CI pipeline — lint + typecheck + tests run on every commit/PR; failures block merge; flaky tests fixed or removed
K2. Test coverage — 
    - Unit tests (pure logic): every function's input/output paths
    - Integration tests (modules together): API endpoints, database queries
    - E2E tests (critical user journeys): signup, login, core workflows
    - Property-based tests (if applicable): invariants hold for random inputs
    - Regression and load/performance tests as listed in the Production validation programme
K3. Performance — 
    - No blocking on main thread/event loop
    - Large lists virtualised (not rendering 1000+ items)
    - Pagination on large datasets (not loading 10k records)
    - Expensive operations cached or background
    - Performance budgets defined (page load <3s, API response <500ms)
K4. Security — 
    - No credentials in version control (.env.example only, not .env)
    - No production data in dev/test environments
    - Dependencies scanned for CVEs (npm audit, Snyk, Dependabot)
    - Security headers configured (CSP, HSTS, etc where applicable)
    - Input sanitization against XSS, SQL injection, command injection
K5. Observability — 
    - Structured logging at appropriate levels (ERROR for failures, INFO for significant events, DEBUG for details)
    - Errors tracked with context (request ID, user ID, operation, input summary - no PII)
    - Metrics for critical paths (request count, duration, error rate)
    - Distributed tracing if microservices (trace ID propagated across services)
    - Alerts defined for critical failures (not every error, only user-impacting)
K6. Rollback plan — 
    - Documented before any destructive change ships
    - Tested if data migration involved (run migration, verify, run rollback, verify)
    - Feature flags for risky changes (can disable without redeploy)
    - Database migrations reversible (or snapshot taken before irreversible migration)
K7. Documentation — 
    - Public API documented (OpenAPI/Swagger for REST, GraphQL schema for GraphQL)
    - Internal functions have doc comments explaining non-obvious behavior
    - Architecture decisions recorded (ADRs for significant choices)
    - Runbook for operations (how to deploy, rollback, debug common issues)
K8. Deployment safety — 
    - Deployed to staging before production
    - Smoke tests run after deployment (not just "it deployed")
    - Gradual rollout where possible (canary, blue-green, feature flag percentage)
    - Deployment can be stopped mid-rollout if issues detected
K9. Dependency management — 
    - Dependencies pinned to specific versions (not ^1.0.0, use 1.2.3)
    - Lockfiles committed (package-lock.json, yarn.lock, Pipfile.lock, go.sum)
    - Unused dependencies removed (not accumulating)
    - Major version upgrades tested (not auto-updated blindly)
K10. Configuration management — 
    - Config externalized (not hardcoded)
    - Secrets never in config files (use secret management system)
    - Config validated on startup (fail fast if misconfigured, not fail later)
    - Different configs for dev/staging/prod (not one config for all environments)

---

## Step 3 — Produce the audit report

Use this exact format:

TASK: [ID or description]
FEATURE TYPE: [all types that apply from Step 1]
SECTIONS RUN: [A always, plus B/C/D/E/F/G/H/I/J/K as applicable]

--- Section A: Feature-level (always) ---
A1. Input validation at runtime:  [status + evidence]
A2. Fail-closed:                  [status + evidence]
A3. Named constants:              [status + evidence]
A4. User-safe errors:             [status + evidence]
A5. Shortcuts documented:         [status + evidence]
A6. Boundary validation:          [status + evidence]
A7. Error handling coverage:      [status + evidence]

--- Section B: UI (if applicable) ---
B1.  Loading:       [status]    B2.  Empty:         [status]
B3.  Error:         [status]    B4.  Offline:       [status]
B5.  Retry/no-dupe: [status]    B6.  Accessibility: [status]
B7.  Responsive:    [status]    B8.  Nav safety:    [status]
B9.  Focus mgmt:    [status]    B10. State persist: [status]

--- Section C: API client (if applicable) ---
C1.  Timeout:       [status]    C2.  Network drop:  [status]
C3.  5xx:           [status]    C4.  429 backoff:   [status]
C5.  Unexp. shape:  [status]    C6.  No dupe sub:   [status]
C7.  Lifecycle:     [status]    C8.  Circuit break: [status]
C9.  Req logging:   [status]    C10. Cred safety:   [status]

--- Section D: API server (if applicable) ---
D1.  Rate limit:    [status]    D2.  Size limits:   [status]
D3.  CORS:          [status]    D4.  Content-Type:  [status]
D5.  Resp headers:  [status]    D6.  Error format:  [status]
D7.  Health:        [status]    D8.  Req logging:   [status]
D9.  Graceful shut: [status]    D10. Idempotency:   [status]

--- Section E: Auth flow (if applicable) ---
E1.  Expired token: [status]    E2.  Revoked sess:  [status]
E3.  No cred log:   [status]    E4.  Sess restore:  [status]
E5.  Token refresh: [status]    E6.  Tenant/user iso:[status]
E7.  Password sec:  [status]    E8.  MFA support:   [status]
E9.  Sess fixation: [status]    E10. CSRF:          [status]

--- Section F: Background job (if applicable) ---
F1.  Concurrency:   [status]    F2.  Timeout:       [status]
F3.  Idempotent:    [status]    F4.  Retry backoff: [status]
F5.  Durable state: [status]    F6.  User iso:      [status]
F7.  Dead letter:   [status]    F8.  Observability: [status]
F9.  Poison msg:    [status]    F10. Resource lim:  [status]

--- Section G: Data layer (if applicable) ---
G1.  Schema valid:  [status]    G2.  Transactions:  [status]
G3.  Referential:   [status]    G4.  Migrations:    [status]
G5.  Query perf:    [status]    G6.  Data retention:[status]
G7.  Conn pooling:  [status]    G8.  Deadlocks:     [status]
G9.  Sanitization:  [status]    G10. Backups:       [status]

--- Section H: Real-time (if applicable) ---
H1.  Conn lifecycle:[status]    H2.  Backpressure:  [status]
H3.  Heartbeat:     [status]    H4.  Msg ordering:  [status]
H5.  Exactly-once:  [status]    H6.  Authentication:[status]
H7.  Rate limiting: [status]    H8.  Graceful degr: [status]

--- Section I: File I/O (if applicable) ---
I1.  Path valid:    [status]    I2.  Size limits:   [status]
I3.  MIME valid:    [status]    I4.  Virus scan:    [status]
I5.  Temp cleanup:  [status]    I6.  Atomic writes: [status]
I7.  Permissions:   [status]    I8.  Streaming:     [status]

--- Section J: Integration (if applicable) ---
J1.  API key sec:   [status]    J2.  Webhook sig:   [status]
J3.  Replay protect:[status]    J4.  Idempotency:   [status]
J5.  Failure isolate:[status]   J6.  Circuit break: [status]
J7.  Timeout:       [status]    J8.  Cred in transit:[status]
J9.  Data minim:    [status]    J10. Lock-in mitig: [status]

--- Section K: Production (flag if affected) ---
K1.  CI:            [TRACKING/AFFECTED]
K2.  Test coverage: [TRACKING/AFFECTED]
K3.  Performance:   [TRACKING/AFFECTED]
K4.  Security:      [TRACKING/AFFECTED]
K5.  Observability: [TRACKING/AFFECTED]
K6.  Rollback:      [TRACKING/AFFECTED]
K7.  Documentation: [TRACKING/AFFECTED]
K8.  Deploy safety: [TRACKING/AFFECTED]
K9.  Dependencies:  [TRACKING/AFFECTED]
K10. Configuration: [TRACKING/AFFECTED]

BLOCKS (must fix before READY FOR REVIEW):
  [every OPEN item that is a blocker]

DEFERRED (acceptable now):
  [every DEFERRED item with milestone or trigger]

VERDICT: READY FOR REVIEW / BLOCKED

---

## Step 4 — After the audit

BLOCKED:
  List blocking items. Ask: "Fix now, or document as known
  gaps in the evidence file with an upgrade trigger?"
  Wait for the owner's answer. Do not decide alone.

READY FOR REVIEW:
  1. Add this audit output to the evidence file (location varies by project)
  2. Confirm branch is pushed (if using version control)
  3. Confirm evidence/documentation is committed
  4. Say: "Ready for review." (or project-specific phrase)

---

## Production validation programme — REQUIRED, runs as part of every /quality

Every category below is required for every task. For each one, give the
test names and the pasted output, or mark it N/A or DEFERRED with a reason.

  [ ] 1. Unit testing
         Test individual functions, calculations, validation rules and components.
         Every input/output path covered in isolation.

  [ ] 2. Integration testing
         Test mobile APIs, backend, database, authentication and synchronisation together.
         Modules tested across their real boundaries, not only with mocks.

  [ ] 3. Regression testing
         Ensure new changes do not break previously working features.
         Run the existing suite for every touched module and paste the totals
         before and after the change. A test that passed before and passes after
         is a regression check, labelled NO DEFECT REPRODUCED, never CLOSED.

  [ ] 4. Automated testing
         Run repeatable CI checks, API tests and UI workflows automatically.
         All pass in CI; none are flaky or manual-only.

  [ ] 5. Real-world scenario testing
         Test actual business journeys using synthetic records from the project
         domain (in this project: synthetic textile ERP records). At least one
         scenario per logical user path, including a failure and recovery in the middle.

  [ ] 6. Edge-case testing
         Test empty values, invalid inputs, duplicate requests, conflicts,
         interrupted networks and unusual conditions (null, boundary, wrong type,
         control characters, concurrent actions, app killed, expired credentials).

  [ ] 7. Load and performance testing
         Test concurrent users, API response times, database pressure and
         recovery under load. State the measured numbers and the budget they
         are compared against. Pure client logic with no load path: N/A with reason.

  [ ] 8. Non-functional testing
         Accessibility, privacy and security items have passing tests;
         results pasted verbatim in the evidence file.

If any category has zero tests, state why explicitly. Silence = gap.
A category with no pasted output counts as not done.

---

## Evidence file checklist — runs as part of every /quality

Reviewers often have no memory of previous sessions. The evidence must be self-contained.
Check that the evidence file contains all of:

  [ ] Task ID/description and one-paragraph summary
  [ ] Feature type classification
  [ ] Every file created or changed with the reason why
  [ ] Pre-build gap list (each marked CLOSED / OPEN / DEFERRED with justification)
  [ ] Full /quality audit output (this report)
  [ ] Verbatim command output — lint, typecheck, test runs
  [ ] What was not checked and why
  [ ] Shortcuts with upgrade triggers
  [ ] Branch name and base commit/version (if applicable)

Missing items → state which ones → do not mark READY FOR REVIEW
until every item is present.

---

## When /quality runs automatically

MEDIUM and HIGH weight tasks: run this audit automatically
at the end of the task, before writing the evidence file.

LOW weight tasks: run Section A + evidence checklist only.
These two are non-negotiable on every task regardless of weight.

---

**Adaptation notes:**
- Not every section applies to every feature — skip sections marked N/A
- Some items may be DEFERRED with explicit milestone — document this
- Production-level items (Section K) are often project-wide, not per-feature
- Ask owner where evidence files live if not obvious
- Ask owner for tech debt registry location if not documented

**Remember: This is not a suggestion. This is the standard. Every feature. Every time. Every project.**
