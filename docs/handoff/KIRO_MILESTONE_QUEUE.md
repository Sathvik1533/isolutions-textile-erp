# Kiro Milestone Queue (guided by ChatGPT; reviewed by Claude after its weekly reset)

- **Date:** 22 Dec 2026. **Status:** `PLANNED`. The owner starts with K1 and works down the list.
- **Roles:** Kiro writes code and tests on one branch per task. ChatGPT guides the owner, checks reports, and never approves. Claude reviews every task when its quota resets. The owner decides on merges, one PR at a time.
- **Rule:** Kiro takes only public or non-sensitive work. No secrets, no real business data, and nothing on login, sessions, tenancy, permissions, the wallet, money or migrations. Everything in section 2 waits for Claude.

## 1. Kiro tasks (in order)

| ID | Task (packet in docs/handoff/TASK_PACKETS_4_DAY_RUN.md) | Files it may touch | Done means |
|---|---|---|---|
| K1 | MOB-A3: share options logic (pure function, WhatsApp and email only) | `apps/mobile/src/share/shareOptions.ts`, its test | All combinations tested; fails closed on bad input |
| K2 | MOB-C1: export job states and poll schedule (pure) | `apps/mobile/src/exports/exportJob.ts`, its test | Every state and delay tested, including unknown input |
| K3 | MOB-D1: AI question check (pure; no credits, no network) | `apps/mobile/src/ai/aiPrompt.ts`, its test | Empty, too long, not text, and offline rules tested |
| K4 | MOB-B1: feedback message validation (pure; no sending) | `apps/mobile/src/feedback/validateFeedback.ts`, its test | Limit is a named constant, flagged as not yet approved |
| K5 | MOB-E1: share panel (presentational; after K1 is merged) | `apps/mobile/src/components/SharePanel.tsx`, its test | Shows options only; sends nothing; uses theme tokens |
| K6 | Chart frame for the five approved charts, with synthetic numbers labelled "Sample data" | `apps/mobile/src/charts/` (new), its tests | Loading, empty, error, offline and stale states; no real formulas |
| K7 | Favourites and preferences: local state logic with in-memory storage only | `apps/mobile/src/offline/` (new), its tests | Add, remove and retry states tested; no sync, no database |
| K8 | Test hardening for the new pure modules (add missing edge cases only) | Tests written in K1 to K7 | Breaking one rule makes a test fail |
| K9 | Documentation for finished tasks (evidence files and handoffs only) | `docs/handoff/evidence/` | Every claim matches command output |

## 2. Claude-only work (after its reset; not for Kiro)

| ID | Why Claude | Waiting on |
|---|---|---|
| C1 | Device sessions in the auth service (BE-1) | Owner approval of contracts (D7) |
| C2 | Credit balance and AI task clients on the live wallet contract | PR #77 rebase and review of `tenancy.py` |
| C3 | Export client and export endpoints (BE-3) | D2 packages, D5 storage |
| C4 | Offline sync and outbox (real data movement) | Decision D13 (WatermelonDB or expo-sqlite) |
| C5 | Live integration with the backend (INT-1) | Owner merges of the reports stack (D4) |
| C6 | Privacy screen wiring (CR-04) | D2 package approval, real-device test |
| C7 | Capture review pipeline and AI result screens | D1 done; contract fields approved (D7) |
| C8 | Final review of every Kiro task | Nothing; this is Claude's job after reset |

## 3. What "major chunk" means

If K1 to K9 are finished and reviewed, the Mobile frontend logic for share, exports, AI prompts, feedback, charts and favourites is in place and tested locally. Live backend integration (C1 to C5) still needs Claude and the owner's merge decisions. That's a large part of the frontend, not the whole milestone set.

## 4. Kiro rules (given to ChatGPT too)

1. One task, one branch: `task/<ID>-<slug>`. Never push, never merge.
2. Edit only the allowed files. Stop and report anything else.
3. Run the packet's commands and paste the real output.
4. Finish with a report block: task ID, branch, commit SHA, `git diff --stat`, test output, what was not run, and questions.
5. Status is "implemented, review pending" only.
