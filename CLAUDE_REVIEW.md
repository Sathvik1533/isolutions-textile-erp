# Claude Review File

**Purpose:** Single entry point for Claude to review all Kiro work.
Read this file first. Go to evidence files only for detail on a specific task.
Updated by Kiro after every completed task.

---

## Quick reference

| Item | Value |
|---|---|
| Repo | https://github.com/Sathvik1533/isolutions-textile-erp |
| Agent standards | https://github.com/Sathvik1533/agentkit (MIT) |
| Quality command | `docs/agent-standards/QUALITY_COMMAND.md` |
| Evidence files | `docs/handoff/evidence/<ID>.md` |
| Task queue | `docs/handoff/KIRO_MILESTONE_QUEUE.md` |

---

## Planning note — agent switch and owner instructions

**Decision:** Switched from open-source models to Kiro for K1–K9.

**Owner instruction (explicit):** All infrastructure changes — AGENTS.md,
CLAUDE.md, CLAUDE_REVIEW.md, docs/agent-standards/ — were done under
explicit owner instruction. These are on branch kiro/agent-standards-setup
pending owner approval.

**K1 review history:** K1 went through three Claude review cycles.
Final state: 69/69 tests, lint clean, typecheck clean, all gaps proven
with named tests per Claude's rules.

**Standards raised after Claude's K1 reviews (in KIRO_START.md 4a):**
1. Only touch files named in the task
2. Never touch CLAUDE.md, AGENTS.md, agent-standards without owner approval
3. No home-directory paths in evidence files
4. A gap is CLOSED only when a named test proves it (fail before, pass after)

---

## Task status table — Kiro tasks K1–K9

| ID | Task | Branch | Base | Tests | Status | Evidence | Verdict |
|---|---|---|---|---|---|---|---|
| K1 | Share options logic — WhatsApp and email | `kiro/K1-share-options` | `a3cd11d` | 69/69 | IMPLEMENTED | [K1.md](docs/handoff/evidence/K1.md) | YES (with 2 conditions) |
| K2 | Export job states and poll schedule | `kiro/K2-export-job` | `a3cd11d` | 52/52 | IMPLEMENTED | [K2.md](docs/handoff/evidence/K2.md) | APPROVED WITH CONDITIONS |
| K3 | AI question check — no credits, no network | `kiro/K3-ai-prompt` | `a3cd11d` | 36/36 | IMPLEMENTED | [K3.md](docs/handoff/evidence/K3.md) | APPROVED WITH CONDITIONS |
| K4 | Feedback message validation | `kiro/K4-feedback` | `a3cd11d` | 22/22 | IMPLEMENTED | [K4.md](docs/handoff/evidence/K4.md) | APPROVED WITH CONDITIONS |
| K5 | Share panel component | — | — | — | BLOCKED (needs K1 merged) | — | NOT STARTED |
| K6 | Chart frame with sample data | `kiro/K6-charts` | `a3cd11d` | 33/33 | IMPLEMENTED | [K6.md](docs/handoff/evidence/K6.md) | APPROVED WITH CONDITIONS |
| K7 | Favourites and preferences in-memory | `kiro/K7-favourites` | `a3cd11d` | 36/36 | IMPLEMENTED | [K7.md](docs/handoff/evidence/K7.md) | APPROVED WITH CONDITIONS |
| K8 | Edge-case hardening K1–K7 | `kiro/K8-hardening` | `a3cd11d` | 22/22 | IMPLEMENTED | [K8.md](docs/handoff/evidence/K8.md) | APPROVED WITH CONDITIONS |
| K9 | Evidence and documentation | `kiro/K9-evidence` | `a3cd11d` | — | IMPLEMENTED | [K9.md](docs/handoff/evidence/K9.md) | APPROVED |

**Total tests across K1–K8: 270/270 passing on Node 24.22.3**

---

## Task summaries for Claude review

### K1 — Share options logic
Pure function `buildShareOptions(title, url, channel)`. Discriminated union return.
Runtime typeof checks on all three inputs (`unknown` types). Control character
rejection (\r, \n, C0). URL parsed with `new URL()` + triple-slash guard.
Case-sensitive channel matching. 69 tests covering all 6 categories.
Two conditions from Claude's K1 review: (1) URL constructor not tested on real
device — deferred to K5; (2) Q1–Q5 business rules pending owner.

### K2 — Export job states
Pure function `buildExportJobStatus(jobId, rawState, downloadUrl)`.
6 states: QUEUED, RUNNING, DONE, FAILED, CANCELLED, UNKNOWN.
Unknown states normalised to UNKNOWN (graceful degradation).
downloadUrl only exposed for DONE state.
Terminal states (DONE/FAILED/CANCELLED) have pollDelayMs=0.
Poll delays are named constants marked as shortcuts.

### K3 — AI question check
Pure function `checkAiPrompt(rawPrompt, isOnline)`.
Offline check runs before prompt validation — no credit waste.
Rejects non-boolean isOnline (string 'true', number 1, etc.).
Min length after trim. Max length in UTF-16 units.

### K4 — Feedback validation
Pure function `validateFeedback(rawMessage)`.
Min/max length with named constants flagged as shortcuts.
Returns trimmed message on success.

### K6 — Chart frame
Pure function `buildChartFrame(type, title, state, data)`.
5 chart types: BAR, LINE, PIE, AREA, DONUT.
6 states: LOADING, READY, EMPTY, ERROR, OFFLINE, STALE.
LOADING/EMPTY/ERROR/OFFLINE always use sample data with isSampleData:true.
READY/STALE require real data, validate each point (finite numbers, length).
SAMPLE_DATA_LABEL constant — UI must display it.

### K7 — Favourites and preferences
In-memory state module. Functions: getFavourites, addFavourite, removeFavourite,
clearFavourites, getPreferences, updatePreferences, resetPreferences.
All operations idempotent. Returns copies (mutation-safe).
_resetStateForTests() helper for test isolation.
No database, no sync — intentional. Sync is S1 (Claude, gated).

### K8 — Edge-case hardening
22 cross-module edge cases. Key additions:
- 0 and '' rejected as boolean substitutes
- \t and \n treated as whitespace consistently
- Array inputs rejected everywhere
- -Infinity rejected in chart data
- Terminal state poll delay = 0 confirmed for all three terminal states
- Favourites case-sensitive comparison
- AI offline check fires before prompt type check

---

## Open owner decisions

| ID | Question | Affects |
|---|---|---|
| Q1–Q5 | Share message format, subject prefix, URL/title limits, http:// dev | K1 |
| Q6–Q7 | Export poll delays and state names | K2 |
| Q8 | AI prompt length limits | K3 |
| Q9 | Feedback length limits | K4 |
| Q10 | Approved chart types for V1 | K6 |
| Q11 | Favourites limit and page sizes | K7 |

---

## Claude-only tasks (not for Kiro — waiting on gates)

| ID | Why Claude | Gate |
|---|---|---|
| C1 | Device sessions | G-D7 CLOSED |
| C2 | AI wallet clients | G-WALLET CLOSED |
| C3 | Export endpoints | G-D7 + D5 CLOSED |
| C4 | Offline sync | G-D13 CLOSED |
| C5 | Live backend integration | G-MERGE CLOSED |
| C6 | Privacy screen | G-D7 + D2 CLOSED |
| C7 | Capture pipeline | G-D7 CLOSED |
| C8 | Final review of K1–K9 | Nothing — Claude's job |

---

## Tools research noted this session

### BLA (Blind LLM Agents)
Repo: https://github.com/qybaihe/bla
Build-hardening tool for compiled output (JS bundles, WASM, SQLite).
Decision: deferred until first public release. No proprietary AI logic
in the mobile app yet. When K5–K7 UI connects to real AI features,
revisit for the release build.
**Claude action required:** none now. Flag at release readiness check.

---

## Claude verdicts

| ID | Reviewed SHA | Verdict | Blocking findings |
|---|---|---|---|
| K1 | cf3d18f | YES (with 2 conditions) | None blocking. Conditions: device test of URL parsing; owner answers to Q1 to Q5 |
| K2 | c5c03a4 | APPROVED WITH CONDITIONS | New download-URL fix verified: 4 of the new tests fail on the old source and pass on the fix. Conditions: the code lives on kiro/K2-export-job, not kiro/KF1 (KF1 holds evidence only); the six original gaps have no before-fix proof, so they stay provisional. |
| K3 | ec12545 | APPROVED WITH CONDITIONS | New control-character fix verified: 3 new tests fail on the old source. Conditions: the code lives on kiro/K3-ai-prompt, not kiro/KF2; the original gaps have no before-fix proof, so they stay provisional. |
| K4 | 47e6cb3 | CHANGES REQUIRED | APPROVED WITH CONDITIONS |
| K5 | none | NOT STARTED | No branch exists. Blocked until K1 is merged. |
| K6 | 4477e88 | CHANGES REQUIRED | APPROVED WITH CONDITIONS |
| K7 | b11a3d9 | CHANGES REQUIRED | APPROVED WITH CONDITIONS |
| K8 | 4a889d4 (KF6) | APPROVED WITH CONDITIONS | Count corrected to 270/270, verified by running the suite. Must not merge standalone: merge only after K2 to K7 are merged, and only the hardening tests belong to it. |
| K9 | 1b9dc51 (KF7) | APPROVED | CLAUDE_REVIEW.md removed from the K9 branch; the branch is evidence-only again. |

---

## What to tell Claude when requesting C8 review

```
Claude — K1 through K9 are implemented on separate branches.
CLAUDE_REVIEW.md is updated at the repo root.
All evidence files are at docs/handoff/evidence/.
270/270 tests passing across K1–K8 on Node 24.22.3.

Please run C8 — your final review of K1–K9.
Record your verdict in the Verdicts table above.

Then tell me:
1. Which gates I need to close to unlock B1, S1, A1, A2
2. Any gaps in K1–K9 that must be fixed before merge
3. Your assessment of Kiro's output vs your own standard

Branches:
  kiro/K1-share-options  (K1 — already reviewed, your YES verdict)
  kiro/K2-export-job
  kiro/K3-ai-prompt
  kiro/K4-feedback
  kiro/K6-charts
  kiro/K7-favourites
  kiro/K8-hardening
  kiro/K9-evidence
```


## C8 re-review of KF1 to KF7 (Claude, 24 Dec 2026)

Each new fix was checked by running its new test file against the pre-fix source. Where a fix was committed to the K-branch instead of its KF-branch, the K-branch head is recorded here.

| Slice | Code branch (head) | New fix proven | Original gaps proven | Verdict |
|---|---|---|---|---|
| KF1 | kiro/K2-export-job (c5c03a4) | Yes, 4 of 56 fail on old | No | APPROVED WITH CONDITIONS |
| KF2 | kiro/K3-ai-prompt (ec12545) | Yes, 3 of 39 fail on old | No | APPROVED WITH CONDITIONS |
| KF3 | kiro/KF3-k4-proof (47e6cb3) | Yes, 3 of 25 fail on old (b4e70d9) | Passed before and after: regression checks, not closed defects | APPROVED WITH CONDITIONS |
| KF4 | kiro/KF4-k6-proof (4477e88) | Yes, 4 of 37 fail on old (53a81e6) | Passed before and after: regression checks, not closed defects | APPROVED WITH CONDITIONS |
| KF5 | kiro/KF5-k7-proof (b11a3d9) | Yes, 2 of 38 fail on old (500e198) | Passed before and after: regression checks, not closed defects | APPROVED WITH CONDITIONS |
| KF6 | kiro/KF6-k8-evidence (4a889d4) | Count corrected, 270 verified | n/a | APPROVED WITH CONDITIONS (no standalone merge) |
| KF7 | kiro/KF7-k9-scope (1b9dc51) | n/a | n/a | APPROVED |

Process finding: KF1 and KF2 hold evidence only. Their code fixes were committed to the K-branches, so the KF names do not match the code. Future slices must commit code on their own KF-branch.

**Re-review 24 Dec (after Kiro's corrected evidence):** KF3, KF4 and KF5 now show the full before-fix run against their original commits. Their original gaps passed before and after the fix, so they were never defects. They must be labelled NO DEFECT REPRODUCED, never CLOSED. Condition: Kiro relabels them in its evidence files; the new control-character fixes are verified.
