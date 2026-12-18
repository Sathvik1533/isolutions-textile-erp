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
You are the BUILDER on the iSolutions Textile ERP repo (github.com/Sathvik1533/isolutions-textile-erp). Claude reviews everything you build, in a separate session that Sathvik starts with /resume-development. That session reads HANDOFF.md first, so the "Review request" you leave there is how Claude finds your work.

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
Update the "Review request (builder to Claude)" section at the TOP of HANDOFF.md exactly as docs/TASK-BRIEF-TEMPLATE.md section 9 says: PR link and head SHA, commands for Claude to re-run, the acceptance table with evidence, what you did NOT verify, open questions, estimate versus actual, your model. Commit it. If a design question blocks you, write it under "Questions for Claude" and stop on that point; do not guess.
```
