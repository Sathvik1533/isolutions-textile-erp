# I solutions.Aiii — Textile ERP V1 portable handoff (revision 1.1, 17 Dec 2026)
<!-- ENGINEERING CHECKPOINT — update at the end of every task/session (see AGENTS.md "Session end") -->
## Latest takeover checkpoint — 18 Dec 2026, Codex → Claude

Read this section before resuming older plans. T00.2 is complete. Do not rerun its implementation or recreate the repo.

- **Local checkout** — branch `docs/T00-coderabbit-config` (PR #5, docs and configuration only), created from main `f0a7fe7` on 18 Dec 2026. A backup of the pending work existed before the switch and matched byte for byte afterwards. The old local branch `chore/T00-coderabbit-review` is now redundant and was not deleted. The branch has **no upstream on purpose**: admin bypass would let a plain `git push` reach main. Push with `git push -u origin HEAD:docs/T00-coderabbit-config`.
- **GitHub** — PRs #1–#4 are merged. PR #4 merged by merge commit `f0a7fe7` on 17 Dec 19:08 UTC (checks: hygiene, actionlint, secret scan, dependency review passed; CI and Security on main passed afterwards). PR #5 holds the CodeRabbit configuration, handoff updates, restored not-run items and the stale pin correction. Do not merge PR #5 without Sathvik's approval. Nothing paid is enabled.
- **Docker and host, verified 18 Dec 2026** — Docker Desktop 4.50.0, engine 28.5.1, Compose v2.40.3, `hello-world` passed. Inside the VM: `aarch64`, 4 CPUs, 3.83 GiB memory (4 GB cap), exactly 1 GiB swap. Kubernetes: no `k8s_` containers and no kube config (the setting is not stored in the settings file, so "disabled" rests on defaults). Resource Saver: **NOT VERIFIED** from files; check Settings → Resources. Image platforms checked with `docker buildx imagetools inspect`: `postgres:17.11` and `17.12`, `valkey/valkey:9.2.2` (+ `-alpine`), `python:3.13.16-slim` (same digest as `-slim-trixie`) all publish **linux/arm64 and linux/amd64**. The planned Azure VM (B2als v2, AMD) is amd64; CI on ubuntu-latest is amd64, which gives amd64 evidence. Azure size availability and price remain NOT VERIFIED (O07). Full digests are recorded when T01 locks images.
- **Do not touch** — The user's Homebrew PostgreSQL 17 (host port 5432) and Redis (6379) are running and are not ours. Docker holds unrelated pre-existing resources from other projects (2 stopped containers, several images, 3 volumes, 1 custom network). T01 uses the Compose project name `isolutions`, prefixes its own names, publishes **no database or Valkey ports to the host** (internal network only; HTTP ports bound to 127.0.0.1 on high ports), and never runs `docker system prune` or `compose down -v` outside its own project.
- **Host memory pressure at baseline** — The Mac has 8 GB RAM. macOS already had about 12.5 GB of swap in use with ~800 MB free, and the largest users were Chrome (~1.7 GB) and VS Code (~1 GB). Run `memory_pressure` and `vm_stat` before and after every measurement, close heavy apps first, and treat timing results as noisy. Container memory numbers (`docker stats`) are valid for the 4 GB development budget only. They are not Azure evidence (that is T32).
- **Gate before T01** — Docker Desktop Personal is configured. Sathvik has **not yet stated** that the company is eligible under Docker's free-use terms. T01 starts after that statement. Fallback: Colima (free, open source) if not eligible.
- **Completed security** — R10 authoritative Auth/PostgreSQL verification on every protected request; unknown status → 503. R8 zero grace, strict refresh rotation and reuse revocation. D13/D14 approved. Both Django versions passed 87/87 in normal and deprecation-error modes on main. Test links and measured latency are in PROGRESS and AUTH-ARCHITECTURE.
- **Outstanding scope** — M0 remains open for T27 evidence. D6 and D12 pending Mama, non-blocking for backend foundation. T01 has NOT started. T03 owns themes, T04 owns mobile login and real single-flight/storage behavior. ERP integration, networking, isolation and load evidence stay in assigned tasks.
- **Latest CodeRabbit direction** — user switched from ERP-only configuration to one reusable public central policy for all repositories. Published https://github.com/Sathvik1533/coderabbit at `9453b07`. Local clone is `/Users/k.sathvik/coderabbit-global`. V2 policy validated. Its DEVELOPER-SETUP.md is local and uncommitted.
- **Actual account state** — signed-in Chrome access worked. Triage → PR Automations showed no saved automations. Auto-fix readiness reported “Coding Agent billing required.” The user has a 14-day trial. Trial review access does not establish available Agent credits. No paid usage, repair automation or merge automation was enabled. Spending authorization remains unanswered.
- **Activation limits** — central policy requires CodeRabbit App access to the central and target repos. Local repo configs replace central settings unless inheritance is enabled. Actual central-policy adoption and hosted review have NOT been verified. **Update 18 Dec (Claude):** the App is installed (it commented on PR #4, 17 Dec 15:34 UTC) but skips automatic review because the repo has fewer than 10 stars; that run used defaults and predates the central policy. Reviews need a manual `@coderabbitai review`. Never tick its "Autofix" box (paid Agent usage). PRs #1–#4 have no actual CodeRabbit review. The public file cannot grant write/merge permissions.
- **PR #5 contents** — `.coderabbit.yaml` (now `inheritance: true`, no same-path clash with the central `**/*` rule), `.github/workflows/coderabbit.yml`, `docs/CODE-REVIEW.md`, PR template, AGENTS/CLAUDE/CICD/LEARNING/PROGRESS/TASKS/HANDOFF updates, and the VERSION-PINS correction (simplejwt row replaced by PyJWT/cryptography/httpx; licence line fixed). The older revision-2 spike tables keep simplejwt on purpose as history.
- **Exact next action** — (1) Sathvik states whether the company is eligible for Docker Desktop Personal (free-use terms) and reviews PR #5. (2) Fresh session: run `/resume-development`, then `git switch main && git merge --ff-only origin/main` and `git switch -c feat/T01-local-foundation`. (3) Follow the **Approved T01 plan** below, one slice at a time. Do not start login (T04), mobile (T03) or any other task. Keep billing, Autofix and automated repairs disabled.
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
