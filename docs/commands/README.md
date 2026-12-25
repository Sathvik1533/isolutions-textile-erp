# Privileged Commands

These commands are **mandatory engineering standards** with the same authority as security policies.

## /quality

**Purpose:** Production-grade feature audit checklist

**Authority:** Project owner + senior engineering review

**When it runs:**
- Automatically on MEDIUM/HIGH weight tasks (full audit)
- Automatically on LOW weight tasks (Section A + evidence checklist)
- On demand: `/quality [task]`
- Required before READY FOR REVIEW

**Consequence of skipping:** Feature rejected at review, work redone

**What it checks:**
- 11 sections (A-K): Feature-level, UI, API client, API server, Auth, Background, Data layer, Real-time, File I/O, Integration, Production
- ~100+ individual quality items
- Production validation programme (required, 8 categories): unit, integration, regression, automated, real-world scenario, edge-case, load and performance, non-functional
- Evidence file completeness

**Dynamic adaptation:**
- Sections run based on feature type classification (Step 1)
- Each item marked: COVERED / N/A / OPEN / DEFERRED
- Skip logic per section (e.g., skip UI section for pure logic)

See [quality.md](./quality.md) for the full specification.

---

## /explain

**Purpose:** Full deep-dive teaching format for any task, regardless of weight

**When to use:** When Sathvik wants to own and understand a piece deeply

**Format:**
1. BEFORE: Problem → Why → Concept → Approach → Alternative → Architecture
2. DURING: For each file — Importance, What it does, Data flow, What can go wrong, How we prevent it, Test cases
3. AFTER: What changed, How to run, Requirement covered, Actual results, What is incomplete
4. BREAK-AND-UNDERSTAND: Stop and wait for user to run and report
5. CHECK MY UNDERSTANDING: Three questions, wait for answers

**Waiting rules (strict):**
- At break: stop and wait for user report
- At questions: ask all three, then stop — no hints

**Teaching principles:**
- Simple, plain English
- One concept at a time
- Show, don't tell (real code, real output)
- Check understanding, don't assume

See [explain.md](./explain.md) for the full specification.

---

## Usage in this project

Both commands are stored in:
- **User-level:** `~/.kiro/steering/commands/` (applies to all projects for this user)
- **Project documentation:** `docs/commands/` (this repo, for reference and onboarding)

**For Claude/agents:** These commands are loaded via the system rules and are non-negotiable standards.

**For humans:** Read these when onboarding, reference when designing features, enforce during code review.

---

## Updates

Last updated: 2026-12-25

- `/quality` expanded to 11 sections, ~100+ items, fully dynamic
- `/quality` test checklist replaced by the Production validation programme (adds regression and load/performance testing)
- `/explain` aligned with teaching-mode.md, strict waiting rules
- Both marked MANDATORY with authority statement
