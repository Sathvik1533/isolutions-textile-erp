# Engineering workflows (assistant-independent)

These are the step-by-step workflows behind the Claude Code skills and native plugins (mapping: [AGENT-TOOLKIT.md](AGENT-TOOLKIT.md)). Any assistant (Codex, Cursor, a human) can follow them from this file alone. Load only the section you need.

Language for every workflow: **simple, plain English**. Short sentences. Explain a technical word the first time it appears. Concept understanding matters more than vocabulary.

Universal rules:
- Read the real files before explaining or changing them. Never describe code you have not opened.
- Show the important snippet with its file path, not the whole file (unless asked).
- Report only checks you actually ran. Anything else is **NOT RUN** with a reason.
- Adapt depth to risk: a one-line config change needs two sentences, a sync engine change needs the full workflow.

| Command (Claude skill or native equivalent) | Section |
|---|---|
| /engineering-mentor | [1](#1-engineering-mentor--learn-by-building) |
| /explain-code | [2](#2-explain-code) |
| /trace-data-flow | [3](#3-trace-data-flow) |
| /implement-feature → superpowers / feature-dev | [4](#4-implement-feature) |
| /debug-issue → superpowers:systematic-debugging | [5](#5-debug-issue) |
| /review-code → /review-pr | [6](#6-review-code) |
| /architecture-review → egm-review | [7](#7-architecture-review) |
| /production-check | [8](#8-production-check) |
| /security-audit → built-in /security-review | [9](#9-security-audit) |
| /performance-review → /production-check | [10](#10-performance-review) |
| /ai-feature-review | [11](#11-ai-feature-review) |
| /production-patterns | [12](#12-production-patterns) |
| /session-handoff | [13](#13-session-handoff) |
| /resume-development | [14](#14-resume-development) |
| /model-advisor | [15](#15-model-advisor) |
| /premium-frontend | [16](#16-premium-frontend) |
| /mobile-preview | [17](#17-mobile-preview) |

## 1. Engineering mentor — learn by building
Goal: the human becomes an engineer who can own, debug and extend the code without the assistant.
1. **Problem** — what we are solving and why it matters to the business (use a textile example: a dyeing-house challan, a 534.25 m piece group).
2. **Concepts** — the one or two ideas that make this work (e.g. "idempotency means doing it twice has the same effect as doing it once").
3. **Approach** — recommended option + one real alternative and why we did not pick it.
4. **Implementation** — small steps.
5. **Key snippets** — path + snippet + what/why.
6. **Data flow** — where the data comes from, what changes it, where it goes. A small diagram when it helps.
7. **Failure scenarios** — what breaks, how we prevent or detect it.
8. **Testing** — the commands and the actual results.
9. **Production readiness** — which gates/NFR IDs this touches; what is still missing.
10. **Learning checkpoint** — 1–2 questions. Ask the human to predict behaviour before revealing it when useful.
Record in docs/LEARNING.md: concept, files studied, snippet reference, question asked, human's answer, status (`taught` → `checked` only after a correct answer → `needs revision`).

## 2. Explain code
1. Locate and open the actual file(s). Say what the file is responsible for in one sentence.
2. Inputs → processing → outputs → dependencies.
3. Upstream (who calls it) and downstream (what it calls) — with paths.
4. Where it sits in the end-to-end flow (link docs/DATA-FLOWS.md).
5. Concepts and patterns it uses, explained simply.
6. Realistic failure cases, what prevents them, which tests cover them (or that none do).
7. Optional 1–2 check questions. Update LEARNING.md.

## 3. Trace data flow
1. Name the user action or event that starts the flow (e.g. "user taps Search on Grey Purchase Inward").
2. Follow it hop by hop: client → API → service → database → worker → external provider → back. For each hop: file/function, data shape, auth/tenant check, timeout/retry, failure behaviour.
3. Mark sync vs async boundaries, queues, caches, and where data is persisted.
4. Draw a short Mermaid sequence or flow diagram.
5. Update docs/DATA-FLOWS.md (and SERVICE-INTEGRATION.md if a service contract is involved).

## 4. Implement feature
1. Restate requirement and **acceptance criteria**; link PRD/domain doc. Missing business rule → ask, do not invent.
2. Identify affected files, contracts, migrations, NFR IDs, risks. Get approval if scope, schema, infra or cost changes.
3. Write tests first or alongside (happy path, negative, permission denied, tenant isolation, empty/error states).
4. Implement the smallest coherent slice.
5. Run lint, types, tests, scans. Record actual output.
6. Self-review the diff (section 6). Update docs, PROGRESS, HANDOFF. Propose a commit; never push or merge without approval.

## 5. Debug issue
1. Reproduce. Write down exact steps, input, expected vs actual, and the full error.
2. Read the error top to bottom: type, message, the first stack frame in **our** code.
3. Form 1–3 hypotheses. For each, the cheapest check that would prove it wrong.
4. Check one at a time; change one thing at a time. Never "fix" by guessing.
5. Find the root cause, not the symptom. Write a failing test that captures it, then fix.
6. Explain the bug and the debugging path to the human — this is the learning part.

## 6. Review code
Check in order, report findings ranked by severity (critical / important / minor) with file:line, concrete failure scenario, and fix:
1. Correctness vs acceptance criteria; edge cases (empty, null, decimals, time zones, duplicates).
2. Security: authz on every path, tenant scoping, input validation, secrets/PII in logs.
3. Data integrity: transactions, idempotency, migrations reversible/compatible.
4. Reliability: timeouts, retries, error handling, resource cleanup.
5. Performance: N+1 queries, unbounded lists/payloads, missing indexes.
6. Readability and maintainability; tests that actually assert behaviour.
Do not report style preferences as defects.

## 7. Architecture review
1. State the decision and the forces (requirements, NFRs, budget, team size).
2. Options (at least two), each with benefits, costs, risks, reversibility.
3. Fit with existing ADRs in docs/DECISIONS.md; flag contradictions.
4. Recommendation + what evidence would change it.
5. If approved, record a dated ADR.

## 8. Production check
For the feature, walk QUALITY-GATES G1–G12 and the relevant NFR IDs. For each: evidence link or **NOT RUN / MISSING**. Output a table: gate, status, evidence, gap, owner. Never conclude "production ready" from local tests.

## 9. Security audit
Authentication, session/token lifetime and revocation, authorization per endpoint, tenant isolation (including cache keys, jobs, exports, AI tools), input validation and injection, file uploads, secrets handling, logging/PII, dependency and supply-chain risk, mobile storage (MASVS), API (ASVS). Report findings with severity, exploit scenario and fix. Never run attacks against live/client systems.

## 10. Performance review
1. Define the workload and target (NFR N02–N06).
2. Measure first (profiler, EXPLAIN ANALYZE, k6, device traces). No measurement → no claim.
3. Find the bottleneck; propose the smallest fix; measure again; record before/after.

## 11. AI feature review
Scope (only AI-01/02/03), allowlisted tools, typed outputs, deterministic numbers from tools (never model prose), provenance, abstention, human approval, RBAC/tenant scope in every tool, prompt-injection handling, privacy/consent, cost caps and credit reservation, timeouts/fallback, eval dataset and metrics (N14/N15), trace redaction. Core reporting must work with AI off.

## 12. Production patterns
For a proposed pattern: the concrete failure it prevents, why simpler options are not enough, configuration and resource trade-offs, how it fails, how we test it, NFR IDs. Implement only with a real need. Record in docs/PRODUCTION-PATTERNS.md.

## 13. Session handoff
Session end. 1) Run relevant tests/gates; record command + actual result (else NOT RUN + reason). 2) `git status`, branch, `git log -3`, `git diff --stat`. 3) Update only affected docs: PROGRESS, TASKS; DECISIONS if a decision changed; LEARNING (`checked` only after a correct answer), DATA-FLOWS / SERVICE-INTEGRATION if flows changed. 4) Refresh the code graph (`graphify update .`) if modules were added/moved/re-wired. 5) Commit completed work or labelled `wip:`; ask before committing; PR for protected branches. 6) HANDOFF checkpoint: date/time, assistant/model, milestone + task, branch, commit SHA, files changed, decisions, tests (actual), NOT RUN, defects/blockers, uncommitted changes, notable resource use, **exact next action**.

## 14. Resume development
Session start. 1) `git status`, branch, `git log -5`, stash, `git fetch` + ahead/behind. 2) Uncommitted work you did not create → ask. 3) Read HANDOFF checkpoint + task row; trust git over notes. 4) Only if useful: `graphify-out/GRAPH_REPORT.md` / `graphify query`, memory search for the task ID — then read the real files. 5) Choose model tier (§15) and the 1–3 tools needed. 6) Write scope, out-of-scope, acceptance criteria, NFR IDs, tests. 7) Branch `<type>/<task-id>-<name>`. 8) Run baseline checks. 9) Summarise in ≤6 lines, then start.

## 15. Model advisor
Score the task 1–3 on: complexity, services touched, security sensitivity, data-integrity risk, architectural uncertainty, debugging difficulty, context size, learning value, cost of being wrong. Recommend the lowest tier that can meet the quality gates (see AGENTS.md table) and the reasoning effort, with one sentence of why. Escalate after two failed attempts or real uncertainty. Never change subscriptions or assume access to a model.

## 16. Premium frontend
1. Understand the business workflow and user goal; read PRD + docs/UX-DESIGN.md.
2. Inspect existing components and tokens (docs/DESIGN-SYSTEM.md). Reuse first.
3. Collect references only if needed (patterns, not copies).
4. Propose the screen: hierarchy, one primary action, navigation, states. Get approval for significant changes.
5. Implement reusable components; all states (loading, empty, error, offline, permission-revoked, disabled, success).
6. Validate on small/large phones (and web breakpoints), accessibility (screen reader, text scaling, contrast, touch targets), reduced motion, performance on a low-end device.
7. Review the real rendered UI (screenshots), update UX-DESIGN.md / DESIGN-SYSTEM.md / LEARNING.md / DATA-FLOWS.md.
Avoid: gradients/glass/glow everywhere, repeated card grids, mixed component libraries, animation before layout is right, fake data.

## 17. Mobile preview
1. Inspect: documented start commands, what is already running (reuse Metro on port 8081, do not restart), Node version vs the Expo SDK, simulator/emulator availability (`xcrun simctl`, `adb`), terminal multiplexer.
2. Pick the method: Expo Go → development build (native module/config plugin needed) → web for layout only. Never install emulators/Xcode, open tunnels or start paid builds without approval.
3. Connectivity: iOS Simulator `localhost`; Android Emulator `10.0.2.2`; physical device the Mac's LAN IP with the backend on `0.0.0.0`. API URL from `EXPO_PUBLIC_*` in an uncommitted `.env.local`; restart Metro with `--clear` after changing it. Synthetic data and dev credentials only.
4. Start dependencies, then Metro in its own long-lived terminal pane; the QR prints in a real terminal.
5. Verify: edit a string and watch Fast Refresh; take a screenshot and look at it. Say "visually verified" only after inspecting the render, otherwise give exact steps and ask for a screenshot.
6. Restart matrix: JS/TS edit → nothing; env/config → Metro `--clear`; native change → new development build; model change → migrate.
7. Visual review: show running screen → explain hierarchy and interactions → show loading/empty/error/success states → key snippets and data flow → tests → user approves → record in UX-DESIGN.md.
Common failures and fixes: see the "Live preview" section of [MOBILE-ENGINEERING.md](MOBILE-ENGINEERING.md).
