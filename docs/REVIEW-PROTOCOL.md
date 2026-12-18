# Independent review protocol (multi-agent)

Applies to Claude, Codex, Antigravity and any other assistant. Recorded 18 Dec 2026 at Sathvik's request so it survives context resets and agent switches. It extends [briefs/REVIEW-CHECKLIST.md](briefs/REVIEW-CHECKLIST.md) (the mechanical steps) and [CODE-REVIEW.md](CODE-REVIEW.md) (CodeRabbit). It does not replace the merge rule (DECISIONS #49) or the builder rules in [reports/README.md](reports/README.md).

## 1. Roles
| Agent | Owns | Reviewed by |
|---|---|---|
| Claude | Lead architecture, core engineering, integration, independent review, briefs, final reconciliation | Sathvik (merge approval) |
| Codex (lane B) | Backend, infrastructure, performance, reliability, assigned CX tasks | Claude |
| Antigravity (lane A) | Mobile frontend, UI/UX, React Native, Expo, cross-platform | Claude |
Lane file ownership and shared-file rules: [briefs/README.md](briefs/README.md). The reviewer is never the author of the unit under review.

## 2. Principles
1. **Repository truth, not reports.** Inspect the actual branch, commits, PR diff, dependencies, config, implementation and test evidence. A completion report, screenshot or test count is a claim, not evidence. Reconcile `git log`, `gh pr checks` and the diff before trusting any earlier agent report.
2. **Review against the contract:** PRD, [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md), accepted decisions, API contracts, security requirements, NFRs and the task's acceptance criteria.
3. **Proportionate to risk** (section 9). Do not repeat architecture planning for every task.
4. **Say what was verified how.** Every verdict separates *visually verified* (rendered screen inspected), *run* (command executed, output seen), *CI* (check on the latest head SHA) and *code-only read*. Anything not done is `NOT RUN`.
5. **No merge without Sathvik's approval** where DECISIONS #49 requires it. Review the latest commit, not an earlier one.

## 3. Mobile frontend gates (Antigravity work, e.g. T03P)
Verify, and mark each as visual / run / CI / code-only:
- Rendered UI matches the approved design direction (DESIGN-SYSTEM.md login spec); original, professional Textile ERP branding. Palette is candidate-only until O06 is approved.
- Light, dark and system appearance; responsive across small phone, large phone and tablet widths.
- Android compatibility, and iOS risks named even if not testable (safe areas, keyboard, haptics, fonts, permissions).
- Keyboard handling, safe areas, password visibility toggle, focus order.
- Loading, validation, error, offline and poor-network states (all required by AGENTS.md).
- Accessibility: labels, contrast (WCAG 2.2 AA), touch targets at least 44pt / 48dp, reduced motion, dynamic type.
- Reusable components, tokens centralised in one place, no per-screen colour or spacing literals.
- Platform-specific code isolated behind an adapter; no Android-only dependency without a recorded reason.
- No unnecessary dependency or abstraction (check `package.json` diff, bundle impact, licence, Expo SDK compatibility).
- No hardcoded tenant id, company name, API endpoint or secret.
- Tokens in secure storage only, correct refresh/logout/revocation handling, no token in logs or error text.
- Auth integration follows the contract in [AUTH-ARCHITECTURE.md](AUTH-ARCHITECTURE.md) and the OpenAPI/DTO package; errors mapped by problem+json `code`.
- No excess re-renders, no redundant network calls, no unbounded lists or memory growth.
Take real screenshots (see [MOBILE-ENGINEERING.md](MOBILE-ENGINEERING.md), `/mobile-preview`) wherever possible. A code-only review must say it is code-only.

## 4. Architecture and extensibility gates
The mobile app must stay developable before the Desktop ERP exists. The real ERP business schema is not available. Verify the change preserves:
- Typed, stable API contracts; realistic **synthetic** fixtures where needed (marked TEMP).
- Separation of UI, application state, business logic and networking.
- Metadata-driven dynamic reporting (no hardcoded textile screens; DECISIONS on Mama's clarification).
- Dynamic Company, Branch, Outlet and Financial Year context, server-validated.
- Multi-tenant isolation (tenant derived server-side, never trusted from the client).
- Android-first but genuinely cross-platform; backward-compatible app updates; future Desktop ERP sync compatibility.
**Reject:** direct database access from mobile, speculative production schema mappings, Android-only dependencies without justification.

## 5. Code quality and testing gates
Re-run, on the exact head SHA, whatever applies: unit, integration and component tests, type check, lint and format, dependency audit, secret scan (Gitleaks), actionlint, image scan (Trivy), and read the CI result. Device or emulator evidence where the change is user-facing.
- **Judge test quality, not count.** Each new safety or behaviour test must fail when the behaviour is broken: revert or mutate the fix and show the failure (REVIEW-CHECKLIST step 6).
- **Reject:** weakened assertions, edited expectations to match new output, silent `except`/empty `catch`, unjustified `skip`/`xfail`, disabled security checks, broad scanner exclusions, a check that can pass without running.
- Builders must not edit a test that Claude wrote; a failing test is a spec, not an obstacle.

## 6. Findings, severity and verdict
Severity: **Critical** (security, data leak, data loss, cross-tenant), **High** (wrong behaviour on a main path, broken contract), **Medium** (robustness, accessibility, maintainability with real cost), **Low** (polish).

Each finding states:
1. File and line (`path:line`).
2. What is wrong.
3. Why it matters.
4. Real-world client impact (a textile-business example, plain English).
5. Recommended correction.
6. Required regression test.
7. Blocks acceptance: yes or no (Critical and High always block).

Verdict (one per unit, written in the builder's report section and the PR):
| Verdict | Meaning |
|---|---|
| ACCEPTED | All gates met, CI green on the latest head, evidence recorded |
| CHANGES REQUIRED | Blocking findings exist; builder fixes and returns for re-review |
| BLOCKED BY DEPENDENCY | Cannot be judged until another task, decision or input lands (name it) |
| NEEDS PRODUCT DECISION | A business rule, colour, template or permission choice is Sathvik's or Mama's (ask in Hinglish) |
(Older checklist wording maps as: ACCEPT = ACCEPTED, ACCEPT WITH FIXES = CHANGES REQUIRED, REJECT = CHANGES REQUIRED with a Critical finding.)

## 7. Correction workflow
1. **Return corrections to the responsible agent.** Do not silently rewrite its work. List numbered findings in its report section (or the PR) with the failing case and the required regression test.
2. Claude may push a **small, recorded** fix to the builder's branch (new commit, never force-push, noted in the report) when the fix is trivial or the builder's usage is exhausted. Anything larger goes back.
3. Re-review the corrected diff only (what changed since the reviewed SHA), then verify CI on the **latest** commit.
4. Only after ACCEPTED: update HANDOFF, PROGRESS, TECH-DEBT; mark the report section `ACCEPTED` (builders must not).

## 8. Reviewing Codex (CX2b, CX5, CX6 and later tasks)
- **Measurements:** reproducible command, environment (CPU, RAM, Docker limits, dataset size, row counts), repeat count and spread, and the exact SHA. A single run is an anecdote.
- **Synthetic is not production.** Numbers from the 1M-row synthetic seed or a laptop are *development evidence only*; never accept them as proof of production performance, and never let a doc say "production ready".
- **Resource limits** set explicitly (memory, connections, timeouts, worker concurrency) and shown to hold under the stated load; the 15-tenant connection budget is checked against the pooler decision.
- **Tenant isolation:** a test that tries to read another tenant's data and must fail; tenant context re-validated inside every job.
- **Concurrency and failure:** two concurrent runs, crash mid-way, dependency down, partial state, disk full, retry duplicates; each covered by a test or marked NOT COVERED with a reason.
- **Security boundaries:** no secret in logs, no default instead of a required value, no test knob reachable in production, no raw generated SQL.
- Regression tests reviewable in the PR, with the failing control shown.

## 9. Review time boxes (planning targets, not deadlines; Critical findings are resolved however long it takes)
| Work | Time box |
|---|---|
| Small documentation change | 5–10 min |
| Small UI component | 10–20 min |
| Complete login UI | 20–40 min |
| Authentication or tenant-isolation change | 30–60 min or more |
| Database performance or security change | Evidence-dependent |
Claude's usage is limited: verify rather than re-derive, one full pass per unit, no overlapping reviewers (AGENTS.md "Implementation efficiency").

## 10. Continuity: where each fact lives
Memory plugins (Claude-Mem, Graphify) are hints only. Git, these documents and CI on the latest SHA are authoritative.
| File | Responsibility |
|---|---|
| [AGENTS.md](../AGENTS.md) | Portable rules for every agent |
| [CLAUDE.md](../CLAUDE.md) | Claude-specific entry point and leadership/review role |
| [TASKS.md](TASKS.md) | Task assignments, lanes and dependencies |
| [HANDOFF.md](../HANDOFF.md) | Current checkpoint and exact next action |
| [DECISIONS.md](DECISIONS.md) | Approved decisions only |
| [PROGRESS.md](PROGRESS.md) | Verified completion and per-task evidence |
| [TECH-DEBT.md](TECH-DEBT.md) | Open shortcuts and engineering risks |
| [LEARNING.md](LEARNING.md) | Sathvik's technical learning |
| [reports/CODEX.md](reports/CODEX.md), [reports/ANTIGRAVITY.md](reports/ANTIGRAVITY.md) | Builder evidence, one file per lane |
Every handoff records: current task, branch, commit SHA, changed files, actual test evidence (or NOT RUN), open risks, dependencies, and the exact next action. Parallelise independent work with explicit file ownership; give dependency-ready tasks to an idle agent; never duplicate an implementation another lane owns.

## 11. Budget
The initial cloud budget is INR 5,000. Review never provisions or buys anything. Any spend (R2, VM, domain, paid CodeRabbit agent credits) stops at "ask Sathvik" under the existing approval rules (DECISIONS #48, #49, #51).
