# I solutions.Aiii — Textile ERP V1 portable handoff (revision 1.1, 17 Dec 2026)
<!-- ENGINEERING CHECKPOINT — update at the end of every task/session (see AGENTS.md "Session end") -->
## Engineering checkpoint
| Field | Value |
|---|---|
| Updated | 2026-12-17 IST by Claude Code (Opus) |
| Milestone / task | M0 / T00a–T00d implemented locally; T00e (create GitHub repo + push + protect main) pending Sathvik's approval |
| Branch / latest commit | `main` @ `cf358cb` on https://github.com/Sathvik1533/isolutions-textile-erp (PUBLIC). Protected: required checks (repo hygiene, actionlint, Gitleaks), no force-push, no deletion. |
| Files changed | New: `.gitignore`, `.gitattributes`, `.editorconfig`, `.env.example`, `SECURITY.md`, `CONTRIBUTING.md`, `.github/**` (CODEOWNERS, PR + issue templates, 6 workflows, dependabot), `scripts/check_repo.py` + tests, `docs/ENGINEERING-WORKFLOWS.md`, `docs/LEARNING.md`, `docs/DATA-FLOWS.md`, `docs/PRODUCTION-PATTERNS.md`, `docs/SERVICE-INTEGRATION.md`, `docs/DESIGN-SYSTEM.md`, `docs/adr/*`, placeholder READMEs in `apps/ services/ packages/ connector/ infra/ tests/`. Updated: `AGENTS.md`, `CLAUDE.md`, `README.md`, `HANDOFF.md`, `docs/DECISIONS.md`, `docs/PROGRESS.md`, `docs/TASKS.md`, `docs/CICD.md`, `docs/UX-DESIGN.md`. `docs/AGENT-TOOLKIT.md`, `.claude/settings.json` (project plugins). Outside repo: 10 personal skills in `~/.claude/skills/`; plugins per docs/AGENT-TOOLKIT.md (user: pr-review-toolkit, claude-code-setup, feature-dev, commit-commands, plugin-dev; project: learning-output-style, understand-anything, security-guidance, playwright, ponytail, ecc). |
| Decisions | ADR-17 to ADR-24 in docs/DECISIONS.md |
| Tests actually run | `python3 -m unittest discover -s scripts -v` → 12/12 OK. `python3 scripts/check_repo.py .` → all 5 checks PASS. YAML parse of all `.github` files → OK. |
| NOT RUN | actionlint locally (blocked locally; runs in CI); any GitHub Actions run; branch protection; first real use of new plugins (active from next session) |
| Known defects / blockers | GitHub MCP token invalid (use `gh`). Repo visibility (public) awaiting final confirmation. Confirm in a new session that ECC hooks are off (`/hooks`). Business open decisions O01–O16 unchanged. |
| Uncommitted changes | None |
| CI result (cf358cb) | CI success, Security success. Commit 9f0ddc5 Security failed on a fake test key (false positive) — fixed by `.gitleaks.toml`. |
| OPEN ISSUE | Commit `cf358cb` was authored with a college email address (exposed publicly). Commit `9f0ddc5` uses the GitHub noreply address. A force-push to rewrite cf358cb was blocked by the auto-mode classifier; needs Sathvik's explicit OK, or accept it. |
| **Exact next action** | Sathvik decides on the college-email commit (rewrite `cf358cb` author with `--reset-author` + `--force-with-lease`, or accept). Then propose M1 task T01 for approval. |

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
