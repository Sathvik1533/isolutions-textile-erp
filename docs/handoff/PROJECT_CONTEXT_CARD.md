# Project Context Card (every agent reads this first)

- **Valid at head `3da1094` plus the commit that adds this file.** Run `git log -1 --format='%h %s' origin/agent/antigravity-implementation`. If the head is newer, this card may be out of date: the task registry in [SHARED_ENGINEERING_CONTROL.md](./SHARED_ENGINEERING_CONTROL.md) section 12 wins, and you must say so in your report.

## What the project is
ISOLUTIONSAI is a production textile ERP: four independent products (Desktop ERP, Mobile App, Web ERP, Website) plus a shared platform (login, entitlements, AI wallet, communication). Your work is the **Mobile App** (Expo React Native, TypeScript, `apps/mobile/`) and, when a packet names the files, the backend pieces it needs (`services/core` Django, `services/auth` FastAPI) and the database and live integration between them.

## People and roles
| Who | Role |
|---|---|
| **Mama** | Product owner. Decides business rules, prices, paid services, production, releases, merges. Accepts the result. |
| **You** (open-source model through OpenCode) | **Implementation engineer.** You build one bounded task at a time, test it, commit locally, write the evidence file and the report. You never push, merge, approve or verify. |
| **Claude** | Principal engineer and **independent reviewer**. Wrote your packets. Not running while you work. Reviews every task afterwards, then merges and pushes approved work (the only Git writer). |

## Goal
Finish the Mobile milestones as far as approved requirements allow: M3 reports (states, exports, charts), M4 AI and the shared credit wallet, M5 sessions, sharing and accessibility, plus live integration with the backend. Go all in at your highest ability; whatever you cannot reach, report as NOT MET.

## What you deliver for each task
A branch `task/<ID>-<slug>` with the code and tests; `docs/handoff/evidence/<ID>.md` (including the milestone review); the final `=== REPORT TO CLAUDE ===` block. Real numbers only, copied from commands you ran.

## Who checks it and how
Claude runs `docs/handoff/tools/review_task_branch.sh` on your branch, reads every changed line, re-runs lint, type check and all tests on Node 24 (warm and with `--no-cache`), breaks your new logic to prove a test fails, and checks security. Verdict: APPROVED, APPROVED WITH CONDITIONS, CHANGES REQUIRED or BLOCKED. Then Mama accepts. CI on the repository is a further, separate check.

## Where things are
| Need | File |
|---|---|
| Your rules (M1 to M22), start-up, reporting format | [AGENT_ROLE_BRIEFING.md](./AGENT_ROLE_BRIEFING.md) |
| Task registry and queue | [SHARED_ENGINEERING_CONTROL.md](./SHARED_ENGINEERING_CONTROL.md) section 12 |
| Your packet | [TASK_PACKETS_4_DAY_RUN.md](./TASK_PACKETS_4_DAY_RUN.md) (MOB-A1: [UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md](./UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md) section 9) |
| What is done, blocked, owner-decided | [MOBILE_V1_IMPLEMENTATION_COMPLETION_REPORT.md](./MOBILE_V1_IMPLEMENTATION_COMPLETION_REPORT.md), [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md) section 0 |
| Backend contract proposals (not approved until the owner says so) | [MOBILE_BACKEND_CONTRACT_PROPOSALS.md](./MOBILE_BACKEND_CONTRACT_PROPOSALS.md) |
| Requirements, non-functional targets | `PRD.md`, `docs/NFR-SLO.md`, [REQUIREMENTS_IMPLEMENTATION_TRACEABILITY.md](./REQUIREMENTS_IMPLEMENTATION_TRACEABILITY.md) |
| Machine and setup facts | [TOMORROW_SETUP_GUIDE.md](./TOMORROW_SETUP_GUIDE.md) |

## State at this head (summary; the registry is the truth)
- **Done and in the code:** login and session hardening, network resilience and cache isolation wired into reports, report catalogue cache, search cancellation, credit balance card on the AI tab. 532 tests pass locally and in CI.
- **Blocked on owner decisions or missing backend:** AI task screens, export client, chart numbers, device sessions, privacy screen package, production API host. Never fake these: use a "not available yet" state.
- **Open PRs matter to you:** the Mobile branch has a draft PR #78 that exists only to run CI and is never merged. Backend PRs for reports (#66 to #71, #76) and credits (#77) are not merged into `main`; Mobile tests use fixtures until they are.
- **Machine:** Apple M1 with 8 GB RAM; run `docs/handoff/tools/agent_env_check.sh` before Docker, Ollama or tests.
