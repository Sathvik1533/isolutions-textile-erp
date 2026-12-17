# I solutions.Aiii — Textile ERP V1 portable handoff (revision 1.1, 17 Dec 2026)
<!-- ENGINEERING CHECKPOINT — update at the end of every task/session (see AGENTS.md "Session end") -->
## Engineering checkpoint
| Field | Value |
|---|---|
| Updated | 17 Dec 2026 IST, Codex, M0 / T00.2 |
| Status | T00.2 verified and closed. M0 remains open for T27 business evidence. D6 device matrix and D12 tenant identification await Mama. Neither blocks local backend work. M1/T01 not started. |
| Integration | Protected main at `669bc1c` after #1 → #2 → #3. No file differences from approved `cf7d4f7`. See [merge evidence](docs/PROGRESS.md#t002-merge-evidence) and [debt](docs/TECH-DEBT.md). |
| Decisions | ADR-37 approved including strict rotation and authoritative checks. D7 provisional. Valkey conditional on T01. Login direction approved for T03 themes and T04 login. |
| Verification | Both Django versions passed 87/87 in both modes on main. Service checks skipped. No production, device or load tests. CodeRabbit supplied no review. |
| Known issues / blockers | Commit `cf358cb` on `main` shows a college email (force-push rewrite blocked; Sathvik to decide). GitHub MCP token invalid (`gh` used). Business decisions O01–O16 open. Mama has not reviewed the public release of internal docs. |
| Changes | Follow-up docs only on docs/T00-merge-handoff. No uncommitted edits intended. |
| **Exact next action** | Review the documentation PR. Start T01 in a fresh session using the instructions below. Track T27 separately. |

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
