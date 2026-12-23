# Claude Review File

**Purpose:** Single entry point for Claude to review all Kiro work.
Read this file first. It gives you the complete picture in one pass.
Go to the linked evidence file only when you need detail on a specific task.

**Updated by:** Kiro after every completed task — automatically, as the last
commit of every task. If this file is stale, check the branch list.

**How to review:** Read the status table → check any IMPLEMENTED tasks →
read their evidence file → record your verdict in the Verdicts section.

---

## Quick reference

| Item | Value |
|---|---|
| Repo | https://github.com/Sathvik1533/isolutions-textile-erp |
| Agent standards | https://github.com/Sathvik1533/agentkit (MIT) |
| Quality command | `docs/agent-standards/QUALITY_COMMAND.md` |
| Evidence files | `docs/handoff/evidence/<ID>.md` |
| Task queue | `docs/handoff/KIRO_MILESTONE_QUEUE.md` |
| Decisions register | `docs/handoff/OPEN_OWNER_DECISIONS_REGISTER.md` |

---

## Planning note for Claude — agent switch and owner instructions

**Date:** 23 Dec 2026
**Decision:** Switched from open-source models to Kiro for K1–K9.

**Owner instruction (explicit):** All infrastructure changes — AGENTS.md,
CLAUDE.md, CLAUDE_REVIEW.md, docs/agent-standards/, agentkit repo,
slash commands, steering files — were done under explicit owner instruction.
Kiro did not act unilaterally. The owner directed every standards change.
These changes are on branch kiro/agent-standards-setup, pending owner
approval before merge.

**K1 review history:**
K1 went through two full Claude review cycles before meeting the bar.
That iteration is the process working correctly.
Final state: 68/68 tests passing on Node 24, lint clean, typecheck clean.
All gaps from both reviews are closed with named tests.

**Standards raised after Claude's K1 reviews (now in KIRO_START.md 4a):**
1. Only touch files named in the task
2. Never touch CLAUDE.md, AGENTS.md, agent-standards without owner approval
3. No home-directory paths in evidence files
4. A gap is CLOSED only when a named test proves it

These rules apply to K2 onwards.

**No action needed from Claude now.**
This note is for context when Claude opens this file after its reset.

**No action needed from Claude now.**
This note is for context when Claude opens this file after its reset.

### BLA (Blind LLM Agents) — noted for Claude, decision deferred

**Repo:** https://github.com/qybaihe/bla

**What it is:** A build-hardening tool that makes compiled output harder
for AI reverse-engineering agents to analyse. It injects decoys and
obfuscates logic paths in JS bundles, WASM, SQLite, Python bytecode,
and other build artifacts shipped to user-controlled devices.

**Current decision:** not used. Deferred until first production release.

**Reasoning recorded for Claude:**
- Mobile app business logic (K1–K9) is not competitively sensitive
  at this stage — no proprietary AI logic ships to the device yet
- Valuable logic (credit reservation, tenant isolation, AI gateway)
  lives on the backend server, which BLA does not cover
- Adding a hardening step during active development adds CI friction
  before the foundation is stable
- React Native bundle hardening requires device testing of the
  hardened output before every release — not viable mid-development

**When Claude should revisit this:**
Before the first public release, if the mobile app ships proprietary
AI prompt templates, custom scoring logic, or business-specific AI
workflows that would be valuable to a competitor. At that point,
BLA on the JS bundle as a release pipeline step is worth evaluating.

**Claude action required:** none now. Flag this note when reviewing
release readiness at K9 or later.

---

## Task status table

Kiro updates this table at the end of every task.
Claude adds its verdict in the Verdict column after review.

### Kiro tasks (K1–K9)

| ID | Task | Branch | Base commit | Status | Evidence | Verdict |
|---|---|---|---|---|---|---|
| K1 | Share options logic — pure function, WhatsApp and email | `kiro/K1-share-options` | `a3cd11d` | IMPLEMENTED | [K1.md](docs/handoff/evidence/K1.md) | PENDING CLAUDE REVIEW |
| K2 | Export job states and poll schedule — pure | — | — | PLANNED | — | — |
| K3 | AI question check — pure, no credits, no network | — | — | PLANNED | — | — |
| K4 | Feedback message validation — pure, no sending | — | — | PLANNED | — | — |
| K5 | Share panel — presentational, after K1 merged | — | — | BLOCKED (needs K1 merged) | — | — |
| K6 | Chart frame with synthetic sample data | — | — | PLANNED | — | — |
| K7 | Favourites and preferences — in-memory only | — | — | PLANNED | — | — |
| K8 | Edge-case test hardening for K1–K7 | — | — | BLOCKED (needs K1–K7) | — | — |
| K9 | Evidence documentation for all tasks | — | — | BLOCKED (needs K1–K8) | — | — |

### Claude-only tasks (C1–C8)

| ID | Task | Gate | Status | Notes |
|---|---|---|---|---|
| C1 | Device sessions in auth service | G-D7 CLOSED | WAITING | Needs owner contract approval |
| C2 | Credit balance and AI task clients | G-WALLET CLOSED | WAITING | Needs PR #77 rebase + tenancy.py review |
| C3 | Export client and endpoints | G-D7 + D5 CLOSED | WAITING | Needs D2 packages, D5 storage |
| C4 | Offline sync and outbox | G-D13 CLOSED | WAITING | Needs D13 decision (WatermelonDB vs expo-sqlite) |
| C5 | Live backend integration | G-MERGE CLOSED | WAITING | Needs reports stack merged (D4) |
| C6 | Privacy screen wiring | G-D7 + D2 CLOSED | WAITING | Needs D2 package approval + real device |
| C7 | Capture review pipeline | G-D7 CLOSED | WAITING | Needs D1 done + D7 contract fields |
| C8 | Final review of all Kiro tasks | K1–K9 complete | WAITING | Claude's job — runs after K9 |

---

## K1 — detail for Claude review

**Task:** Share options logic (MOB-A3)
**Feature type:** PURE-LOGIC
**Branch:** `kiro/K1-share-options`
**Base:** `a3cd11d` (origin/agent/antigravity-implementation)
**Evidence:** [docs/handoff/evidence/K1.md](docs/handoff/evidence/K1.md)

### What was built
A single pure function `buildShareOptions(title, url, channel)` in
`apps/mobile/src/share/shareOptions.ts`. Returns a discriminated union:
`{ ok: true, payload: { message, subject } }` or `{ ok: false, error: string }`.
Accepts `unknown` inputs — runtime typeof checks protect against JS bridge
passing wrong types at runtime (TypeScript types disappear at runtime).
Supports `'whatsapp'` and `'email'` channels only.

### Files created
| File | Purpose |
|---|---|
| `apps/mobile/src/share/shareOptions.ts` | Pure function + exported constants |
| `apps/mobile/__tests__/shareOptions.test.ts` | 44 tests — all paths, boundaries, injection cases, source safety scan |
| `docs/handoff/evidence/K1.md` | Full evidence file |

### NFR verdict (from /quality K1)
- Section A (feature-level): all COVERED
- Sections B–E: N/A — pure function, no UI, no network, no auth, no background job
- Section F: TRACKING (no CI changes)
- BLOCKS: none
- DEFERRED: 4 items (length limits, subject prefix, message format — all pending owner Q1–Q5)

### Test results
44 passed, 0 failed — lint clean, typecheck clean.

### Open decisions for Claude
None blocking this task. The 4 deferred items (Q1–Q5) are business rules
the owner has not yet confirmed. They do not affect correctness — they
affect the exact text in the share message. Claude does not need to
resolve them; flag them as acknowledged in the verdict.

### What else changed in this session (not part of K1 code)
Agent standards infrastructure was set up during this session:
- `https://github.com/Sathvik1533/agentkit` — MIT licensed, public
- Kiro skills registered: `~/.agents/skills/explain/` and `~/.agents/skills/quality/`
- `AGENTS.md` and `CLAUDE.md` updated with agent standards reference
- `docs/agent-standards/` created with quality command and reusable prompt

None of this affects K1's implementation or tests.

---

## Open owner decisions

These decisions block specific tasks. Owner must answer before the task starts.

| ID | Question | Blocks | Status |
|---|---|---|---|
| D7 | Approve full contract set (sessions, AI results, errors, uploads, exports, sync) | C1, A1, A3, S2 | OPEN |
| D13 | Offline database: WatermelonDB or expo-sqlite? | S1, C4 | OPEN |
| Q1 | Message format for share — just `title\nurl` or additional text? | K1 (minor follow-up) | OPEN |
| Q2 | Email subject prefix — `"Report: "` or something else? | K1 (minor follow-up) | OPEN |
| Q3 | Maximum report title length in the system? | K1 (shortcut) | OPEN |
| Q4 | Maximum report URL length? | K1 (shortcut) | OPEN |
| Q5 | Are any report URLs served over `http://` (non-TLS) in development? | K1 (shortcut) | OPEN |

---

## Claude verdicts

Claude fills this section after reviewing each task.
Owner reads this section to decide whether to merge.

| ID | Reviewed SHA | Verdict | Blocking findings | Reviewer notes |
|---|---|---|---|---|
| K1 | — | PENDING | — | — |

---

## How Kiro updates this file

At the end of every task, before the final commit, Kiro:

1. Updates the task row in the status table:
   - Sets Status to `IMPLEMENTED`
   - Fills in Branch and Base commit
   - Links the evidence file

2. Adds a detail section for the task (same format as the K1 section above):
   - What was built (one paragraph)
   - Files created/changed
   - NFR verdict summary
   - Test results (numbers only — full output is in the evidence file)
   - Open decisions for Claude (if any)

3. Updates the Open owner decisions table if new questions arose.

4. Commits: `docs: update CLAUDE_REVIEW.md for <task ID>`

Claude never needs to ask "what did Kiro do?" — the answer is always here.
