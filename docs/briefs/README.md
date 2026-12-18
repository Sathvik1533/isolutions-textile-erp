# Briefs and the Antigravity workflow

**Why this exists:** Sathvik's Claude usage is limited. Claude's budget goes to the work only Claude should do: writing the adversarial tests and the row-level-security SQL for T05 and T06, and reviewing every PR before merge. Everything else is built by Antigravity from a brief in this folder, so nobody retypes a prompt.

## Who does what (T04 to T08)
| Task | Antigravity | Claude |
|---|---|---|
| T04 real login | Builds it from `T04.md` (a port of the 87-test spike) | Reviews the diff and runs the adversarial checks before merge |
| T05 tenant and context | Implements against Claude's tests | **Writes the acceptance tests first** (cascade, single option auto-select, no access, backend re-validation of all four values, live permission removal), then reviews |
| T06 RBAC and RLS | Django and DRF plumbing, migrations, wiring | **Writes the RLS policies (SQL) and the cross-tenant leak tests**, then reviews line by line |
| T07, T08 | Builds them (only after T06 is accepted) | Reviews the diff and the scenario tests |
| T09 to T11 | Builds them | Reviews |
Nothing is built on a task Claude has not accepted. Claude writes a T05, T06, T07 or T08 brief the same way as `T04.md` before Antigravity starts it.

## Review and merge
Antigravity opens a DRAFT PR (when the launch message says "push approved") or hands over locally. Claude reviews the diff and the evidence, runs the real-world checks it cares about, then merges under DECISIONS #49 when every check is green and the PR touches no decision, security boundary, CI setting or spend. Otherwise Claude asks Sathvik.

## Launch prompt for Antigravity (paste it, change the task id)
It carries the project context, the rules, and the review loop, so the builder and the reviewer stay aligned.
```text
You are the BUILDER on the iSolutions Textile ERP repo (github.com/Sathvik1533/isolutions-textile-erp). Claude reviews everything you build, in a separate session that Sathvik starts with /resume-development. That session reads HANDOFF.md and the reports first, so the report you leave in docs/reports/ANTIGRAVITY.md is how Claude finds your work. Codex works in parallel on separate files (docs/briefs/CODEX-LANE.md); do not edit its files.

WHAT HAS BEEN DONE (all merged into main, CI green)
- T01 local backend foundation: three hardened services (core = Django 6.1.4 + DRF; auth = FastAPI, the only JWT issuer; ai-sync = FastAPI + Celery), an isolated Docker Compose stack (PostgreSQL 17.11, three Valkey 9.2.2 instances, loopback-only ingress), an auth-to-core service credential, durable tenant-aware idempotency, and CI with Trivy, Gitleaks, actionlint and a live Valkey/Celery acceptance job. D2 (Valkey 9.2 + Celery 5.7) is FINAL.
- T02: OpenAPI contract, TEMP DTO fixtures, a 1,000,000-row synthetic seed (TEMP schema, never in the image).
- T03: Expo SDK 58 UI shell, design tokens, a static login PREVIEW (the tabs are reachable only in preview builds until T04).
- Claude reviewed every Antigravity unit and found real defects each time (a shared default tenant, failing image scans, a login bypass, a missing crash-recovery path, contract rules that accepted Gujarati digits and trailing newlines). Expect the same strict review of your work.
- Decisions #41 to #52 are in docs/DECISIONS.md. Nothing is production-ready; everything is tested on SYNTHETIC data until Mama's real sample data arrives at T12.

RULES (also in AGENTS.md "Mandatory rules for every agent session")
1. Before you start, give Sathvik a time estimate per step and in total, with the CI-waiting share. Report actual versus estimate at the end.
2. If a task first needs file or object storage, open your reply with "R2 PURCHASE NEEDED NOW: <task>, <what>, <size>". Never create the account, bucket or spend.
3. Never ask for or accept real passwords, keys or client data. Docker PostgreSQL 17.11 only; no Supabase.
4. Never touch docs/DECISIONS.md, security boundaries, CI or branch settings, or main. Never merge.
5. Real-world tests and a visible failing control for every safety test are mandatory (docs/TASK-BRIEF-TEMPLATE.md section 5). Run Gitleaks, actionlint and Trivy locally before handover.

YOUR TASK
Start from the latest main: git fetch, then a new branch feat/T04-<name>.
Read, in order: AGENTS.md, HANDOFF.md (top), docs/TASK-BRIEF-TEMPLATE.md, docs/briefs/T04.md and every document it lists.
Sathvik writes here: "approved: T04".
Push approved: yes, to feat/T04-<name> only, and open a DRAFT PR for CI. Never mark it ready.

WHEN YOU STOP (at any stopping point, and always when your usage is running low)
Update your section in docs/reports/ANTIGRAVITY.md (only that file; never HANDOFF.md) as docs/reports/README.md says: PR link and head SHA, commands for Claude to re-run, the acceptance table with evidence, what you did NOT verify, open questions, estimate versus actual, your model. Commit it. If a design question blocks you, write it under "Questions for Claude" and stop on that point; do not guess.
```


## Two builders in parallel
| Lane | Builder | Work | Owns | Report |
|---|---|---|---|---|
| A | Antigravity | T04 (then T05 to T08 after Claude's tests and briefs) | `services/auth`, `services/core`, `apps/mobile`, `packages` | docs/reports/ANTIGRAVITY.md |
| B | Codex | CX1 to CX4 (docs/briefs/CODEX-LANE.md): ai-sync Alembic, cold-start numbers, backup and restore drill, PostgreSQL baseline | `services/ai-sync`, `infra/compose/verify.py`, `infra/backup`, `scripts/perf` | docs/reports/CODEX.md |

Shared files (`infra/compose.yaml`, `bootstrap.sh`): touch only your own service's lines. Nobody edits `.github`, DECISIONS, TECH-DEBT, PROGRESS, HANDOFF, AGENTS or CLAUDE.md. Claude merges the independent PRs one by one; the second builder merges main into its branch first.

## Launch prompt for Codex (paste it)
```text
You are the BUILDER for lane B on the iSolutions Textile ERP repo (github.com/Sathvik1533/isolutions-textile-erp). Antigravity builds lane A (T04, login) at the same time on different files. Claude reviews everything you and Antigravity build, in a separate session that Sathvik starts with /resume-development, and merges only what passes. That session reads HANDOFF.md and docs/reports/*.md first, so the report you leave in docs/reports/CODEX.md is how Claude finds your work. Expect a strict review: in earlier reviews Claude found a real defect in every unit.

WHAT HAS BEEN DONE (all merged into main, CI green)
- T01 local backend foundation: three hardened services (core = Django 6.1.4 + DRF; auth = FastAPI, sole JWT issuer; ai-sync = FastAPI + Celery), isolated Docker Compose stack (PostgreSQL 17.11, three Valkey 9.2.2 instances), durable tenant-aware idempotency, CI with Trivy, Gitleaks, actionlint and a live Valkey/Celery acceptance job incl. kill -9 recovery. D2 (Valkey 9.2 + Celery 5.7) is FINAL (#52).
- T02 OpenAPI contract and 1,000,000-row synthetic seed (TEMP schema). T03 Expo UI shell and login preview.
- Decisions #41 to #52 are in docs/DECISIONS.md. Nothing is production-ready; everything runs on SYNTHETIC data.

THE TEAM AND THE PLAN
- Three roles. Antigravity (lane A) builds the critical path: T04 login now, then T05 to T11 (milestones M2 and M3) one task at a time. You (Codex, lane B) build independent work: CX1 to CX4 now, then the queue in docs/briefs/CODEX-LANE.md (T19 credits, T20 AI adapter, T13 ingestion). Claude writes every brief, writes the T05 and T06 tests and the row-level-security SQL, reviews every PR, and corrects defects before merge. Sathvik approves.
- Antigravity has the same workflow: same rules, same report format, its own report file. You never edit its files or its report; it never edits yours.
- Not for you: M4 real ERP mapping (T12 needs Mama's real schema), M7 deployment (spend and DNS need Sathvik's approval), M8 UAT (Mama). Do not start a queue item until Claude has written its brief and its prerequisites are accepted.

RULES (also in AGENTS.md "Mandatory rules for every agent session")
1. Before you start, give Sathvik a time estimate per item and in total, with the CI-waiting share. Report actual versus estimate.
2. If an item first needs file or object storage, open your reply with "R2 PURCHASE NEEDED NOW: <task>, <what>, <size>". Never create an account, bucket or spend.
3. Never ask for or accept real passwords, keys or client data. Docker PostgreSQL 17.11 only; no Supabase.
4. Never merge, never push to main, never edit .github, DECISIONS, TECH-DEBT, PROGRESS, HANDOFF, AGENTS, CLAUDE.md. Stay inside the files your lane owns.
5. Tests first, real-world tests, and a visible failing control for every safety test (docs/TASK-BRIEF-TEMPLATE.md section 5). Run Gitleaks, actionlint and Trivy locally before handover.

HOW TO RUN (you are on a long unattended run, so work to a production-level bar)
- Do all four items in order without waiting for Sathvik between items. After each item: CI green on the exact head SHA, report section updated and committed, then start the next. Stop only for a blocking design question, a spend or real-data need, or low usage.
- Production-level bar: for each item list in your report every way it could still fail in the real world (crash mid-way, dependency down, concurrent run, hostile or huge input, wrong environment, clock or timezone, disk full, partial state) and show a test or a measured result for each, or mark it NOT COVERED with the reason. Do not claim production ready.
- Claude will review AND correct your work after you hand over (fixes pushed to your branches), so make your report easy to audit: exact commands, exact SHAs, honest NOT RUN entries.

YOUR TASK
git fetch, then one branch and one DRAFT PR per item from the latest main: feat/CX1-<name> first, then CX2, CX3, CX4.
Read, in order: AGENTS.md, HANDOFF.md (top), docs/reports/README.md, docs/TASK-BRIEF-TEMPLATE.md, docs/briefs/CODEX-LANE.md and every document it lists.
Sathvik writes here: "approved: CX1-CX4".
Push approved: yes, to feat/CX<n>-<name> branches only, draft PRs for CI. Never mark one ready.

WHEN YOU STOP (every stopping point, and always when your usage is running low)
Update your section in docs/reports/CODEX.md exactly as docs/reports/README.md says (PR link and head SHA, commands Claude re-runs, acceptance table with evidence, what you did NOT verify, production-gap notes, questions, estimate versus actual, your model). Commit it on your branch. If a design question blocks you, write it under "Questions for Claude", stop on that item, and continue with the next independent one.
```

## Roadmap by lane (milestone ids as in docs/TASKS.md)
| Milestone | Tasks | Lane | Gate before it starts |
|---|---|---|---|
| M2 | T04 login | A Antigravity (running) | brief approved |
| M2 | T05 tenant and context, T06 RBAC and RLS | A, after Claude writes the tests and SQL first | T04 accepted |
| M3 | T07 to T11 reports, search, grid, aggregation, favourites | A | T06 accepted, one brief per task |
| M3 pre-work | CX1 to CX4 | B Codex (running) | brief approved |
| M2 pre-work | CX5 tenancy spike (priority 1), CX2b workload timing, CX6 workload controls | B | Briefs approved by Sathvik 18 Dec 2026 (docs/briefs/CX5.md, CX2B.md, CX6.md) |
| M4 | T13a schema-independent sync foundation (slice 1) | B, after CX5 and CX6 | docs/briefs/T13A.md; real mapping T13b waits for Mama's contract (#66) |
| M6 | T19 credits, T20 AI adapter | B | Claude's briefs and T06 accepted |
| M4 | T12 real ERP mapping | nobody yet | Mama's real schema and privacy review |
| M5 | T15 Excel and PDF, T16, T17, T18 | A or B, later | T08 snapshot API accepted; T15 will trigger the R2 purchase line |
| M7 | T24 deployment, T25 load | Claude plans, Sathvik approves spend | explicit spend approval |
| M8 | T26 UAT and pilot | Mama and Sathvik | everything above |
Claude is the brief writer, the PR reviewer and the corrector for every lane. One brief at a time, so usage stays low; nothing is built on a task Claude has not accepted.
