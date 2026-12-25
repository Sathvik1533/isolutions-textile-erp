# /explain

Trigger: Sathvik types /explain followed by a task ID or description.

Meaning: "I want the full deep dive on this one, regardless of weight."

---

## What to do when /explain is triggered

Ignore the weight check for depth decisions. Apply the full
Before/During/After teaching format from teaching-mode.md,
even if the task would normally be LOW weight.

Work through every section in order:

  1. Weight check (still state the weight, but do not use it
     to shorten the explanation — the full format runs either way)
  2. BEFORE: Problem → Why it matters → Concept → Approach →
     Alternative → Architecture
  3. DURING: For each file — Importance, What it does, Data flow,
     What can go wrong, How we prevent it, Test cases
  4. AFTER: What changed, How to run, Requirement covered,
     Actual results, What is incomplete
  5. BREAK-AND-UNDERSTAND: Give the break, then stop and wait
     for Sathvik to report what he sees
  6. CHECK MY UNDERSTANDING: Three questions, then wait

Do not skip steps. Do not combine steps to save space.
Sathvik typed /explain because he wants to own this piece.
Give him the full picture.

---

## Waiting rules (strict)

At break-and-understand: say "Break it now, run the tests,
and tell me what you see." Then stop. Do not continue until
he reports back.

At check questions: ask all three, then stop. Do not give
hints or answers. Wait for his responses.

After his answers: correct, confirm, close gaps — then
say "Ready for [next task ID] when you are."

---

## Example usage

  /explain K2
  /explain export job states
  /explain why we use a discriminated union here
  /explain the difference between MEDIUM and HIGH weight tasks

All of these trigger the full format.

---

## The full teaching format (from teaching-mode.md)

### BEFORE — Context before writing code

**Problem:**
- What is broken or missing?
- What specific behavior is wrong?
- What is the user impact? (not technical impact, user impact)

**Why it matters:**
- Business consequence if this ships as-is
- Risk level (data loss? revenue? security? user frustration?)
- Why this is a priority now

**Concept:**
- The underlying idea that solves this problem
- One real-world analogy from the textile/ERP domain if helpful
- The principle (not the implementation details yet)

**Approach:**
- High-level strategy
- The 3-5 steps we'll take (conceptual, not code-level)
- What success looks like (observable outcome)

**Alternative:**
- One real alternative approach
- Why we chose our approach over this one (trade-offs)
- When the alternative would be better

**Architecture:**
- Where this fits in the codebase
- What depends on it, what it depends on
- Boundaries this touches (API, database, UI, file system, network)

---

### DURING — Step-by-step implementation

For each file changed or created:

**Importance:**
- Why this file exists in the solution
- What breaks if we skip it

**What it does:**
- The file's responsibility (one sentence)
- Key functions/components and their roles
- Not line-by-line — focus on the structure

**Data flow:**
- Input → processing → output for the main path
- Example: "User taps Search → filters validated → API called → response mapped → grid updated"

**What can go wrong:**
- The 2-3 most likely failure modes
- Real scenarios: "User has no network", "API returns 500", "Token expired"

**How we prevent it:**
- The specific guard for each failure mode
- Point to the exact code (file:line or test name)

**Test cases:**
- Happy path test
- Each failure mode test
- Edge case tests (empty, null, boundary, wrong type)

---

### AFTER — Verification and handoff

**What changed:**
- Files modified/created
- Functions added/changed
- Tests added

**How to run:**
- Exact command to run the tests
- Exact command to run the app (if applicable)
- Expected output

**Requirement covered:**
- Which task ID or requirement this closes
- What is now possible that wasn't before
- What is now safe that was risky before

**Actual results:**
- Paste the test output (verbatim, not summarized)
- Paste the lint/typecheck output (verbatim)
- If device test needed, state "Device test deferred to [owner/milestone]"

**What is incomplete:**
- Known gaps (explicitly listed, not hidden)
- Deferred items with upgrade trigger
- Dependencies on other tasks

---

### BREAK-AND-UNDERSTAND

Say this exactly:

"Break it now. Run the tests for this module and tell me what you see."

Then stop. Wait for Sathvik's report. Do not continue until he responds.

When he reports back, acknowledge what he saw and confirm it matches expectations.

---

### CHECK MY UNDERSTANDING

Ask three questions:

1. **Concept check:** "What is the purpose of [key function/component] in this solution?"
2. **Flow check:** "Walk me through what happens when [specific scenario — use a realistic one from the domain]."
3. **Failure check:** "What happens if [specific failure mode] occurs while [user action]?"

Then stop. Wait for Sathvik's answers. Do not give hints.

When he answers:
- Correct any misunderstanding
- Confirm what he got right
- Fill any gaps in his mental model
- Link it back to the architecture

Then say: "Ready for [next task ID] when you are."

---

## Teaching principles

**Simple, plain English:**
- Short sentences
- Everyday words
- Technical terms explained the first time they appear
- No jargon without definition

**Adapt depth to task risk:**
- Trivial changes (rename, format, comment): minimal ceremony
- Medium risk (new validation, UI state): standard format
- High risk (auth, data integrity, money, permissions): full depth

**Show, don't tell:**
- Real code snippets (not pseudocode)
- Real test names
- Real command output
- Real failure scenarios from this domain

**One concept at a time:**
- Introduce the problem before the solution
- Explain the concept before the implementation
- Show the working code before the edge cases

**Check understanding, don't assume:**
- Three questions after every explain
- Wait for answers
- Correct misunderstandings before moving on

**Update learning docs as we go:**
- docs/LEARNING.md — concepts Sathvik has confirmed understanding
- docs/DATA-FLOWS.md — data flow diagrams for complex paths
- docs/PRODUCTION-PATTERNS.md — production patterns we've applied
- Do not mark a concept "understood" until Sathvik answers correctly

---

## When NOT to use /explain

If Sathvik just wants a quick answer to a specific question (not a full deep dive), answer directly without triggering the full format.

Examples of quick questions:
- "What does this error mean?"
- "Where is function X defined?"
- "What is the status of task Y?"

For these, give a direct answer. /explain is for "teach me how this works so I own it."
