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
| K2 | Export job states and poll schedule | `kiro/K2-export-job` | `a3cd11d` | 52/52 | IMPLEMENTED | [K2.md](docs/handoff/evidence/K2.md) | CHANGES REQUIRED |
| K3 | AI question check — no credits, no network | `kiro/K3-ai-prompt` | `a3cd11d` | 36/36 | IMPLEMENTED | [K3.md](docs/handoff/evidence/K3.md) | APPROVED WITH CONDITIONS |
| K4 | Feedback message validation | `kiro/K4-feedback` | `a3cd11d` | 22/22 | IMPLEMENTED | [K4.md](docs/handoff/evidence/K4.md) | CHANGES REQUIRED |
| K5 | Share panel component | — | — | — | BLOCKED (needs K1 merged) | — | — |
| K6 | Chart frame with sample data | `kiro/K6-charts` | `a3cd11d` | 33/33 | IMPLEMENTED | [K6.md](docs/handoff/evidence/K6.md) | CHANGES REQUIRED |
| K7 | Favourites and preferences in-memory | `kiro/K7-favourites` | `a3cd11d` | 36/36 | IMPLEMENTED | [K7.md](docs/handoff/evidence/K7.md) | CHANGES REQUIRED |
| K8 | Edge-case hardening K1–K7 | `kiro/K8-hardening` | `a3cd11d` | 22/22 | IMPLEMENTED | [K8.md](docs/handoff/evidence/K8.md) | CHANGES REQUIRED |
| K9 | Evidence and documentation | `kiro/K9-evidence` | `a3cd11d` | — | IMPLEMENTED | [K9.md](docs/handoff/evidence/K9.md) | CHANGES REQUIRED |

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
| K2 | fa02ff6 | CHANGES REQUIRED | HIGH: downloadUrl accepts bare https:// and control characters (same class as K1 GAP-12); no test. Add host check, control-character rejection, and tests that fail before and pass after. |
| K3 | 9d86102 | APPROVED WITH CONDITIONS | MEDIUM: prompt accepts control characters; add rejection and a test. Keep length check on trimmed text consistently. |
| K4 | e6d445c | CHANGES REQUIRED | 4 gaps marked CLOSED with no before/after test output (Rule 2). Add control-character rejection and its test. |
| K5 | none | NOT STARTED | No branch exists. K5 is blocked until K1 is merged, so it is not part of this review. |
| K6 | acf26ab | CHANGES REQUIRED | 5 gaps marked CLOSED with no before/after test output (Rule 2). Titles and labels need control-character rejection. |
| K7 | bb4e174 | CHANGES REQUIRED | 6 gaps marked CLOSED with no before/after test output (Rule 2). Favourites are in memory only and are lost on restart; say so in evidence. The folder name offline/ is misleading. |
| K8 | 9c0feaa | CHANGES REQUIRED | Evidence says 22/22; the real run is 270/270. Branch carries all of K1 to K7 source, so it cannot merge as a separate task. Keep only hardening tests. |
| K9 | c7cb5fd | CHANGES REQUIRED | Edited root CLAUDE_REVIEW.md, which is outside its allowed evidence-only scope. Verify evidence numbers against the branches. |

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
