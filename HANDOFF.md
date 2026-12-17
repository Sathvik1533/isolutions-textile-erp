# I solutions.Aiii — Textile ERP V1 portable handoff (revision 1.1, 17 Dec 2026)
<!-- ENGINEERING CHECKPOINT — update at the end of every task/session (see AGENTS.md "Session end") -->
## Engineering checkpoint
| Field | Value |
|---|---|
| Updated | 2026-12-17 IST by Claude Code (Opus 5.5) |
| Milestone / task | M0 foundation pending PR merges (#1 T00g, #2 T00h); S0 version pins (O11) proposed on `chore/S0-version-pins`, awaiting approval D1–D7 in docs/VERSION-PINS.md |
| Branch / latest commit | `chore/T00g-session-workflow` (see PR) on top of `main` @ `49d5665`. Repo: https://github.com/Sathvik1533/isolutions-textile-erp (PUBLIC, `main` protected: hygiene + actionlint + Gitleaks required, no force-push/deletion) |
| This session's changes | `AGENTS.md` (concise session discipline, API style), `docs/ENGINEERING-WORKFLOWS.md` §13–14, `docs/DECISIONS.md` ADR-25/26/27, `docs/AGENT-TOOLKIT.md` (claude-mem, graphify, overlap table), `docs/TASKS.md`, `docs/PROGRESS.md`, `.graphifyignore`, `.claude/settings.json` (claude-mem). Outside repo: `~/.claude/skills/{resume-development,session-handoff}` extended; `~/.claude-mem/{telemetry,settings}.json`; graphify upgraded 0.9.75 → 0.9.110 |
| Decisions | ADR-17 … ADR-28 |
| Tests actually run | unit tests 12/12 OK; `scripts/check_repo.py` 5/5 PASS; `claude plugin list` (all enabled); CI on `main` @ 49d5665: CI ✔, Security ✔ |
| NOT RUN | Claude-Mem first capture (next session); graphify graph build (deferred until code exists, M1); `/hooks` check that ECC hooks are off (next session); real use of other new plugins |
| Known issues / blockers | Commit `cf358cb` on `main` shows a college email (force-push rewrite blocked; Sathvik to decide). GitHub MCP token invalid (`gh` used). Business decisions O01–O16 open. Mama has not reviewed the public release of internal docs. |
| Uncommitted changes | None after this commit |
| **Exact next action** | 0) Sathvik answers D1–D7 in docs/VERSION-PINS.md (and asks Mama the device question). 1) Sathvik reviews/merges PR #1, then PR #2, then the S0 PR. 2) New session: `/hooks` → confirm no `ecc` hooks; confirm Claude-Mem worker starts. 3) After approval, start M1 task **T01** using the approved pins (local monorepo scaffold: Django core + FastAPI ai-sync + Postgres/Redis Docker Compose, health checks, first real CI jobs) — wait for approval before starting. |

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
GO for local mobile foundation/mocks; NO-GO for production until release gates. No implementation has started. Stakeholder decisions and evidence outstanding are in docs/DECISIONS.md.


## Mobile production requirements (mandatory)
Expo release development builds, physical Android/iOS matrix, Jest/RNTL and Maestro, GitHub Actions protected CI, EAS Build/Submit/Update candidate, signed binaries/rollout/rollback; Azure Monitor/OpenTelemetry, Sentry and redacted Langfuse, verified backup/PITR restore, privacy and app-store reviews, real-world 1M/10M dataset and security/load testing. See NFR-SLO, TEST-STRATEGY, CICD, OBSERVABILITY-RECOVERY, PRIVACY-COMPLIANCE and APP-STORE-RELEASE. Every feature needs evidence; 99.5% pilot availability proposed, 99.9% only growth objective contingent on architecture/budget. No production-ready guarantee.
## Domain confirmed
I solutions.Aiii; isolutionsaiii.com is primary official website/email. isolutionsaiii.in is separately registered, redirect-only to .com, not a subdomain. Both Hostinger; no transfer, preserve MX/SPF/DKIM/DMARC, no nameserver switch. Redirect not configured/verified. Planned erp/api/staging subdomains on .com only. Hostinger/MilesWeb VPS considered, not purchased; Azure ERP hosting baseline stays. See DOMAIN-DNS for supervised redirect checklist.
