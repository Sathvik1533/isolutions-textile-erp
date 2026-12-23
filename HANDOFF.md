# I solutions.Aiii — Textile ERP V1 portable handoff (revision 1.1, 17 Dec 2026)
<!-- ENGINEERING CHECKPOINT — update at the end of every task/session (see AGENTS.md "Session end") -->
## CHECKPOINT 23 Dec 2026 (Claude): RESUME HERE FIRST. Run `/resume-development` in a new session.
Git wins over this text. Start with `git fetch origin` and the branch list below, then trust the commit hashes, not the prose.

**0. How to resume (new session, in the owner checkout).**
1. Run `/resume-development`.
2. Run `git status --short` and `git branch --show-current`. Expected: branch `docs/mobile-discovery-and-handoff`, head `63776c0` (this checkpoint, pushed). Its parent is `2a85f46`. The only untracked file must be `docs/reconciliation/SHARED-COMMUNICATION-PLATFORM-PROPOSAL.md`. It stays untracked until the owner approves it. If anything else is uncommitted, stop and ask.
3. Read this checkpoint, then the table in section 1.
4. Do not start new implementation until the owner names the task. Gates in section 3 stay closed unless the owner closes them by commit.

**1. Branches and heads (as of 23 Dec, 08:00 local).**

| Branch | Head | What it is | State |
|---|---|---|---|
| `docs/mobile-discovery-and-handoff` (this checkout) | `63776c0` | Handoff and decision notes (PR #75), including this checkpoint | Pushed. Not merged |
| `origin/agent/antigravity-implementation` | `a3cd11d` | Kiro pack: milestone package, levels, queue, packets, `KIRO_START.md` | Canonical Kiro entry point. Not merged into main |
| `origin/kiro/K1-share-options` | `cf3d18f` | Kiro K1: share options logic, 4 files, 69 tests | Verified by Claude on Node 24: 69 pass, typecheck and lint exit 0. Conditions: real-device check of URL parsing (tests ran in Node, not in React Native), and owner answers to Q1 to Q5. Merge needs owner yes |
| `origin/kiro/agent-standards-setup` | `a51b4f0` | `CLAUDE.md`, `AGENTS.md`, `CLAUDE_REVIEW.md`, `docs/agent-standards/*` | Not reviewed. Changes project instructions, so owner approval first |
| `origin/docs/decision-74-supabase` | `b0010a5` | Decision 74 (Supabase as the shared development database, approved 19 Dec) | Not merged. Decision 75 is already used on this branch |
| `origin/docs/decision-76-supabase-mcp-draft` | `3da144c` | Decision 76: Supabase MCP with read, write and project tools for the development project only. Owner approved | Pushed. Built on the decision-74 branch. No PR opened |

**2. Local environment (23 Dec).**
- Internal disk: about 33 GB free. Ollama model `qwen2.5-coder:3b` deleted. Caches for pypoetry, Spotify, npm, bun, uv and Google cleared.
- `OLLAMA_MODELS` still points at the 1 TB drive, which is disconnected. Not yet unset (`launchctl unsetenv OLLAMA_MODELS` is pending the owner's go).
- Xcode and Android Studio are not installed. Owner's plan: Android Studio first, no paid Apple Developer account.
- Docker Desktop: 9 containers. Postgres containers `t04-m1-pg`, `t04-m2-pg`, `claude-t05-pg` (running) and `mr1-dev-pg` (stopped). Valkey containers. SQL Server `claude-t13c-mssql` (leave alone). `razorpay-*` containers belong to another project (do not touch).
- Dumps in `<home>/ISAI-backups/`: `t04-m1-pg-2026-12-23.sql` (8.4 KB), `t04-m2-pg-2026-12-23.sql` (13 KB), `claude-t05-pg-2026-12-23.sql` (39 KB). `mr1-dev-pg-2026-12-23.sql` is empty and must be redone after starting that container.
- Docker volumes: keep `isolutions_pgdata` until the new database setup works. Keep `n8n_data` (another tool). 25 unnamed dangling volumes are unreviewed, so do not bulk-prune.
- Nothing has been deleted from Docker yet. The owner has not approved removal.

**3. Gates and owner decisions (all open unless noted).**
- G-D7 contract set: closed. Needed before any domain entity (yarn, fabric, rolls, production, dispatch, sync queue) is built.
- G-D13 offline database: closed. WatermelonDB vs expo-sqlite is undecided. WatermelonDB support for Expo SDK 58 is unconfirmed (npm has `0.28.0`, no Expo peer listed). A spike on a throwaway branch with a development build would settle it. Needs Xcode or Android Studio.
- G-WALLET (PR #77 rebase, `tenancy.py` review): closed.
- G-SUPA: owner must confirm the Supabase connection. Antigravity has created the development project (Claude has not checked it). Claude's MCP connection is not set up yet. Steps were given to the owner.
- G-MERGE: each merge needs the owner's named yes.
- D10 (`parse5` override test), D2 (`expo-print`, `expo-sharing`, `expo-screen-capture` pins), D12 (org-setup flow), T12 (real Desktop ERP schema, still not delivered).

**4. Who does what.**
- **Hero** (ChatGPT): guide only. Reads `docs/handoff/milestone.package.md`. Does not approve, merge, push or verify.
- **Kiro**: implements K1 to K9 (pure frontend logic, no gate). Gated backend, sync and AI packets (B1, S1, A1, A2) wait for their gates. Start page: `docs/handoff/KIRO_START.md` on the agent branch.
- **Codex**: implements unblocked mobile checklist gaps after a gap matrix. Not started. First prompt is in the owner's chat, not yet on any branch.
- **Claude**: reviews security-sensitive work and Kiro and Codex output after the weekly limit resets (about 25 Dec). Claude does not merge without the owner's yes.

**5. Rules that still apply.**
- Three review rules (from `KIRO_START.md` section 4a): file-scope check before every push; prove every fix with a test that fails before and passes after; one task per session with a report block.
- No pushes to `main`. No force-push. No history rewrites without a written plan.
- No personal paths, email addresses, tokens or real data in any file. The repo is public.
- Never write "verified", "approved" or "production ready" for your own work.
- Mobile never connects to a database directly. The Supabase connection is for backend services and the development MCP only (decision 76).
- Node 24 is required (`nvm use 24`). The default shell may be Node 22.
- Commit identity: use the configured work identity. Commit `1557d8b` used a personal address by mistake; the fix plan in `docs/handoff/COMMIT_IDENTITY_CORRECTION_PLAN.md` is proposed only.

**6. Open items for the next session, in order.**
1. Owner: confirm whether the Supabase MCP is connected (`/mcp` shows it). If yes, list table names only to test the link.
2. Owner: say whether the four dumps are enough before any Docker removal, and approve removal item by item.
3. Owner: decide WatermelonDB or expo-sqlite (D13), and whether to run the WatermelonDB spike.
4. Owner: say whether `kiro/K1-share-options` may be merged after the device check, and answer Q1 to Q5 when ready.
5. Owner: approve or reject `kiro/agent-standards-setup` (it touches project instructions).
6. Claude (after reset): review `kiro/K1-share-options` on device-relevant points, then the `codex/*` branches when they exist.

## CHECKPOINT 22 Dec 2026 (Claude): PREMIUM MODELS AT LIMIT, OPEN-SOURCE MODELS IMPLEMENTING. RESUME HERE FIRST
Git wins over this text. This checkpoint and the 21 Dec one are committed on the PR #75 branch (not yet pushed); the Mobile work is pushed on `agent/antigravity-implementation` (see 1). Home paths were replaced by placeholders.

**1. Where the Mobile work is (pushed, public repo, owner-approved for this branch).**
- Remote branch `agent/antigravity-implementation`. Last Claude commit when this was written: `c6a592d`. Run `git fetch` and compare with `git log origin/agent/antigravity-implementation -5`; anything newer than `c6a592d` was added after this note.
- Claude worked in a temporary worktree that may be gone. Do not look for it; use the remote branch.
- Start reading at `docs/handoff/SHARED_ENGINEERING_CONTROL.md` on that branch (roles, ordered queue in section 12, single Git writer in section 13), then `docs/handoff/MULTI_MODEL_ENGINEERING_OPERATING_POLICY.md` and `docs/handoff/UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md`.
- Status at that commit: Mobile M0 to M2 done, M3/M4/M5 partly done and blocked on owner decisions (list in `docs/handoff/MOBILE_V1_IMPLEMENTATION_COMPLETION_REPORT.md` section 4 and `docs/handoff/OPEN_GROWTH_AND_ARCHITECTURE_DECISIONS.md`). 532/532 Jest tests passed on Node 24; no CI, device or native build has run. Claude's own fixes are `FIXED`, not `VERIFIED`.

**2. What happened while the premium models were out (to be filled by the open-source work).** Local and free-tier models implement bounded tasks through any BYOK agent. They commit locally on task branches and never push. Each task leaves a handoff file `docs/handoff/evidence/<TASK-ID>.md` on its task branch and a session handoff `docs/handoff/evidence/SESSION-<date>.md`.
- Task branches are named `task/<ID>-<slug>`. They live in git worktrees created from this checkout, so `git branch --list "task/*"` and `git worktree list` show them.
- First assigned task: `MOB-A1` (320 dp and 200% text guard tests). Packet is in section 9 of the protocol file.

**3. First thing to do after `/resume-development` (this is the review procedure; do not skip steps).**
1. Do not trust any handoff. Run `git branch --list "task/*"`, and for each: `git log <base>..<branch> --oneline` and `git diff <base>..<branch> --stat`. Check every changed file against the packet's allowed list.
2. Read each task's `evidence/<ID>.md` last.
3. Re-run lint, typecheck and tests on Node 24 (`nvm use 24`), warm and `--no-cache`. Compare with the handoff.
4. Mutation-check the new logic. Search the diff for new dependencies, loosened or disabled tests, raised timeouts, secrets, files outside scope.
5. Write a verdict per task (`APPROVED`, `APPROVED WITH CONDITIONS`, `CHANGES REQUIRED`, `BLOCKED`) into `docs/handoff/CLAUDE_REVIEW_FINDINGS.md` and the control file. Security-sensitive tasks first.
6. Only after review, the single Git writer (Claude) merges the task branch into `agent/antigravity-implementation`, scans the diff for paths and secrets, runs `gh repo view --json visibility`, and pushes fast-forward only. No force-push, no push to `main`.
7. Anything Claude wrote itself stays `FIXED` until another reviewer confirms.

**4. Owner decisions still open** (none was answered in this session): AI task mapping (decision 8), approval of three packages (`expo-screen-capture`, `expo-print`, `expo-sharing`), production API host, Mama's five chart definitions, backend PR merge order (#66 to #71, #76, #77), R2 purchase, permission to open a draft PR so CI runs, which cloud model providers are acceptable (GD-08), and the PR #75 commit below.

**5. Committed on this branch (PR #75) with the owner's "yes" on 22 Dec, not pushed:** `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md` and 8 files in `docs/reconciliation/`. The one draft, `docs/reconciliation/SHARED-COMMUNICATION-PLATFORM-PROPOSAL.md`, stays untracked on purpose: do not delete, stash or clean it. Pushing this branch needs the owner's explicit "push".

**6. Machine facts checked on 22 Dec** (re-check before relying): Mac M1 with 8 GiB RAM; the external SSD was not mounted and the internal disk had about 11 GiB free; Ollama, OpenCode, cmux and Kiro were not installed; 9router version unknown and old versions have a critical vulnerability (not to be used until checked).

## CHECKPOINT 21 Dec 2026, evening IST (Claude Opus 5.5, owner-decisions and AI-strategy session): READ THIS FIRST
Git and GitHub win over this text. This session wrote documents and recommendations only: no code, no package, no database change, no commit, no push, no merge.

**1. Uncommitted files: do NOT reset, stash, clean or overwrite them.** Claude created them on purpose. They wait for Sathvik's commit approval.
- Main checkout `<main checkout>`, branch `docs/mobile-discovery-and-handoff` (PR #75), HEAD `89ce7af`, in sync with origin.
- Modified: `AGENTS.md` (+107 lines: the owner's verbatim "Mandatory ISOLUTIONSAI Shared Ecosystem Architecture" and "Global AI Credits" sections, plus a proposed repository path map), `CLAUDE.md` (mandatory item 3), and this `HANDOFF.md`.
- New folder `docs/reconciliation/` (9 files):
  - `README.md` (index, risk matrix G-01 to G-15, execution plan);
  - `V3_6_RECONCILIATION_AUDIT.md` (verbatim audit; SHA-256 `ed58bbdd…`; must stay byte-identical);
  - `OWNER-DECISIONS-AND-CONFLICT-MATRIX.md` (OD-01 to OD-20, conflicts H-01 to H-39, proposed DECISIONS rows D-1 to D-11 numbered #78 to #88, because open PR #59 uses #74, #75 and #77);
  - `SHARED-PLATFORM-AND-IDENTITY-PROPOSAL.md`;
  - `AI-CREDITS-RECONCILIATION.md`;
  - `ADR-PROPOSAL-DATA-AUTHORITY.md`;
  - `T15-EXPORTS-R2-PLAN.md`;
  - `T18-CHART-PROPOSAL.md`;
  - `SHARED-COMMUNICATION-PLATFORM-PROPOSAL.md` (draft; **outside** the approved 10-file commit scope).
- `scripts/check_repo.py` passes 5/5 on this working tree.

**2. Owner decisions made on 21 Dec.** Full text is in `docs/reconciliation/OWNER-DECISIONS-AND-CONFLICT-MATRIX.md`.
- **AI is part of V1 in all four applications** (Desktop ERP, Web ERP, Mobile, public Website). There is one shared AI system, and each application has its own native experience (OD-20). The earlier "Mobile AI deferred" decision (OD-03) is **withdrawn**. Never describe AI as deferred.
- **T20 = AI gateway architecture and contract only** (OD-16). This limits that one work item; it does not move AI out of V1.
- **Credits:**
  - 15 free credits, **one time, per eligible central customer account**, shared by all employees and all four applications.
  - Never re-granted by buying or installing another product.
  - 1 completed, usable task = 1 credit.
  - No partial charging until per-task criteria are reviewed.
  - One shared wallet per customer account; employees never get their own 15, and their usage is recorded against their name.
  - V1: one customer account = exactly one tenant.
- **Before any AI work, 5 checks in this order:** identity → product entitlement → feature entitlement → wallet balance → limits and authorization.
- **Data authority ADR** (one transaction owner per company): direction approved, implementation **not** authorized.
- **T15 exports:**
  - files kept 7 days;
  - download links valid 5 minutes;
  - in-app Exports list, no push notification;
  - protection against spreadsheet formula injection.
  - Do not claim ₹0 cost until it is verified.
  - Cloudflare R2: **account check only**, by Sathvik on the dashboard (steps in `T15-EXPORTS-R2-PLAN.md` §2). R2 has no hard spending cap.
- **T18:** the five charts are approved; invent no metrics.
- **Repository:**
  - The shared platform stays in this repository for now.
  - Before Web ERP starts, compare keeping it here with moving it out.
  - Web ERP gets its own repository (React + Next.js). Never scaffold it in `apps/web`.
  - The connector belongs to the Desktop ERP boundary.
  - Do not change CODEOWNERS.
  - Coordinate PR #62 with the Desktop ERP developer (never write his name in this public repository).
- **New requirement: shared Communication platform** (WhatsApp and Email). The draft proposal exists. WhatsApp and Email use never consumes AI credits.
- **New standing rule: plain language.** Write every reply, document and PR text so Mama can follow it. Explain a technical term the first time it appears. Use Hinglish for Mama. Keep the engineering exact. (Saved in Claude memory; proposed for AGENTS.md, pending approval.)

**3. AI V1 recommendation (Draft 2): direction approved, exact scope NOT approved.**
- Drafts are outside the repository, in Sathvik's private folder: `~/Documents/erp-handoff-private/ai-v1-strategy-21dec/AI-V1-STRATEGY-v2.md`. Draft 1 and a copy of the audit are in the same folder. The scratchpad copies may be wiped.
- **Shape:** one shared AI system; three AI features in every application:
  - **ASK:** natural language opens the right report or screen with filters filled; it runs only after the user taps Run, and it never saves, posts, sends or pays by itself.
  - **EXPLAIN:** "why did this number change", where every figure links to its source and to its supporting records.
  - **CAPTURE:** a photo or text becomes a reviewed draft; each field is Green/Amber/Red based on our own checks; always approved by a person.
- **Plus three free helpers with no AI:** REMEMBER (saved defaults and presets), WATCH (rule alerts), AUTOMATE (scheduled routines). "Use ordinary software first; AI only where it measurably helps."
- **Website:** public information only. Never customer data, never a customer's credits.
- **12 owner decisions are listed in §13 of Draft 2.** Mama must choose CAPTURE's first document type and its real fields, and set the WATCH alert limits. Sathvik must set the Website visitor budget.

**4. Pull requests (checked 21 Dec evening).**
- #76 (M3 report contract) and #77 (T19 credit ledger) are both **18/18 checks green**.
- 22 PRs are open. **Nothing from M3 or M4 is merged.** Sathvik's review is the critical path.
  - Mobile screens are in #70 and #73.
  - The decisions PR is #59.

**5. Waiting on Sathvik (y/n each).**
1. Commit and push the 10 approved files (8 reconciliation docs, AGENTS.md, CLAUDE.md) to #75. Their content changed after the first approval (AI correction), so re-approval is needed. The same 10 conditions apply: diff shown first, `cmp` + SHA-256 of the audit, no amend/rebase/force, no merge.
2. Add `HANDOFF.md` (this checkpoint) to that commit.
3. Add AI Draft 2 as `docs/reconciliation/AI-V1-STRATEGY.md` and add a README index row.
4. Add the Communication proposal, its AGENTS.md subsection and a README row.
5. Add the plain-language rule to AGENTS.md.
6. Answer the 12 AI decisions; do the Cloudflare account check; get Mama's answers (CAPTURE template, alert limits, T15 export rules, T18 chart definitions).
7. **Accept the requirement documents** (see 6 below).

**6. Requirement-document acceptance gate (Sathvik asked for this on 21 Dec).** There is no file named "BRD". The requirement set is:
- `PRD.md`;
- the v3.6 specification packs in `~/Desktop/ERP must docs /` (read in place, never copied into this public repository);
- the 21 Dec owner decisions and the reconciliation pack.

Proposed next step:
- Claude prepares a one-page **document acceptance register**, about 2 hours. It lists each document with "Accept / Accept with changes / Not accepted", the conflicts already found (H-01 to H-39), and which old statements are superseded (for example the 20-credit and weighted-credit text in BILLING.md, and MD-01 in `docs/mobile-discovery/MOBILE_AI_FEATURES_REQUIREMENTS.md`).
- Sathvik and Mama accept it in one sitting.
- Then a decisions PR updates DECISIONS.md, PRD.md, TASKS.md, STAGES.md and BILLING.md, so every agent follows the same accepted text.
- **Implementation of new scope starts only after this acceptance.**

**7. Plan to finish the Mobile App.** These are estimates. Calendar time depends mostly on owner reviews and answers, not on coding time.

| Step | Milestone | What | Claude work | Waits on |
|---|---|---|---|---|
| A | Gate | Document acceptance register + decisions PR | ~4 h + ~15 min CI | Sathvik/Mama acceptance |
| B | M3/M4 | Review and merge the 20-PR stack (rebase and conflicts by Claude) | ~4 h + CI per PR | Sathvik review |
| C | M3 | Mobile report screens (#70, #73) merged; phone re-test | ~2 h | B |
| D | M4 | Real ERP mapping (T12) | ~4 h after the mapping arrives | Desktop ERP developer + Mama |
| E | M5 | Exports T15, admin/communication T16, audit T17, charts T18, with mobile screens | ~25 h | Mama's answers; R2 check; package approvals |
| F | M6 | Credits T19, AI gateway T20, ASK T21, EXPLAIN T22, CAPTURE T23, plus REMEMBER/WATCH/AUTOMATE, with mobile screens | ~35 h | AI decisions; provider approval; Mama's template |
| G | M7 | Staging, load test T25, monitoring T32, restore drill, store review | ~15 h | Cloud spend approval |
| H | M8 | Pilot with Mama, sign-off | 2–4 weeks calendar | Mama |

- **Total Claude work: about 90 hours (roughly 15–20 sessions).**
- If reviews and answers come within a day or two each time, **mobile V1 can be pilot-ready in about 5–7 weeks.**
- **Resume point for mobile development:** after step A, start with step B. Merge order: M3 stack, then the mobile screens, then M4. Work that needs no owner answer can continue meanwhile: T25 load test and T32 monitoring.

**7a. Already supplied, now reconciled.** The "shared-AI PRDs" the afternoon checkpoint was waiting for have been read and reconciled: they are the v3.6 packs in `~/Desktop/ERP must docs /`. That wait is closed.

**Where we stopped (last message of this session).** Claude had just asked Sathvik one y/n question and was waiting for the answer: "Commit the 8 reconciliation docs + AGENTS.md + CLAUDE.md + HANDOFF.md, and add AI Draft 2 as `docs/reconciliation/AI-V1-STRATEGY.md` plus a README index row, in one commit to PR #75? Keep the Communication proposal out until separately approved." **No answer was received.** Do not commit until Sathvik says "y". If he says yes, the first job is to copy AI Draft 2 from the private folder into `docs/reconciliation/AI-V1-STRATEGY.md`, add the README row, re-check the audit with `cmp` and SHA-256 (`ed58bbdd…`), run `scripts/check_repo.py`, show `git status` and `git diff --stat`, then commit and push to #75 (no amend, rebase, force-push or merge). Sathvik also asked on 21 Dec: when the PRD, document and new instructions get implemented, and when the mobile app is complete. The answer is in item 6 (acceptance gate) and item 7 (plan: about 90 h of Claude work, 5 to 7 weeks if reviews are quick).

**Exact next action for the next session:**
1. Run `/resume-development`, then `git fetch`. Confirm the branch and the uncommitted files listed in item 1. They are expected; do not ask whether to discard them.
2. Read `docs/reconciliation/README.md` and the OD-20 row. Read AI Draft 2 from the private folder if the AI scope comes up.
3. Give Sathvik the time estimate first (DECISIONS #51), in plain language.
4. Ask Sathvik for the item 5 approvals that are still open. Do the approved ones exactly. Never commit or push without a "y".
5. If he approves step A, build the document acceptance register.
6. End every reply with the status board (milestones, tasks left, order, on-track verdict).

## CHECKPOINT 21 Dec 2026, afternoon IST (Claude Opus 5.5, build session): READ THIS FIRST
Git and GitHub win over this text. Sathvik's standing order of 21 Dec: build everything that needs no real ERP data or Desktop ERP developer input, to production-quality code, until Mama sends data. Use synthetic data behind the canonical DTO adapters, so the real data later is a mapping change (T12), not a rewrite.

**Waiting for Sathvik next: the shared-AI PRDs.** These are zip files that cover AI features common to mobile, web ERP, desktop ERP and the standalone website.
- He will put them on disk and give the path.
- Read them in place (`unzip -l`, then `unzip -p`). Do not copy them into the repo; the repo is public. If they contain client data, keep them in `~/Documents/erp-handoff-private/`.
- Do NOT start T20, T21 or T22 until the PRDs are read and reconciled with `docs/AI-HARNESS.md`, `docs/BILLING.md`, `docs/mobile-discovery/MOBILE_AI_FEATURES_REQUIREMENTS.md` and DECISIONS.
- Report the conflicts to Sathvik before writing any brief.

**Done this session.** Every item is a draft PR; merging needs Sathvik. All evidence is local development evidence only.

| PR | Branch (worktree) | What | Evidence |
|---|---|---|---|
| #74 | `feat/T14-alerts-version` (`scratchpad/m4`) | T14 slice 2: sync alerts and connector version check (426) | ai-sync 280 passed, connector 52 passed, 23/23 mutations; **CI green** |
| #76 | `chore/M3-report-contract` (`scratchpad/handoff-t061`) | OpenAPI report contract synced to the T07–T11 API (new routes, 9 problem codes, UTC `Z` timestamps) | core 528 passed; 9/9 mutations. CI caught a strict-mypy error in a test helper; fixed in `0fbed77` |
| #77 | `feat/T19-credit-ledger` (`scratchpad/t19`) | T19 slice 1: append-only credit ledger, reserve/commit/release, expiry sweep, `GET /api/v1/billing/wallet`; `BillingWallet` contract now whole credits | core 372 passed; 23/23 mutations (3 tests added after the first run missed 3) |

CI status for the table above:
- #76: 17 checks pass, 1 pending.
- #77: 17 pass. "Compose foundation" failed once: the ai-sync worker was not healthy within 60 s. T19 does not touch ai-sync, so this looks like a flake. A re-run of the failed job was requested. **Check that it is green.**

**Milestones** (checked against TASKS.md, EXECUTION-BOARD.md and `gh pr list`):
- M0, M1 and M2 are merged. M2 sign-off items are still open: the phone re-run, iOS and Mama's walkthrough.
- **M3 (T07–T11) and M4 (T13, T14) are built but none of it is merged.** There are 20 open PRs, and Sathvik's review is the critical path.
- T12 waits for the real ERP mapping (Jay and Mama).
- M5 to M8 are not started.

**Board.** It is in claude-mem work state, list `no-real-data-board`.
- Claude's backlog, after the PRDs:
  - T20 mock AI adapter: 3 h;
  - T21 Speak to ERP: about 4 h;
  - T22 AI BI assistant: about 4 h;
  - T25 local 10 lakh / 1 crore load test: about 3 h;
  - T32 monitoring, alerts and redaction: about 3 h.
- T25 and T32 do not depend on the PRDs, so they can go first.
- **Blocked on business answers, not on data:**
  - T15 Excel/PDF: export permission, default columns, direct download vs a queued job (which would need an R2 purchase), and paper and printers (O06);
  - T18 BI: chart types;
  - T19 slice 2: credits per rupee and plan prices.
  - The Hinglish questions for Mama were given in chat on 21 Dec. Ask again if there are no answers.

**Open points for Sathvik:**
- `docs/API-SCHEMA-CONTRACT.md` line 8 still says "opaque cursor", but the build uses a snapshot id plus page numbers (see the T09 brief).
- In #77: confirm the wallet shows whole credits, with the money view coming in slice 2, and confirm the 15-minute hold expiry.

**Test runners and secrets** (scratchpad, zsh only):
- `t19test.sh` and `t19run.sh` (core in t19), `coretest.sh` and `corerun.sh` (core in handoff-t061), `synctest.sh` (ai-sync in m4);
- mutation scripts: `mut_t19.py`, `mut_contract.py`, `mut_t14b.py`.
- The secret files `t13a.url`, `mssql.url` and `mssql.pw` must never be printed or committed.

**Not updated:** PROGRESS.md, TASKS.md and DECISIONS.md (builder rule). This checkpoint sits on the unmerged docs branch `docs/mobile-discovery-and-handoff` (#75).

**Exact next action:**
1. Run `/resume-development`, then `git fetch`.
2. Confirm the #77 Compose re-run and #76 are green. If the Compose job fails again, read the worker health log before blaming a flake.
3. Ask Sathvik for the PRD zip path, read the PRDs and report the conflicts.
4. If the PRDs are not ready, start T25 or T32 and give the time estimate first (DECISIONS #51).

## CHECKPOINT 20 Dec 2026, evening IST (Claude Opus 5.5, docs-only discovery session): READ THIS FIRST
Git and GitHub win over this text. This session wrote documents only: no code, no branch, no commit, no push, no CI.
- **Git state at session end:** Sathvik approved committing. `docs/mobile-discovery/` (21 files), `docs/briefs/FOUR-PRODUCT-ECOSYSTEM-AUDIT.md` and this checkpoint are on branch `docs/mobile-discovery-and-handoff`, cut from `origin/main` `3c0c64f`, and a docs PR is open. **Merging it needs Sathvik.** Local `main` is still at `1b43199`, 1 behind origin. `scripts/check_repo.py` passed all 5 checks locally. The `(tabs)` source links became code paths because the link checker cannot parse parentheses.
- **Milestones (checked against `MILESTONES.md`, `docs/M2-CLOSEOUT.md`, `gh pr list`):** M1 done. M2 engineering done but **not signed off** (D5/D6 phone re-run, iOS, multi-worker budget NOT RUN; Mama's walkthrough pending). M0 open (T27 owner approval). **M3 and M4: all work sits in 14 open PRs, none merged:** T07 #66, T08 #67, T09 #68, T10 #69, T11 #71, MR1 mobile #70 and #73, T13a #60/#61, T13c #62/#64, T13d #72, T14 #65/#74, plus SB1 #57/#58 and decisions PR #59. M5 to M8 not started. The 19 Dec "Next: T07 brief" is superseded: T07 is PR #66.
- **Done this session:**
  1. **Mobile discovery pack** `docs/mobile-discovery/` (21 files, ~22.8k words; start at `README.md` and `EXECUTIVE_SUMMARY.md`). It covers the mobile audit, the feature suitability matrix, auth, offline, sync, testing, the reporting architecture (Crystal Reports evidence: no .NET Core support, Windows-only runtime) and all AI features (`MOBILE_AI_FEATURES_REQUIREMENTS.md`). It also has 22 open owner decisions, MD-01 to MD-22 in `MOBILE_DECISION_REGISTER.md`. **Proposals only: nothing added to DECISIONS.md, PRD.md or approved docs.**
  2. **Four-product ecosystem audit**: the owner's prompt is saved word for word in `docs/briefs/FOUR-PRODUCT-ECOSYSTEM-AUDIT.md`. Its §17 first response was given in chat. Status: **waiting for Sathvik's go-ahead on step A**. Plan:
     - A: read-only discovery, 35–45 min, ~80k tokens.
     - B: mismatch register, documentation coverage matrix and stack inventory, 30 min. **Gate: Sathvik reviews B.**
     - C: feature matrix, integration blueprint, AI architecture and dashboard design, 75–90 min.
     - D: reporting and Crystal Reports, 30 min.
     - E: cloud cost model and revenue model with vendor prices and INR source links, 45–60 min.
     - F: decision register and learning roadmap, 25 min.
     - Total about 4–5 h and ~380k tokens. No CI wait.
- **Evidence the discovery pack did NOT use (read it in step A):**
  - Desktop ERP **specification** `../desktop-erp-specification-v0.3-with-addendum-0.4.zip`, read in place with `unzip -p`. It has the module inventory, technology stack, data ownership, report catalogue, cross-platform folder, `openapi.yaml` and `report-definition.sample.json`. There is no desktop source code anywhere.
  - `../V1-ARCHITECTURE-LOCK-PACK-17DEC.md`, `../V1-FINAL-DECISION-PACKAGE-17DEC.md` and `../DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md`.
  - `../isolutions-textile-erp`, a second clone of the same repo on `feat/MR1-t09-t11-grid-tree-tabs`. It has the mobile report screens that `main` lacks, so the pack's Reports-screen findings are stale relative to #70 and #73.
  - Do not open the WhatsApp images or other personal files in `../`.
- **Biggest mismatches found (owner decisions, not resolved):**
  1. Web ERP with the same transactions as desktop contradicts "no ERP writes in V1" (DECISIONS #04). It decides who owns the data.
  2. AI is now "part of the V1 architecture" while the PRD puts AI features in M6. Read it as "design for AI now, release features by milestone", pending Sathvik (MD-01).
  3. Crystal Reports cannot cover all four products equally.
  4. Django/FastAPI in the cloud next to .NET on the desktop is a valid split; do not merge them.
  5. Avoid duplicate documents: the spec's feature and ownership matrices, plus `SYSTEM-DESIGN.md`, `DEPLOYMENT-COST.md` and `BILLING.md`, already exist.
  6. The prompt names `DECISION_REGISTER.md`; the real files are `MOBILE_DECISION_REGISTER.md` and `docs/DECISIONS.md`.
- **Checks:** none run after Sathvik's "no CI/CD" instruction. A single local mobile run had finished before it: Jest 207/207, `tsc` exit 0, ESLint 0 errors and 1 unused-disable warning (`__tests__/device-gate-network.test.ts:106`), Prettier pass, on Node v25.8.1 (Node 24 required). Not CI. `rtk` is not installed; use plain read-only commands and do not install it. NOT RUN: CI on the 14 open PRs, any build or device test, vendor pricing.
- **Not updated:** PROGRESS.md, TASKS.md and DECISIONS.md, because the discovery is unapproved and maps to no task ID. The graph was not refreshed (docs only).
- **Exact next action:**
  1. Run `/resume-development`, then `git fetch` and fast-forward `main` to `origin/main`.
  2. Ask Sathvik three things, one at a time:
     - Is the docs PR (`docs/mobile-discovery-and-handoff`) merged? If not, does it need changes after CI?
     - Start four-product **step A**?
     - Which first: step A, or review and merge the M3 chain starting at #66 (T07, which T08 to T11 build on)?
  3. If step A is approved, follow the brief read-only and stop at the gate after step B.

## CHECKPOINT 19 Dec 2026, evening (Claude, T06.2 session): READ THIS FIRST
Git and GitHub win over this text.
- **#51 T06.1 merged** (`7363c1a`). It also carried commit `e4a66a3` (TRUNCATE of a grant table moves epochs), pushed to that branch by the other Claude session; Claude merged it without reviewing it first (content checked afterwards: valid, has a negative control, CI was green). T06.2 rewrote that migration for the per-tenant layout.
- **T06.2 merged** as #53 (`6e1299a`, Sathvik approved, CI 15/15). Organization tables live only in each tenant's database, reached through that tenant's own role via `core/tenancy.py` (DECISIONS #73). Evidence and known limits in PROGRESS.
- **Dev databases:** orgctx migrations 0001, 0003 and 0004 were rewritten in place (never deployed). An old local database may need `migrate orgctx zero` or a reset; tenant databases are created by the test fixtures, or by hand plus `migrate_tenants` with `TENANT_DB_SECRETS_DIR`.
- **M2 close-out** is in `docs/M2-CLOSEOUT.md` (PR `chore/M2-closeout`). **Next:** the T07 brief and tests.

## CHECKPOINT 19 Dec 2026, later (Claude, T06.1 session)
Git and GitHub win over this text. Main checkout is now clean on `main` (the old "uncommitted edits" warning below is obsolete: the leftovers were moved to a backup branch).
- **Merged since the block below:** #36 T05.4, #40 CX5, #41 CX2b, #47 pooler smoke, #48 DG1 (`5e6e565`), #49 T05P (`6653df4`), #50 decision #72, #51 T06.1 (`7363c1a`, merged by Sathvik at 09:08 UTC on 19 Dec, CI 15 pass and 1 skipping). Open: #53 T06.2 (security boundary, merge needs Sathvik), #54 DG1 functional phone re-run from `main` (Antigravity).
- **T06.1 merged** (#51, `7363c1a`). It includes Claude's review fix `e4a66a3` (`orgctx/0004`): emptying `identity_grant` or `orgctx_contextgrant` with TRUNCATE also moves every user's epoch (row triggers do not fire on TRUNCATE); negative control failed 2 tests without it, core 311 passed and 1 skipped, migration forward, back and forward again. T06.2 (#53) rewrites these migrations for the per-tenant layout. Database triggers (`orgctx/0003`) move `permission_epoch` on any grant change (that user) and any organization-structure change (every member of that tenant); `core.identity.permissions.require_permission` is the production check for T07 onwards. D6 root cause: nothing moved the epoch in production, the old tests bumped it by hand. Evidence: core 309 passed locally, 7 mutation proofs, migration reversible; details in PROGRESS.
- **Sathvik's work plan (19 Dec) is the order:** T06.1, T06.2 per-tenant routing (CX5: bounded direct pools, `min(32, max_connections - 15 - 3)`, per-tenant cap 3, no pooler, no session-scoped SQL, leak tests as a non-superuser role), M2 close-out table (check the 15-minute idle logout test), T07 brief and tests then Antigravity prompt, T08 to T11 one at a time, ERP notices when they appear (folder empty on 19 Dec).
- **Local test setup:** core tests run against the `claude-t05-pg` container (PostgreSQL 17.11, port 54340): set `DATABASE_URL` to it and the other env vars as in `.github/workflows/python.yml`, then `poetry run pytest` in `services/core`.

## CHECKPOINT 19 Dec 2026 (Claude, end of session): READ THIS BEFORE THE 18 DEC BLOCK BELOW
Where this block and the older text below disagree, this block wins. Trust git and GitHub over both: `git fetch`, `gh pr list --state all`.

**Start clean:** the main checkout `<main checkout>` sits on the old branch `feat/T01-local-foundation` with uncommitted edits to HANDOFF.md, DECISIONS.md and UX-DESIGN.md that were not made in this stretch. Do not reset, stash or overwrite them; ask Sathvik, and work from a fresh worktree of `origin/main`.

**Merged since the 18 Dec evening checkpoint:** kit PRs #32 to #35, #37, #38 (DG1 brief), #39, #43 (kit sections 1b, 9, 10, 11, 11.4); handoff PRs #44 to #46. **Merged on 19 Dec:** #36 T05.4 mobile (`10f9bca`), #47 CI smoke case for the PgBouncer test image (`107ef09`, CI change approved by Sathvik), #40 CX5 tenancy and connection-budget spike (`3eab407`), #41 CX2b first-request timings (`9470e87`, closes D11), #48 DG1 Android device gate with the gate-only loopback network rule (`5e6e565`, network rule approved by Sathvik, Claude's fix pins the gate off in the production EAS profile), #49 T05P D5 Retry fix, D6 refresh and foreground context re-check, last polish pass (`6653df4`, screens approved by Sathvik), #50 decision #72 (`ad8c6c9`). Decisions #69 to #72 recorded. `main` head at this checkpoint: `ad8c6c9`.

**Open PRs:** #42 CX6 workload controls (Codex draft; foundation green with 148 tests; live Celery wiring waits on three Claude decisions: Valkey credential (security boundary, needs Sathvik), lease fencing, durable audit recovery). #29 review protocol (not merged, needs Sathvik). **Codex is paused for the week (weekly limit)**: CX6 wiring and T13a.1 sync foundation are on hold unless Sathvik approves Antigravity taking them.

**CX5 findings to use in T06.2 (evidence, not decisions):** bounded direct pools are viable at 15 tenants on the small tier, budget `min(32, max_connections - 15 - 3)`, per-tenant cap 3; no pooler adopted; transaction pooling breaks session-scoped SQL and session advisory locks. **CX2b numbers (CI amd64, measurements not targets):** first-request p50 login 68 ms, `/me` 248 ms, Celery enqueue-to-effect 760 ms; 100th-request p50 7, 6, 11 ms.

**Android device gate (DG1, merged):** free EAS builds (Expo account `isolution-textile`), USB `adb reverse` only, Vivo V60E (Android 16) release APK. Pass: D1, D3 (cold start median 344 ms), D4, D7, D8, D10, D11 (5.69% janky frames), D13 (no secrets in logcat), D14; D2 binary proof only; D5 failed then fixed in #49; D6 partial (Home refresh did not notice a revoke) fixed on the mobile side in #49, **server side is T06.1**; NOT RUN: D9 (200% font at 320 dp, Vivo lock screen interrupted), D12 10-cycle memory, D2 live logcat, airplane mode, TalkBack audio. Antigravity's next task: a functional re-run of D5, D6, D9, D12 from `main` (no screenshots, see #72), draft PR, then wait for the T07 tests. **Decision #72:** no more polish until the backend and integrations are done; then a dedicated production UI/UX workstream against N02, N06, N12 and the mobile standards.

**ERP integration (the Desktop ERP developer; keep his name and his real structure out of the public repo):** kit sections 9, 10, 11 and 11.4 are merged. His Claude delivered steps 0, 1, 3 and 5 (facts file, a 18-point review of our contract, structure scripts, proposal pages) and installed the notice skill and hooks. **Claude has seen only a PDF of that conversation, not the files.** Everything real and security-relevant is summarized in the PRIVATE file `~/Documents/erp-handoff-private/HANDOFF-PRIVATE.md` (outside every repo): read it at session start, never copy it here. Public-safe summary: the desktop ERP is in an early phase, so business tables and reports are NOT BUILT and everything about them is PROPOSED; ids are integers that repeat across clients (cloud key is client plus table plus id; a permanent GlobalId is proposed, not approved); money, quantity and rate are decimal strings; ties round away from zero (accountant has not checked); drafts never leave the desktop; "revised" is the same record with a higher version; a cancelled document is the original re-exported with status cancelled. Mapping entries carry source status proposed, built or verified; only verified may be called working with the ERP. Not claimed: real-data sync. **Review next:** the 18 contract points when the files arrive, then answer with the step 2 call agenda.

**Reminder automation (Claude side, local only):** `~/.claude/hooks/erp-notice-waiting.js` plus `.claude/settings.local.json` (git-ignored) fire at session start when files in `~/Documents/erp-handoff-private/notices/` are newer than the marker `~/Documents/erp-handoff-private/.last-reviewed`; after a review run `touch` on the marker. An optional private handoff repo (reviewed notices pushed by the ERP developer, Sathvik read-only) is proposed and waits for Sathvik's go; the ERP source repo must never become public.

**Waiting on Sathvik:** (1) go or no-go on the private handoff repo; (2) send Mama the kit section 6 message; Mama and the accountant: D12 sign-in organization step, field-border contrast (#E2E8F0 on white is 1.2:1, WCAG wants 3:1), the GlobalId proposal, IST document date, no drafts in reports and cancelled nets to zero, rounding questions; Mama's walkthrough of the M2 screens on the phone; (3) decide PR #29 and Django 5.2 in CI; (4) whether Antigravity may take Codex's paused work (CX6 wiring, T13a.1). Draft decisions for the ERP proposals are NOT yet in DECISIONS.md.

**Next session, in order (Sathvik's work plan of 19 Dec; one task per PR, update this checkpoint after each):** 1. `/resume-development`; `git fetch`; note the ERP notice reminder. 2. **T06.1** permission epochs and grants enforcement, server side, tests first with mutation controls; a revoked grant must give 403 CONTEXT_REVOKED on the very next request, including GET /api/v1/context (the D6 finding). 3. **T06.2** per-tenant routing using the CX5 findings, with cross-tenant leak tests as a non-superuser role. 4. **M2 close-out:** table mapping each M2 exit item (idle, revoke, cross-tenant, no access, device walkthrough) to its evidence; confirm the 15-minute idle logout is tested, add it if not; list NOT RUN items and Mama's walkthrough. 5. **T07 brief and acceptance tests on main first** (report registry and manifest, read-only parameterised queries with tenant and context scope, permission filtering, paging, summary first, stable snapshots, no AI-written SQL, canonical DTO layer so the ERP swap is a mapping change), then the Antigravity launch prompt; then T08 to T11 one at a time (M3). 6. ERP: review files in `~/Documents/erp-handoff-private/notices/` when they arrive (18 contract points first); no real adapter yet. 7. T24 Azure plan discussed last; nothing billable before Sathvik approves the presented plan (figures: B1ms 50 connections, 35 usable; B2s 429 and 414; Central India about Rs 3,720 a month before OS disk, backups, bandwidth, monitoring and GST).

**Standing rules from Sathvik (also in Claude memory):** end every substantive reply with a status board (milestones, tasks, per-agent state, critical path, on-track verdict with a rough time range); evidence labelled "CI amd64" vs "development evidence only", NOT RUN stated; never claim production ready; pushes need his approval except docs under #49; builders never edit DECISIONS, CI, HANDOFF, PROGRESS, TECH-DEBT, AGENTS or CLAUDE.md; real ERP structure never enters the public repo; do not touch Codex's worktrees (`<owner home>/cx1-aisync-alembic`, `cx2-cold-start-baseline`, `cx5-tenancy-spike`) or Antigravity's containers.

## CURRENT STATE — read this first (updated 18 Dec 2026 evening, Claude; superseded where it conflicts with the 19 Dec checkpoint above)

**To continue:** run `/resume-development` in a session opened on a clean checkout of `main` (see "Start clean" below). Trust git and GitHub over this text: `git fetch`, `gh pr list --state all`.

**Board:** the consolidated status (completed, running, ready, blocked, estimates, critical path) is [docs/EXECUTION-BOARD.md](docs/EXECUTION-BOARD.md). Keep it current with this file.

**Merged on `main`:** everything in the board's "Completed" table, now including T03P (#28), the T05 backend slices (#30) and row-level security (#31). Decisions #41 to #70.

**Decisions of 18 Dec 2026 evening (all recorded, all approved by Sathvik):** #61 to #63 tenancy and Mama's clarifications; #64 T05 answers (synthetic fixtures, migration-managed grants table, April to March years kept dynamic, outlets organization-configurable); #65 D12 recommendation (organization identified at setup, then username and password; Mama's final confirmation pending); #66 synchronization split (T13a schema-independent engine proceeds on synthetic data; T12, T13b and T14 wait for Mama's contract); #67 T24 approved to prepare within 5,000 rupees a month, the costed plan is presented before anything billable; #68 execution model in hours-sized slices.

**Lanes now:** A Antigravity: T05.4 mobile against the merged backend. B Codex: CX5 in progress (do not duplicate; its worktree is `<owner home>/cx5-tenancy-spike`), then CX2b, CX6, T13a slice 1. Claude: reviews, T06.1, device gate, ERP kit follow-up. **Key CX5 fact (verified 18 Dec 2026 from Azure's PostgreSQL limits page):** burstable B1ms has 50 connections, 35 usable (15 reserved by Azure); B2s has 429 and 414. With 15 tenants the small tier allows about 2 connections per tenant, so a global budget with lazy bounded pools is mandatory and a pooler is likely; the spike measures it.

**Next session (open a NEW one with `/resume-development`, one bounded task per session):** T06.1 permission epochs and grants enforcement (Claude), then the Android device gate. Antigravity is building T05.4 mobile on `feat/T05-mobile` (its estimate on 18 Dec evening: about 50 to 65 minutes); review it with docs/briefs/REVIEW-CHECKLIST.md when its PR arrives. Codex: CX5 in progress. The Desktop ERP developer and Mama have the messages in docs/ERP-INTEGRATION-KIT.md (sending is Sathvik's action). iOS follows Android's full gates (DECISIONS #71).

**Sathvik's pending actions:** send the messages in docs/ERP-INTEGRATION-KIT.md to the Desktop ERP developer and Mama; decide the field-border contrast; decide on Django 5.2 in CI; the costed Azure plan is prepared and discussed last.

**Verified facts to trust (all checked on GitHub on 18 Dec 2026):** `main` CI green; TECH-DEBT reconciled (D02, D03, D07, D08, D10, D13 done; D04 to D06 done earlier; D11 partial; D01, D09, D12 open); the `seed_t04_synthetic` command exists but no Compose or CI step runs it yet (CX2b).

**What Claude re-ran earlier:** CX1 ruff, format, mypy, pip-audit clean; CX2 unit tests 6/6 with a negative control; CX3 unit tests 7/7 with a negative control. NOT RUN locally: the CX1 database tests (CI only), the CX3 drill, anything on PR #17 beyond mobile jest.

**Architecture decisions #61 to #63 (Sathvik, 18 Dec 2026), docs only, nothing implemented:** #61 database-per-tenant on one shared PostgreSQL 17 server (ADR-61, `docs/adr/0061-database-per-tenant-workload-isolation.md`, its PR is NOT to be merged until Sathvik reviews it); #62 logical control plane approved (existing core database evaluated as host, no new server), usernames are not globally unique (D12 pending Mama, gates the T05/T06 identity design), bounded pools and a global connection budget mandatory, PgBouncer decided only by the T05/T06 spike, protective actions and runbooks required; #63 Mama's clarifications: provisional synthetic textile schemas (real Desktop ERP schema arrives after its billing implementation), V1 is a metadata-driven dynamic report engine (no new screen or release per report, no unrestricted SQL), mandatory cross-platform sync with versioned mapping, formal reconciliation when the real schema arrives, separate module boundaries. Updated: PRD, DOMAIN-REPORTING, DESKTOP-SYNC, API-SCHEMA-CONTRACT, SYSTEM-DESIGN, NFR-SLO (N21 to N26 proposed), DEPLOYMENT-COST, DATA-FLOWS (F-07), TASKS, AUTH-ARCHITECTURE (D12), LEARNING. T01 is complete and merged; no business tables were created. Next: the T05 and T06 briefs start with the routing, control-plane and connection-budget spike, and the provisional synthetic schema rows are planned in TASKS.

**Lanes:** A Antigravity: finish PR #17 fixes, then T03P after #17 merges. B Codex: CX2 CI, then CX3, CX4, then TECH-DEBT rows inside its own files; T19, T20, T13 only after Claude writes the brief. Claude: reviews, briefs, T05 and T06 tests and SQL. Prompts and rhythm: docs/briefs/NEXT-PROMPTS.md.

**Open for Sathvik (nothing here is decided):**
- Field border `#E2E8F0` is 1.2:1 against white (WCAG 1.4.11 wants 3:1): keep the soft look or darken to about `#8593A8` light / `#5B6577` dark.
- ~~Mama's confirmation of palette, typography and wording~~ recorded as decision #60 (Sathvik, 18 Dec 2026). Still open: the password-reset route behind the help line.
- T05 questions Q1 to Q4 (docs/briefs/T05.md); Google brief Q1 to Q5, Q7, Q8; when Mama's sample data arrives and in what form.
- Approve a CI trigger so the Django 5.2 check runs on `services/**` changes (needed for PR #17 fix 2 if done in CI).
- Merge decisions for PR #17 and PR #15.

**Next session, in order:**
1. `/resume-development`; `git fetch`; `gh pr list --state all`; read `docs/EXECUTION-BOARD.md`, `docs/reports/ANTIGRAVITY.md`, `docs/reports/CODEX.md`.
2. Review whatever arrived: T03P (Antigravity), CX5, CX2b, CX6, T13a slice 1 (Codex), each with docs/briefs/REVIEW-CHECKLIST.md (exact head, CI, re-run the light checks, negative controls). Each branch needs `main` merged in before merge. Merge under #49; security-boundary, CI and spend changes need Sathvik.
3. Once Sathvik writes "approved: T05": write the T05 acceptance tests first (the 20-row matrix in docs/briefs/T05.md), then Antigravity builds slices T05.1 to T05.3, then T05.4 after T03P merges.
4. Use CX5's findings (connection budget, routing, pooler matrix) to write the T06 brief and the row-level-security SQL plan.
5. T24: present the costed Azure plan (docs/AZURE-COST-PLAN.md) to Sathvik; provision nothing before he approves it.
6. After each review: update PROGRESS, TECH-DEBT, LEARNING and the board (builders must not).

**Start clean (important):** the main checkout `<main checkout>` is on `feat/T01-local-foundation`, 28 commits behind origin, with three uncommitted files from before this session (`HANDOFF.md`, `docs/DECISIONS.md`, `docs/UX-DESIGN.md`; the DECISIONS copy duplicates #47, which is already on `main`). Do not discard them without Sathvik. Open the new session in a separate worktree: `git worktree add -b work/next <owner home>/Downloads/iSolutions-next origin/main`.
**Cleanup later:** my review worktrees are under the session scratchpad (`rev-cx1`, `rev-cx2`) and `<sibling docs worktree>`; keep the tests worktree until its branch is pushed. `<owner home>/cx1-aisync-alembic` and `<owner home>/cx2-cold-start-baseline` belong to Codex: do not touch.

---

## Earlier state today (superseded by the section above, kept for history)
### Earlier CURRENT STATE (updated 18 Dec 2026, Claude)

**To continue, open a Claude session in this repo and run `/resume-development`.** Then follow "First thing a Claude session does" below. Trust git and GitHub over this text: `git fetch`, `gh pr list --state all`, `gh pr list --label review-requested`.

**Merged on `main`:** T01, T02, T03 (PRs #6 to #12), workflow PRs #13, #14, #16. Decisions #41 to #52.

**In review, nothing merged yet:**
| Item | Where | State |
|---|---|---|
| T04 real login (Antigravity, lane A) | PR #17, branch `feat/T04-real-login`, label `review-requested`, report `docs/reports/ANTIGRAVITY.md` | Code complete. Claude pushed `1c3a7f4`: the Compose probe now checks `/internal/v1/identity/resolve` (the old `service-check` route is removed by T04). CI on that head was still running when this was written. Not reviewed, not merged. |
| CX1 ai-sync Alembic (Codex, lane B) | PR #15, branch `feat/CX1-aisync-alembic`, draft, report `docs/reports/CODEX.md` | Codex is still working. Claude pushed `125b1c1`: the CI smoke step now migrates a throwaway PostgreSQL 17.11 before starting ai-sync, plus a negative check that an unmigrated database is refused. Codex has since pushed `8cd572b` and `7e5a537` on top. CI was pending. Not reviewed. |
| CX2 to CX4 (Codex) | not started | queued after CX1 |
| T05 and T06 | not started | Claude writes the tests and the row-level-security SQL first; the brief is not written yet |

**Mobile device check (T04):** not yet recorded as evidence. Sathvik reports the login screen appears on his Android phone via Expo Go on the same Wi-Fi. Record it as evidence only after a checked run (device model, Expo Go version, the screens tested, and the result). Sign-in needs the auth and core services running on the Mac; without them the expected result is an error, not a pass.

**Next session, in order:**
1. `/resume-development`: read this section, then `gh pr list --state all`, then the two reports.
2. Review PR #17 with `docs/briefs/REVIEW-CHECKLIST.md`. Check that CI is green on the exact head SHA, and that the report's head SHA is the PR head (the report still names `91c8c3f`; the PR head is now `1c3a7f4` or later, so the report is stale until Antigravity updates it). Post findings as PR comments. Merge only under DECISIONS #49.
3. Review PR #15 once Codex marks its report READY FOR REVIEW.
4. Only after T04 is accepted: write the T05 tests first, then the T05 brief for Antigravity.

**Rules that stay in force:** no merge unless every check is green on the reviewed head SHA, no decision, security boundary, CI or branch setting, or spend is touched, and production readiness is covered. Builders never edit HANDOFF, PROGRESS, TECH-DEBT, DECISIONS, AGENTS, CLAUDE or `.github`. No purchase (Google AI Pro is not bought; R2 is not bought) without Sathvik's explicit approval.

---

## Previous state (superseded by the section above, kept for history)

## Where we are and how to continue — 18 Dec 2026, Claude (read first)

**State of `main` (verify with `git log origin/main`):** PRs #6 (T01), #7 (T02) and #8 (T03) are merged and CI on `main` is green. Trust git over this text.

**To continue: open a NEW session in this repo and run `/resume-development`.** It reads git, then this file, then the task row. Do not redo T01, T02 or T03.

### Done
| Task | State | What it is not |
|---|---|---|
| **T01** local backend foundation (slices 1 to 10) | Complete, reviewed, CI amd64 green including the live Valkey 9.2 + Celery acceptance (kill -9, broker restart, dedup, ETA, retry) | Not production-ready: no real login, no business tables, no load test, no restore drill |
| **T02** OpenAPI contract, TEMP DTO fixtures, 1M-row synthetic seed | Complete, reviewed; seed guarded and kept out of the image | TEMP schema only (ADR-05); real schema waits for T12 |
| **T03** Expo UI shell, design tokens, static login look | Complete as a PREVIEW; mock sign-in works only in `__DEV__` | No device testing (needs Mama's device matrix, D6); palette not approved by Mama; the login is not real until T04 |

### Next task: T04 (real login), in a new session
**Estimate (rough): 5 to 7 hours of agent time across 1 or 2 sessions, of which about 1.5 hours is CI waiting.** Per DECISIONS #51, give a fresh estimate before starting.
1. **Start by reading** docs/AUTH-ARCHITECTURE.md, the T04 rows in docs/TASKS.md (including "T04 (auth acceptance)"), DECISIONS #37, #41, #42, #44, and TECH-DEBT D03, D07, D10.
2. **Port the existing 87-test spike** (`tests/spikes/auth-contract`) into `services/auth` and `services/core`. The 87 tests must pass in the real services on Django 6.1.4 and the 5.2 fallback. Last run on `main`: 87 passed on both versions, normal and deprecation-as-error modes (17 Dec); the workflow also runs weekly.
3. **Replace hand-written DDL with real migrations first (D07):** SQLAlchemy + Alembic in the `auth` schema; one service owns each table (#44).
4. **Rate-limit counters** go in the non-evictable session Valkey instance with atomic counters, bounded TTLs, separate namespaces, memory protection and a safe in-process fallback (DECISIONS #41).
5. **Replace `ServiceCheckView` (D03)** with the real identity endpoints, and **remove the mobile mock sign-in** (`apps/mobile/src/auth/previewMode.ts`, D10) when the real login is wired into the T03 screen.
   Also replace the **preview-only tab guard** in `apps/mobile/app/(tabs)/_layout.tsx` with a real session guard (session in `expo-secure-store`, redirect to the login when there is none), remove the hard-coded sample figures on the Home tab, and replace the TEMP login field limits (username 64, password 128) with the ERP verifier's real rules (D13).
6. Django must only verify tokens (public key from JWKS); it never issues them or holds the signing key.

### First thing a Claude session does after `/resume-development`
1. `git fetch`, then read **docs/reports/ANTIGRAVITY.md** and **docs/reports/CODEX.md** (any section marked READY FOR REVIEW or BLOCKED) and list open draft PRs (`gh pr list`). If one exists, **review it first**, following docs/briefs/REVIEW-CHECKLIST.md, before starting any new work. Claude's usage is limited: verify, do not re-derive.
2. If nothing is waiting, continue the next task using the division of work in docs/briefs/README.md (Claude writes the T05 and T06 tests and the row-level-security SQL; Antigravity builds the rest from briefs).
3. Two builders run in parallel: Antigravity (lane A, T04) and Codex (lane B, CX1 to CX4), each started with its launch prompt in docs/briefs/README.md. Each writes only its own report file. Review lane by lane, merge independent PRs, then update HANDOFF.md, PROGRESS.md and TECH-DEBT.md yourself.

### Not run yet, and which task owns it
| Item | Owner |
|---|---|
| Load and p95 tests, per-tenant concurrency | T32 |
| Backup and restore drill (PITR), signed release, store submission | local dump/restore drill is Codex CX3; PITR, signed release, store submission stay M7 (T24 onward) |
| Cold-start and first-request measurement (D11) | Codex CX2 measures; targets at T32 |
| Azure PostgreSQL compatibility (D12) | T24, after Sathvik approves the cost |
| Real sample data from Mama | T12, after a privacy review; until then everything is synthetic |
| Physical-device and screen-reader tests | T03 acceptance once Mama answers D6 |
| Valkey 9.2 + Celery (D2) | **FINAL** (DECISIONS #52, Sathvik 18 Dec 2026); nothing left to do |

### Rules in force (DECISIONS #41 to #51)
- **Databases:** development and CI use Docker PostgreSQL 17.11. No Supabase or Supabase MCP in V1 development. Never paste real passwords, keys or real client data into a chat; services read secrets from Compose secrets (#50).
- **Merging:** Claude may merge a reviewed PR when all checks are green and it touches no decision, security boundary, CI setting or spend (#49). Otherwise ask.
- **Estimates (MANDATORY for every agent, AGENTS.md):** give an explicit time estimate, per step and in total with the CI-wait share, before every task (#51). CI-first (#45). Never claim production readiness.
- **Roles:** Claude writes and reviews the security-critical work (T05 and T06 tenant context and RBAC especially) and reviews every PR; Antigravity builds bulk work from a written brief and hands over locally; Codex keeps the handoff current.
- **Cloudflare R2 (#48), MANDATORY trigger for every agent:** the first task that needs file or object storage must open its reply with "R2 PURCHASE NEEDED NOW: <task>, <what>, <size>" so Sathvik can buy the bucket (he is ready). Nothing is bought; no account or bucket exists; never create them yourself or ask for keys in a chat.

## Latest T01 checkpoint — 18 Dec 2026, Claude (strict review and fixes) — read first

- **State:** the T01 chain (slice 7 to 10 from Antigravity, `a9b5cdb..c43be25`) plus Claude's review commits on top. Antigravity's T02 and T03 units are separate branches, not in this chain. Verify with `git log`; trust git over this text.
- **Not merged. Not production-ready.** PR #6 stays a draft. `main` requires no approving review, so a merge needs an explicit approval from Sathvik after green CI and review.
- **What changed in review:** findings 1, 3, 7, 8 fixed (ai-sync tenant and test knobs, Gitleaks, credential mapping), Slice 9 CI problems found and fixed (actionlint shellcheck, Trivy: 14 Debian + 6 Python findings per image). Full evidence and the correction about pip are in docs/PROGRESS.md "T01 strict review and fixes".
- **Most important open item:** TECH-DEBT D04. A worker killed with `kill -9` leaves its task parked in the broker, and it was not redelivered within 40 s locally. The live Compose step is expected to fail until this is understood. Valkey stays CONDITIONAL (D2).
- **Other open items:** D05 to D10. T02 and T03 fixes beyond the approved list are not applied.
- **Next:** read `gh pr checks 6` for the pushed head. Expect the Compose job to fail at the kill -9 step. Diagnose from the real log (kombu `restore_visible`, `visibility_timeout`, `unacked` keys), then decide the recovery design with Sathvik. Do not merge.
- **Handover folder:** `<owner home>/t01-handover/` holds Antigravity's bundles; the review fixes are in the repo, not in that folder.

## Latest T01 checkpoint — 18 Dec 2026, Gemini -> Claude

**Model:** Gemini
**Handover bundles:** `<owner home>/t01-handover/` (`t01-fixes/`, `slice-8/`, `slice-9/`, `slice-10/`, plus `LATEST.md`)
**Branch chain (local only, unpushed):** `slice/T01-slice7` (`ce83081`) -> `slice/T01-fixes` (`2276d74`) -> `slice/T01-slice8` (`f28b84d`) -> `slice/T01-slice9` (`55e4a0d`) -> `slice/T01-slice10` (HEAD). `main` and `docs/DECISIONS.md` untouched.

### Status of Unit A (T01 Fixes) & Unit B (Slices 8–10)
- **Unit A (`slice/T01-fixes`, bundle `<owner home>/t01-handover/t01-fixes/`):** **Done locally (`development evidence only`; self-review, not independent).**
  - `services/auth/authsvc/problems.py` & `core_client.py`: added `AUTH_UNAVAILABLE` (`"Temporarily unavailable. Try again shortly."`) and `problem_body(...)`; unified error handling across both `client is not None` and `client=None` paths mapping `(httpx.HTTPError, httpx.InvalidURL)`, upstream `>= 500`, and non-JSON/non-dict responses to `(503, problem_body(..., 503, "AUTH_UNAVAILABLE"), rid)` with sanitized warning logs only (zero token/URL/HTML leakage, never `500`).
  - `.gitleaksignore` & `services/core/core/internal.py`: removed redundant `a9b5cdb` `.gitleaksignore` entry (`test_idempotency.py` uses `"test-idempotency-key-0001"`), added `# shortcut:` comment above `ServiceCheckView`, and added `D03` in `docs/TECH-DEBT.md`.
  - **Local evidence (`development evidence only`):** `services/auth` **68/68** `pytest` (13/13 in `test_core_client.py`, real `127.0.0.1` `client=None` + negative no-leak tests), `services/core` **44/44** `pytest` (6/6 in `test_internal.py`), `ruff`, `format`, `mypy`, `pip-audit --strict` clean; `check_repo.py` 5/5; `unittest` 12/12.
- **Unit B — Slice 8 (`slice/T01-slice8`, bundle `<owner home>/t01-handover/slice-8/`):** **Done locally (`development evidence only`; self-review, not independent).**
  - `infra/compose/verify.py` & `scripts/test_compose_verify.py`: added `parse_mem_mib()`, `evaluate_memory_budget()` (`<= 4096.0 MiB`, `RestartCount == 0`, `OOMKilled is False`), all-service `RestartCount`/`OOMKilled` checks in `check_stack()`, and `measure_memory("idle" | "after light load")` scoped strictly to `docker compose -p isolutions ps -q` container IDs.
  - **Local evidence (`development evidence only`):** `python3 -m unittest discover -s scripts -v` **22/22** passed (10 new positive/negative tests in `test_compose_verify.py`), `ruff check/format` on `verify.py` clean, `py_compile` clean, 6/6 Compose profile configs clean, `memory_pressure -Q` 36% free.
- **Unit B — Slice 9 (`slice/T01-slice9`, bundle `<owner home>/t01-handover/slice-9/`):** **Done locally (`development evidence only`; self-review, not independent).**
  - `.github/workflows/python.yml`: pinned `postgres:17.11`, `valkey/valkey:9.2.2` (`--health-cmd "valkey-cli ping"`), and `VALKEY_BROKER_URL` matching `aisync/config.py`.
  - `.github/workflows/docker.yml` & `scripts/test_dockerfile_guard.sh`: added Trivy `CRITICAL,HIGH` scan (`aquasecurity/trivy-action@57a97c7e7821a5776cebc9bb87c984fa69cba8f1 # 0.35.0`), hardened container startup smoke check (`--read-only --cap-drop ALL --security-opt no-new-privileges`, `GET /healthz` 200, `docker stop` exit 0), and once-per-workflow negative import-guard test.
  - `services/{core,auth,ai-sync}/tests/test_graceful_drain.py`: positive (~0.4s in-flight HTTP `200`) and negative (post-`SIGTERM` connection refused/closed, no `SIGKILL`) drain tests using test-only handlers under real `gunicorn` / `uvicorn`.
  - **Local evidence (`development evidence only`):** `services/core` **45/45**, `services/auth` **69/69**, `services/ai-sync` **84/84** `pytest` (plus 30/30 drain repeatability); `ruff`, `format`, `mypy`, `pip-audit --strict` clean; `bash scripts/test_dockerfile_guard.sh` failed non-zero (`rc=1`, `ModuleNotFoundError: No module named 'packaging'`) as expected; `check_repo.py` 5/5; `unittest` 22/22.
- **Unit B — Slice 10 (`slice/T01-slice10`, bundle `<owner home>/t01-handover/slice-10/`):** **Done locally (`development evidence only`; self-review, not independent).**
  - Updated `docs/PROGRESS.md`, `HANDOFF.md`, `docs/LEARNING.md` (Slice 8 & 9 concepts added as `taught` with check questions, never `checked`), `docs/DATA-FLOWS.md` (F-05 `auth` -> `core` + `503 AUTH_UNAVAILABLE`, F-06 `aisync` durable idempotency), `docs/PRODUCTION-PATTERNS.md`, `docs/SERVICE-INTEGRATION.md`, and `docs/TECH-DEBT.md` (`D02` updated, `D03` verified consistent, T00.2 spike rows kept open until T04).
- **Independent Unit C (`task/T02`) & Unit D (`task/T03`) branches:** Branched independently from `origin/feat/T01-local-foundation` (`a9b5cdb`); not part of `slice/T01-slice10` (see `<owner home>/t01-handover/LATEST.md` for combined status).

### `CI NOT RUN (local only)` / not run locally
- **Hosted GitHub Actions (`CI NOT RUN (local only)` — no remote push performed):**
  - `python.yml` (`postgres:17.11` + `valkey/valkey:9.2.2` matrix checks & migrations)
  - `docker.yml` (`amd64` builds, CI startup smoke check, Trivy `CRITICAL,HIGH` image scan, `Compose foundation (CI amd64)` running `infra/compose/verify.py` including live `docker stats` at idle & light load and Valkey 9.2.2 + Celery 5.7.0 acceptance)
  - `security.yml` (`gitleaks` full-history `fetch-depth: 0` scan; `gitleaks` CLI absent locally)
  - `auth-contract.yml` (87-test dual-Django suite; `valkey-server` binary absent locally)
  - `actionlint` (absent locally; workflow YAML syntax & 40-char SHAs verified via `PyYAML` + `scripts/check_repo.py`)
- Valkey remains **CONDITIONAL (D2)** until `Compose foundation (CI amd64)` runs and passes in CI on the pushed head.

### Open questions for Claude
1. **Unit A (`a9b5cdb` history & `gitleaks`):** Now that `.gitleaksignore` no longer ignores `a9b5cdb:services/ai-sync/tests/test_idempotency.py:22`, confirm whether Sathvik should squash `a9b5cdb` + `932c00f` before merging PR #6 into `main` so `security.yml` (`fetch-depth: 0`) stays green.
2. **Unit A (`core_client.py`):** Confirm `check_core_service` returning `(503, problem_body(request_id, 503, "AUTH_UNAVAILABLE"), ...)` on `httpx`/JSON/`5xx` errors matches the intended T01/T04 client boundary.
3. **Slice 8 (`verify.py`):** Confirm `MEMORY_BUDGET_MIB = 4096.0` and measuring `measure_memory("idle")` + `measure_memory("after light load")` before `check_proxy_outage()` matches the intended CI `amd64` memory gate.
4. **Slice 9 (`docker.yml` & `uvicorn` drain):** Confirm `aquasecurity/trivy-action@57a97c7e7821a5776cebc9bb87c984fa69cba8f1 # 0.35.0` (`CRITICAL,HIGH`, `ignore-unfixed: true`, `exit-code: "1"`, `permissions: {contents: read}`) and `test_graceful_drain.py` accepting `returncode in (0, -signal.SIGTERM)` (for child `uvicorn 0.58.0` after `lifespan.shutdown()`) are acceptable.

### Exact next action for Claude
1. Review `<owner home>/t01-handover/{t01-fixes,slice-8,slice-9,slice-10}/STATUS.md`, `patches/`, and `checks/`.
2. With Sathvik's approval (and squash decision on `a9b5cdb`), fast-forward/push `slice/T01-slice10` to `feat/T01-local-foundation` to execute `python.yml`, `docker.yml` (Trivy + `Compose foundation (CI amd64)`), `security.yml`, and `auth-contract.yml`.
3. Ask Sathvik the Slice 5–9 check questions in `docs/LEARNING.md` before marking any entry `checked`.

## Earlier T01 checkpoint (Slice 7) — 18 Dec 2026, Gemini 4 Hydrogen -> Claude

**Model:** Gemini 4 Hydrogen (Medium)
**Handover bundle:** `<owner home>/t01-handover/slice-7/` (also `LATEST.md` in `<owner home>/t01-handover/`)

### Status of assigned slices
- **A (Slice 5 verification):** **Done.** Verified `66a4abf` and `7777a6b` against all Slice 5 acceptance criteria. All 14/14 CI checks passed on `7777a6b`, including `Compose foundation (CI amd64)` ([run 50161999328](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50161999328/job/154687218802)). No gaps found.
- **B (Slice 6, auth → core service credential):** **Done (self-review, not independent; awaiting Claude review).**
  - Commits pushed to `feat/T01-local-foundation`: `fb7c0c2` (`feat(T01): add auth-to-core service credential and internal check`), `5ac8cc1` (`fix(T01): run Slice 6 auth probe via launch.py for secret env`).
  - **CI amd64 evidence (`5ac8cc1`):** 14/14 checks passed on PR #6, including `Compose foundation (CI amd64)` ([run 50166619823](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50166619823/job/154703411288)), proving `auth` → `core` `GET /internal/v1/service-check` with `X-Service-Token` and `X-Request-ID` propagation, `401 SERVICE_UNAUTHORIZED` on missing/wrong token, and `404 NOT_FOUND` via Nginx `18000`.
- **C (Slice 7, Valkey/Celery acceptance & durable idempotency):** **Implemented locally on `slice/T01-slice7` (awaiting Claude review; CI NOT RUN local only).**
  - Earlier commit `a9b5cdb` was pushed to `feat/T01-local-foundation` before the local-only handover rule; CI on `a9b5cdb` had 12/14 pass and 2 fail (`infra/compose.yaml` YAML parse error in `worker`/`proxy` `depends_on`, and Gitleaks entropy alert on `services/ai-sync/tests/test_idempotency.py:22`).
  - Local branch `slice/T01-slice7` (based on `origin/feat/T01-local-foundation` at `a9b5cdb`) fixes both issues, adds `ai` to `postgres`/`bootstrap` profiles, and updates docs.
  - **Development evidence only (local arm64, `slice/T01-slice7`):** `services/ai-sync` `ruff check .` passed; `ruff format --check .` (20 files) passed; `mypy .` (19 files) passed; `pytest` **83/83 passed**; `pip-audit --strict` passed; all 6 `docker compose config -q` profiles passed; `scripts/check_repo.py` 5/5 and `scripts` 12/12 passed.
  - **NOT RUN:** Live `Compose foundation (CI amd64)` run of `slice/T01-slice7` (no push per local handover rule). Live PostgreSQL idempotency integration and live Valkey 9.2.2 + Celery 5.7.0 acceptance (`verify.py`) remain `NOT RUN` until `slice/T01-slice7` is pushed and run in CI. Valkey stays **CONDITIONAL (D2)**.

### Questions for Claude
1. **Slice 6:** Does `core/internal.py` (`InternalView` with `ServiceCredential` using `hmac.compare_digest` on `X-Service-Token` and per-view `handle_exception` returning `problem+json` `401 SERVICE_UNAUTHORIZED`) match the intended T01/T04 boundary without prematurely wiring global DRF exception handling?
2. **Slice 7:** Does `aisync.idempotency_claims` (`PRIMARY KEY (tenant_id, task_name, idempotency_key)`) + `aisync.mock_effects` committed in one `psycopg` transaction (`ON CONFLICT DO NOTHING RETURNING`) satisfy the durable, tenant-aware idempotency requirement, and is `aisync-migrate` in `infra/compose.yaml` acceptable as the T01 schema-init step before Alembic/Django models?
3. **Gitleaks:** `a9b5cdb` is in `origin/feat/T01-local-foundation` history with `valid-key-12345678` on line 22 of `test_idempotency.py`. Confirm `.gitleaksignore` entry for that synthetic test string is acceptable (or if Sathvik prefers squashing `a9b5cdb` before merge).

### Exact next action for Claude
1. Review `<owner home>/t01-handover/slice-7/STATUS.md`, `patches/`, and `checks/`.
2. Review Slice 6 (`5ac8cc1`) and Slice 7 (`slice/T01-slice7`) security & design questions above.
3. With Sathvik's approval, apply/push `slice/T01-slice7` to `feat/T01-local-foundation` to run `Compose foundation (CI amd64)` for Slice 7 Valkey 9.2.2 + Celery 5.7.0 acceptance, then proceed to Slice 8 (`docker stats` / memory) if accepted.

## Earlier T01 checkpoint — 18 Dec 2026, Codex -> Claude

**Branch and PR.** `feat/T01-local-foundation` tracks `origin/feat/T01-local-foundation`.
Implementation commit `66a4abf` contains Compose, bootstrap, secrets, Nginx and runtime
acceptance checks. At checkpoint preparation the branch was ahead one, with only
HANDOFF, PROGRESS and LEARNING modified, no untracked files. The user authorized this
separate checkpoint commit and an explicit push of the pair to draft PR #6.

**Done.** Slices 1–4 and Slice 5 implementation. Decision 46 permits only Nginx
on both networks. **Pending.** Actual full-stack CI amd64 acceptance of Slice 5.
`git show --stat 66a4abf` lists the 13 implementation, CI and architecture files.

**CI amd64 evidence.** `gh pr checks 6` returned 13 passes, zero failures and zero
skips on the prior head `3b6178d` (image builds, Python, security, migration, workflow and
repository checks). See [PR checks](https://github.com/Sathvik1533/isolutions-textile-erp/pull/6/checks).
New Compose job and live acceptance: NOT RUN when this checkpoint was prepared.

**Development evidence only.** These checks passed:
- `for profile in core auth ai cache session full; do docker compose -f infra/compose.yaml --profile "$profile" config -q || exit 1; done`
- `sh -n infra/compose/bootstrap.sh && sh -n infra/compose/init-secrets.sh && sh -n infra/compose/valkey.sh`
- `python3 -m py_compile infra/compose/launch.py infra/compose/verify.py`
- `python3 scripts/check_repo.py` (5 checks), `python3 -m unittest discover -s scripts` (12 tests), `git diff --check`.
- Fixture smoke: ran `sh <temporary-directory>/compose/init-secrets.sh` twice in
  a disposable copy. Verified 12 distinct files, 0700 parent, and expected refusal
  on the second invocation with contents preserved. No credentials created in the checkout.
- `docker buildx imagetools inspect postgres:17.11` and
  `docker buildx imagetools inspect valkey/valkey:9.2.2` supplied the index digests in Compose.
- `docker buildx imagetools inspect nginx:stable-alpine` yielded the multi-platform index pinned in Compose.
- `memory_pressure` and `vm_stat` before/after the proxy-only run. Reported free percentage 32%/36%.
  With `COMPOSE_FILE=infra/compose.yaml COMPOSE_PROFILES=full` exported:
  `docker compose -p isolutions up --no-deps --no-build -d proxy`,
  `docker compose -p isolutions exec -T proxy nginx -t`. A Python smoke invoked
  `verify.probe` on each port 18000–18002 for GET /internal/v1/sessions/introspect (404),
  POST /readyz (405) and GET /readyz (503 with upstream absent). All nine passed including
  request ID, content type and body checks.
- `docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' isolutions-proxy-1`:
  2.621 MiB / 48 MiB on arm64, upstreams absent. This is one sample.
  `docker compose -p isolutions down` completed. No project containers remain.
  Docker retained the project volumes isolutions_pgdata and isolutions_brokerdata.
- `services/core/.venv/bin/ruff check infra/compose/*.py` and
  `services/core/.venv/bin/ruff format --check infra/compose/*.py` passed after correcting
  an import order, an implicit subprocess check argument and Python formatting.
- NOT RUN: local full stack, image builds, service unit suites, local actionlint.
  At checkpoint preparation the new Compose job had not run. No existing host database was used.

**Exact next action.** Push the approved pair if still local, otherwise read
`gh pr checks 6` for the published head and inspect actual failed job logs.
Record CI measurements and any corrections. Further commits and pushes require approval.
The CI job checks backend egress, private auth-to-core probe ID propagation, secret mounts,
DB grants, Valkey policies, worker health, upstream loss, proxy memory and startup.
The transport probe uses the existing readiness endpoint; credential verification is Slice 6.
Proxy access logs omit paths, queries and headers. Raw Nginx request diagnostics are suppressed
to keep sensitive inputs out of logs. Physical-device LAN access is T03, controlled AI egress M6.
Preserve this worktree. Keep draft PR #6 open. Ask separately before each commit
and each push. The sole permitted push command is
`git push -u origin HEAD:feat/T01-local-foundation`. Commit the checkpoint separately.

**Remaining plan.** Complete all criteria in the approved Slice 5 plan in Claude's
checkpoint immediately below, including CI runtime probes, resource and hardening
settings, least-privilege grants, persistence policies and secret exposure checks.
Decision 46 is the approved network exception. Slice 6 service calls, slice 7 broker reliability, slice
8 measurements, slice 9 security/CI and slice 10 documentation remain future work.
Image scanning, durable task idempotency, conditional D2 and spike lint debt remain open.
Two new learning questions await answers in LEARNING.md.

## Latest T01 checkpoint — 18 Dec 2026, Claude → Codex (read first)

**Claude's usage window is ending. Codex continues the SAME T01 task on the SAME branch. Do not recreate the branch, redo slices 1–4, or restart planning. Do not merge PR #6.**

### State (verify with git; trust git over this text)
- **Branch** `feat/T01-local-foundation`, upstream `origin/feat/T01-local-foundation` (never main; push only with `git push -u origin HEAD:feat/T01-local-foundation`). `origin/main` is unchanged at `b3f077f`.
- **Commits on the branch (oldest first):** `78ce299` slice 1 env template · `5f858e5` decision #41 · `0d136d7` core skeleton · `5715872` core image · `11aa879` slice 2 docs · `379994a` fake-key test fix · `becbcba` decisions #42–44 · `d3712b5` auth skeleton · `bf2c1d6` auth image · `fd9b9e9` CI-first rule · `3226963` slice 3 docs · `0561174` CI-contract fixes · `e6dc69a` Gitleaks false positive · `bc27d6d` ai-sync skeleton · `3c66187` ai-sync image · `17623f9` group + import-guard Dockerfile fix · **the commit that contains this checkpoint** (docs, see `git log -1`).
- **Working tree:** clean after the handoff commit (nothing untracked that matters; `.venv`, caches and local images are git-ignored or outside the repo).
- **Draft PR #6** (`feat/T01-local-foundation` → `main`): open, **draft, do not merge**. CI evidence (CI amd64): first run on `3226963` failed 4 of 11 checks (core and auth lint/tests, Django migrations, Gitleaks), all caused by our code/config and fixed in `0561174` and `e6dc69a`; the second run on `e6dc69a` passed **all 11**. The slice 4 commits `bc27d6d`, `3c66187`, `17623f9` and the handoff commit `0761c21` were pushed afterwards: **CI amd64 evidence, all 13 checks passed on `0761c21`** (lint/format/types/tests and pip-audit for core, auth and the new ai-sync job; the three amd64 image builds; Django migrations; Gitleaks; dependency review; actionlint; repo hygiene; both `detect` jobs). Passing CI here means build and unit-level checks only: containers are not started in CI, there is no image vulnerability scan, and nothing has run against a real Valkey. The next CI result is what `gh pr checks 6` shows after the commit that records this line.
- **Ponytail "failed" indicators:** Ponytail stores no test results (only its mode, `full`). The only failures that existed were the first PR run above; they are fixed and superseded by the all-green second run. Nothing else is failing as far as actual results go.

### Completed (T01 slices 1–4)
1. `.env.example` per service (three Valkey roles, per-service DB roles, per-caller service tokens, auth lifetimes, signing key as a file path).
2. `services/core` Django 6.1.4 + DRF: fail-fast config, `/healthz` `/readyz`, JSON logs + request ID, problem+json, deny-by-default, hardened image, preload verified fork-safe.
3. `services/auth` FastAPI: bounded config (lifetimes cannot be widened), Ed25519 key loading that fails closed, async pool, probes, logs, errors, hardened image. No login (T04).
4. `services/ai-sync` FastAPI + Celery foundation: mock AI only (live refused), JSON-only, no result backend, late ack, visibility-timeout invariant, capped jittered retry policy, idempotency-key validation, one mock task, API and worker roles in one image. No LLM libraries, no signing key, no session-Valkey access (tests enforce).
5. Decisions #41–#45 in DECISIONS.md. CI fixes: mypy on tests, `pytest-cov`, CI env for Django, `.gitleaksignore` (one reviewed false positive).

### Tests (actual results)
| Where | Result |
|---|---|
| Local, development evidence only (arm64) | core 36/36 (98% cov); auth 53/53 (97%); ai-sync 65/65 (99%), also with DeprecationWarning as error; ruff, format, mypy strict clean; `pip-audit --strict` clean for all three; repo hygiene 5/5, 12 script tests |
| Local container smoke (development only) | core, auth, ai-sync API and ai-sync worker started hardened (`--read-only --cap-drop ALL --memory 256m`); probes, outage and recovery, refusals, graceful stop measured; numbers are in PROGRESS |
| CI amd64 | 11/11 green on `e6dc69a`; 13/13 green on `0761c21` (adds the ai-sync job and image build), covering build and unit-level checks only |
| Skipped / NOT RUN | everything listed under "Remaining acceptance" below |

### Remaining acceptance (do not drop, weaken or postpone; CI-first per DECISIONS #45)
- Compose stack and per-service health ordering (slice 5).
- auth → core container-to-container call with service credential and request-ID propagation (slice 6).
- **Valkey 9.2.2 + Celery 5.7.0 on a real broker in CI amd64** (slice 7): task run, retry with backoff, retry exhaustion, ETA/countdown, late-ack redelivery, worker `kill -9` recovery, broker restart, duplicate-processing safety with a **durable, tenant-aware idempotency claim in PostgreSQL** committed atomically with the business effect. Valkey stays **conditional (D2)** until all pass.
- Per-container `docker stats` at idle and light load (CI), plus host `memory_pressure` if run locally (slice 8).
- CI: pin `postgres:17.11` and `valkey/valkey:9.2.2` (python.yml still has `postgres:17` and `redis:7`), Compose integration job (amd64), container image vulnerability scan (fail on fixable high/critical), amd64 image builds, the 87-test auth regression suite (`tests/spikes/auth-contract`, both Django versions), in-flight request drain test on SIGTERM (slice 9).
- **Negative evidence for the build-time import guard** (Dockerfiles): show a build FAILS when a runtime dependency is missing (e.g. build a throwaway variant without `packaging`), and add a container **start-up** smoke check in CI, not only an image build.
- Docs: LEARNING, PROGRESS, HANDOFF, DATA-FLOWS (slice 10). Also the three T01 lint rows in TECH-DEBT concern spike code (I001 ×2, RUF012 ×7, mypy var-annotated); close them when that code is moved or linted.
- Do **not** treat 99% coverage as production-readiness proof. Never report skipped CI as passed.

### Known limitations and outstanding security checks
- No image vulnerability scan has run. No amd64 build of the new images has been observed except the CI builds of core and auth.
- In-flight drain on shutdown untested (no slow endpoint). Hung-database timeout path measured only as refused-connection locally (the 3 s ceiling is unit-tested).
- `DATABASE_URL` and broker URLs are visible through `docker inspect`; file-based secrets are a slice 5 item. psycopg pool warnings print the database host and port (no password); library loggers need control.
- `/readyz` of ai-sync checks only the broker; add PostgreSQL when it owns a table (slice 7). `AISYNC_DB_APP_PASSWORD` is unused until then. Worker has no readiness probe yet (slice 5 healthcheck).
- DRF problem+json handler and token verification arrive with identity in T04. No business table exists, by design (DECISIONS #43, #44).
- Learning: Sathvik's slice 2, 3 and 4 checkpoint answers are recorded in LEARNING.md; both slice 4 answers were correct. Nothing is marked checked without his answer.

### Approved Slice 5 plan (NOT started; one slice at a time; teach each file before changing it; ask before each commit and push)
**Compose** (`infra/compose.yaml`, project name `isolutions`, prefixed names): PostgreSQL **17.11**; **three** Valkey **9.2.2** instances (cache `allkeys-lru`; broker and session `noeviction` with AOF; a password each); services core, auth, ai-sync (api) and one Celery worker; an **internal** network only. **Acceptance:** no database or Valkey ports published to the host; HTTP ports only on `127.0.0.1`, high ports (18000, 18001, 18002); `depends_on: condition: service_healthy` using `/readyz`; per-container `mem_limit`/`cpus` and `pids_limit`; `cap_drop: ALL`, `no-new-privileges`, `read_only` with tmpfs where needed; `stop_grace_period` above the services' graceful timeouts (core 25 s, auth and ai-sync 20 s, so 40 s); least-privilege DB roles created by a bootstrap step (separate app and migrator roles per service, `auth` schema owned by auth, exactly one service migrates a table); **file-based secrets** (Compose secrets) for DB and Valkey passwords and the Ed25519 key, so nothing sensitive shows in `docker inspect`; each container gets an explicit variable allow-list (never `env_file: .env`); profiles so only needed services start; a worker healthcheck. Light local runs only (memory_pressure first, one image build at a time, hard memory caps, then `docker compose -p isolutions down`, never `-v`, never prune); the full-stack run is a CI job.
Never touch the user's Homebrew PostgreSQL (5432) and Redis (6379), or other Docker projects (two stopped `razorpay-ai-finance-controller` containers, volumes `n8n_data` and others).

### Exact next permitted action for Codex
1. `git fetch && git status -sb` (expect clean, on `feat/T01-local-foundation`, up to date with its upstream); read this section; run `gh pr checks 6`.
2. If any check is red, diagnose from the real log, fix with a small commit, ask Sathvik before committing and pushing.
3. Report the CI result to Sathvik and **ask for approval to start Slice 5**. Do not start it, merge PR #6, or open other PRs without his approval.
4. Execution rules still apply: CI-first (DECISIONS #45), teach incrementally, no paid features, no deployment, Docker Resource Saver is enabled.

## Earlier takeover checkpoint — 18 Dec 2026, Codex → Claude

Read this section before resuming older plans. T00.2 is complete. Do not rerun its implementation or recreate the repo.

- **Local checkout** — After PR #5 is merged, work from `main`: `git switch main && git merge --ff-only origin/main`. The local branches `docs/T00-coderabbit-config` and `chore/T00-coderabbit-review` are then redundant and were deliberately not deleted. Feature branches get **no upstream to `origin/main`**: admin bypass would let a plain `git push` reach main. Push with `git push -u origin HEAD:<branch-name>`.
- **GitHub** — PRs #1–#5 merged by merge commit (PR #4 `f0a7fe7`; PR #5 merged on 18 Dec 2026 after Sathvik's approval, see `git log`). Nothing paid is enabled.
- **Docker and host, verified 18 Dec 2026** — Docker Desktop 4.50.0, engine 28.5.1, Compose v2.40.3, `hello-world` passed. Inside the VM: `aarch64`, 4 CPUs, 3.83 GiB memory (4 GB cap), exactly 1 GiB swap. Kubernetes: no `k8s_` containers and no kube config (the setting is not stored in the settings file, so "disabled" rests on defaults). Resource Saver: **NOT VERIFIED** from files; check Settings → Resources. Image platforms checked with `docker buildx imagetools inspect`: `postgres:17.11` and `17.12`, `valkey/valkey:9.2.2` (+ `-alpine`), `python:3.13.16-slim` (same digest as `-slim-trixie`) all publish **linux/arm64 and linux/amd64**. The planned Azure VM (B2als v2, AMD) is amd64; CI on ubuntu-latest is amd64, which gives amd64 evidence. Azure size availability and price remain NOT VERIFIED (O07). Full digests are recorded when T01 locks images.
- **Do not touch** — The user's Homebrew PostgreSQL 17 (host port 5432) and Redis (6379) are running and are not ours. Docker holds unrelated pre-existing resources from other projects (2 stopped containers, several images, 3 volumes, 1 custom network). T01 uses the Compose project name `isolutions`, prefixes its own names, publishes **no database or Valkey ports to the host** (internal network only; HTTP ports bound to 127.0.0.1 on high ports), and never runs `docker system prune` or `compose down -v` outside its own project.
- **Host memory pressure at baseline** — The Mac has 8 GB RAM. macOS already had about 12.5 GB of swap in use with ~800 MB free, and the largest users were Chrome (~1.7 GB) and VS Code (~1 GB). Run `memory_pressure` and `vm_stat` before and after every measurement, close heavy apps first, and treat timing results as noisy. Container memory numbers (`docker stats`) are valid for the 4 GB development budget only. They are not Azure evidence (that is T32).
- **Gate before T01: CLEARED 18 Dec 2026.** Sathvik stated that I solutions.Aiii qualifies for Docker Desktop Personal under its small-business free-use terms (owner statement, not verified by Claude). Colima is no longer needed.
- **Working rules confirmed by Sathvik, 18 Dec 2026** — (a) Resource Saver: **enabled**, owner confirmed 18 Dec 2026. (b) Mac memory: check `memory_pressure` before heavy operations; record baseline and peak; do not run unneeded services at once (Homebrew PostgreSQL and Redis stay running and untouched); build images one at a time if needed; watch container limits and OOM kills; label each failure as an **application defect** or **local resource exhaustion** with evidence. Never weaken an acceptance criterion or change the architecture because of local hardware limits: record the limit and, if needed, rerun on CI (amd64) or ask. (c) A missing hosted CodeRabbit review does **not** block work when the alternative review (`/review-pr` or equivalent) and the required CI checks pass. Paid CodeRabbit features, Autofix, repairs and merge automation stay disabled.
- **Completed security** — R10 authoritative Auth/PostgreSQL verification on every protected request; unknown status → 503. R8 zero grace, strict refresh rotation and reuse revocation. D13/D14 approved. Both Django versions passed 87/87 in normal and deprecation-error modes on main. Test links and measured latency are in PROGRESS and AUTH-ARCHITECTURE.
- **Outstanding scope** — M0 remains open for T27 evidence. D6 and D12 pending Mama, non-blocking for backend foundation. T01 has NOT started. T03 owns themes, T04 owns mobile login and real single-flight/storage behavior. ERP integration, networking, isolation and load evidence stay in assigned tasks.
- **Latest CodeRabbit direction** — user switched from ERP-only configuration to one reusable public central policy for all repositories. Published https://github.com/Sathvik1533/coderabbit at `9453b07`. Local clone is `<owner home>/coderabbit-global`. V2 policy validated. Its DEVELOPER-SETUP.md is local and uncommitted.
- **Actual account state** — signed-in Chrome access worked. Triage → PR Automations showed no saved automations. Auto-fix readiness reported “Coding Agent billing required.” The user has a 14-day trial. Trial review access does not establish available Agent credits. No paid usage, repair automation or merge automation was enabled. Spending authorization remains unanswered.
- **Activation limits** — central policy requires CodeRabbit App access to the central and target repos. Local repo configs replace central settings unless inheritance is enabled. Actual central-policy adoption and hosted review have NOT been verified. **Update 18 Dec (Claude):** the App is installed (it commented on PR #4, 17 Dec 15:34 UTC) but skips automatic review because the repo has fewer than 10 stars; that run used defaults and predates the central policy. Reviews need a manual `@coderabbitai review`. Never tick its "Autofix" box (paid Agent usage). PRs #1–#4 have no actual CodeRabbit review. The public file cannot grant write/merge permissions.
- **PR #5 contents** — `.coderabbit.yaml` (now `inheritance: true`, no same-path clash with the central `**/*` rule), `.github/workflows/coderabbit.yml`, `docs/CODE-REVIEW.md`, PR template, AGENTS/CLAUDE/CICD/LEARNING/PROGRESS/TASKS/HANDOFF updates, and the VERSION-PINS correction (simplejwt row replaced by PyJWT/cryptography/httpx; licence line fixed). The older revision-2 spike tables keep simplejwt on purpose as history.
- **Exact next action** — Open a **fresh session** and run `/resume-development`. It must: read this file, `git fetch`, `git switch main && git merge --ff-only origin/main`, confirm a clean tree and that no `*T01*` branch exists, take a baseline (`memory_pressure`, `docker ps -a`, `docker volume ls`, `docker images`), then `git switch -c feat/T01-local-foundation` and follow the **Approved T01 plan** below one slice at a time, teaching each service before changing it. Do not start login (T04), mobile (T03) or any other task. Keep billing, Autofix and automated repairs disabled. Ask Sathvik before merging any PR.
- **Validation for PR #5 files** — official V2 schema validation PASS for the ERP and central files, merge simulated (no same-path replacements), `scripts/check_repo.py` 5/5, 12 script tests, `git diff --check`. Hosted Actions result: see PR #5.

## Engineering checkpoint
| Field | Value |
|---|---|
| Updated | 18 Dec 2026, Claude Code, M0 closing / M1 not started. |
| Status | T00.2 verified and closed. M0 remains open for T27 business evidence. D6 device matrix and D12 tenant identification await Mama. Neither blocks local backend work. M1/T01 not started. |
| Integration | Main at `f0a7fe7` after PR #4. Files identical to the approved T00.2 baseline plus the PR #4 docs. |
| Decisions | ADR-37 approved including strict rotation and authoritative checks. D7 provisional. Valkey conditional on T01. Login direction approved for T03 themes and T04 login. |
| Verification | Both Django versions passed 87/87 in both modes on main (run 50086742309); CI and Security on `f0a7fe7` passed. Service CI jobs skipped (no services). No production, device or load tests. No actual CodeRabbit review yet (App installed; auto review skipped, <10 stars). |
| NOT RUN | Claude-Mem first capture; graphify graph build (becomes meaningful once T01 creates code); `/hooks` check that ECC hooks are off (see docs/AGENT-TOOLKIT.md); CodeRabbit central-policy effectiveness check (`@coderabbitai configuration`, needs approval to post); Docker Resource Saver setting; real ERP verifier; separate-container networking (T01); production load (T32). |
| Known issues / blockers | Commit `cf358cb` on `main` shows a college email (force-push rewrite blocked; Sathvik to decide). GitHub MCP token invalid (`gh` used). Business decisions O01–O16 open. Mama has not reviewed the public release of internal docs. |
| Changes | PR #5 on `docs/T00-coderabbit-config` (see above). |
| **Exact next action** | See the latest takeover checkpoint (bullet "Exact next action"), then the Approved T01 plan below. |

## M1/T01 — fresh session, local backend only

After the documentation PR is reviewed, use the latest protected main. If the docs PR is still open, read its checkpoint separately and keep T01 based on main. Stop on unexpected changes, a divergent branch or an existing T01 branch. Resume existing work instead of overwriting it.

```sh
git status -sb
git stash list
git fetch origin
git switch main
git merge --ff-only origin/main
git log --oneline -5
git branch -a --list '*T01*'
git switch -c feat/T01-local-foundation
```

Read AGENTS.md, this checkpoint, ENGINEERING-WORKFLOWS §14, TASKS (all T01 rows), VERSION-PINS, AUTH-ARCHITECTURE, SERVICE-INTEGRATION, TECH-DEBT, NFR-SLO and RELEASE-CHECKLIST. Inventory existing scaffolds and tool versions first. Reuse the repo. Start with local Compose health checks for Auth, Core and AI/sync using separate Poetry environments and locks. Use only synthetic fixtures. Verify real container networking and resource limits, measure memory, check PostgreSQL 17, isolated Valkey roles and Celery delivery/retry/recovery, correlated logs, CI and dependency scans. No deployment or spending.

### Approved T01 plan (18 Dec 2026) — one task, small slices, commit per slice
1. **Config and secrets:** rewrite `.env.example` per service (move JWT lifetime to auth, Valkey naming, session instance); fail fast on missing secrets; nothing real in Git.
2. **`services/core`:** Django 6.1.4 + DRF, no Simple JWT. `/healthz`, `/readyz` (bounded DB timeout), JSON logs with request ID, psycopg pool, gunicorn graceful shutdown, multi-stage image (Poetry only in the builder), non-root, pip-audit/ruff/mypy/pytest. Keep the three T01 lint rows in TECH-DEBT closed.
3. **`services/auth`:** FastAPI skeleton, no login. Health/readiness, same log format, Ed25519 key loading that fails if absent. PostgreSQL stays the authoritative session source.
4. **`services/ai-sync` + Celery:** FastAPI skeleton (mock AI mode only) and one Celery worker.
5. **Compose:** PostgreSQL 17.11, **three** Valkey 9.2.2 instances (cache evictable; broker and sessions no-eviction with persistence), internal network, `service_healthy` ordering, memory/CPU limits, `cap_drop: ALL`, no-new-privileges, `stop_grace_period`, least-privilege DB roles.
6. **Container-to-container proof:** auth → core call over the Compose network with a service credential; request ID follows. No in-process shortcuts.
7. **Valkey/Celery acceptance (ADR-34, D2):** separate *pending*, *unacknowledged*, *completed* and *acknowledged* jobs when killing a worker (`kill -9` mid-task, late ack) and restarting the broker; retry with backoff and jitter; ETA; repeated execution must not duplicate a business effect (idempotency key). Any failure keeps Valkey conditional.
8. **Memory:** `docker stats` at idle and light load for all containers, three Valkey roles included, against the 4 GB budget; also host `memory_pressure`; watch restarts and OOM kills. Report it as development evidence only.
9. **CI:** Valkey 9.2.2 and Postgres 17.11 in `python.yml` (currently `redis:7` and unpinned `postgres:17`), a Compose integration job (amd64), real pip-audit.
10. **Docs:** LEARNING, PROGRESS, HANDOFF, DATA-FLOWS; teach each service (problem, why the file exists, snippets, cumulative flow, failures, how to verify) *before* changing it. Skipped CI is never reported as passed.

T03 owns theme tokens and device preview. T04 owns login, secure client single-flight, lost-response recovery and service regression transfer. Keep the ERP verifier mocked until the signed integration contract. Production load tests remain T32.

## What to tell Mama
One app ecosystem: desktop Textile ERP on SQL Server; cloud PostgreSQL for read models and app-owned data; Android/iOS React Native Expo; React TypeScript website. One identity, one permission model, one reporting contract, shared preferences and AI credits. Desktop source remains authoritative. Bidirectional sync is **data ownership aware**, not unrestricted database mirroring. Mobile reports are read-only; AI Smart Entry saves verified application-owned drafts/approved spreadsheet staging, not posted ERP stock. ERP write commands stay disabled until signed transaction contract and parity/security tests.
Cloud pilot target ₹5,000/month including assumed tax; Azure VM + managed Azure PostgreSQL primary; free/local development first; Supabase review at 20 clients, no automatic duplicate production DB. AI and communication costs separate. All performance/cost numbers hypotheses, no release evidence yet.
## Non-negotiable: temporary schema
Desktop and website table definitions will arrive later. No guessed SQL Server or final business schema. Use temporary synthetic fixture models/mocks and canonical versioned DTOs, behind adapters; clearly label TEMP. When approved schema arrives, import actual mapping and definitions under migration review; don't copy/paste dialect-specific SQL or blindly replace deployed tables. Cloud-owned sessions, preferences, audit, credits, outbox and staging have separate lifecycle. See docs/API-SCHEMA-CONTRACT.md.
## The three AI experiences
AI-01 Speak to ERP (voice/text navigation, report/filter discovery); AI-02 verified business intelligence (summaries, drill-down, comparison, insights); AI-03 Smart Entry & Work Automation (voice/photo/manual to approved 11-field spreadsheet and export/reminder drafts). Desktop-only exception assistant candidate and optional training assistant require approval before implementation. Common API, not four separate AI systems.
## Mandatory Mama domain workflow
Dynamic reports and permissions from approved configurations; manual Search; full-width filters; stable result snapshot, dynamic grid, exports, communications, admin and audit. Collect piece-level actual IDs, quality, design, colour, meters and other configured fields in ordered JSON; summary-first then expand, group or page on demand; AI never invents records. Example 5 pieces = 534.25 m, not 500 m. Manual drill-down free.
## Use with Claude
Extract the complete ZIP into a private repo. Open repo in VS Code/terminal and start Claude Code at repo root. Use CLAUDE.md (uppercase official project memory file, not .claude.md). For Claude browser chat, attach the ZIP/extracted relevant docs if supported; the agent must actually read them. This handoff alone is orientation, not all requirements.
### First prompt (copy)
You are the senior implementation engineer for iSolutions Textile ERP. Read README.md, CLAUDE.md, AGENTS.md, PRD.md, TECH-STACK.md, STAGES.md, MILESTONES.md, docs/DECISIONS.md, docs/NFR-SLO.md, docs/MOBILE-ENGINEERING.md and docs/RELEASE-CHECKLIST.md. Use referenced detailed documents only as needed. Reconcile latest decisions over older proposals. Do not build the entire app in one turn. Start M0/T00: inventory repo and tools, create a plan for local-only scaffold, identify blockers (temporary source schema, ERP verifier, manifest and actual 11-column spreadsheet), propose dependency/version locks and acceptance tests. Do not purchase, deploy, change DNS, use real client data, modify desktop ERP, or enable ERP business writes. Report files changed and tests actually run. Wait for review of M0 before implementing M1. Use English code/documents and Hinglish status explanations.
### Resume prompt
Read CLAUDE.md, docs/DECISIONS.md and docs/PROGRESS.md. Inspect Git diff and last commit, read only docs relevant to next task, run existing tests, implement next approved task only. Report evidence and update PROGRESS.md. Never assume a task is complete because a prior chat said so.
## Status
Local backend foundation and mocks may proceed. Production remains gated. Stakeholder decisions and evidence outstanding are in docs/DECISIONS.md.


## Mobile production requirements (mandatory)
Expo release development builds, physical Android/iOS matrix, Jest/RNTL and Maestro, GitHub Actions protected CI, EAS Build/Submit/Update candidate, signed binaries/rollout/rollback; Azure Monitor/OpenTelemetry, Sentry and redacted Langfuse, verified backup/PITR restore, privacy and app-store reviews, real-world 1M/10M dataset and security/load testing. See NFR-SLO, TEST-STRATEGY, CICD, OBSERVABILITY-RECOVERY, PRIVACY-COMPLIANCE and APP-STORE-RELEASE. Every feature needs evidence; 99.5% pilot availability proposed, 99.9% only growth objective contingent on architecture/budget. No production-ready guarantee.
## Domain confirmed
I solutions.Aiii; isolutionsaiii.com is primary official website/email. isolutionsaiii.in is separately registered, redirect-only to .com, not a subdomain. Both Hostinger; no transfer, preserve MX/SPF/DKIM/DMARC, no nameserver switch. Redirect not configured/verified. Planned erp/api/staging subdomains on .com only. Hostinger/MilesWeb VPS considered, not purchased; Azure ERP hosting baseline stays. See DOMAIN-DNS for supervised redirect checklist.
