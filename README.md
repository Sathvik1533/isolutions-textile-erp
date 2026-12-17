# iSolutions Textile ERP — V1 developer handoff
Version 1.1 • 17 December 2026 (IST) • Design baseline, not a tested release.

**Start here.** This pack is designed for Claude Code and other coding assistants. Extract it into the root of a new private Git repository. Keep the documents versioned with the code; don't paste this entire pack into every chat. No cloud purchase, ERP changes, DNS change, or implementation have been performed. User confirms both domains registered.

## Reading order
1. [HANDOFF.md](HANDOFF.md) — decision summary, start prompt, resume instructions.
2. [CLAUDE.md](CLAUDE.md) — persistent Claude Code project instructions; [AGENTS.md](AGENTS.md) — portable coding workflow.
3. [PRD.md](PRD.md) — business requirements and feature mapping.
4. [TECH-STACK.md](TECH-STACK.md), [docs/SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md), [docs/DECISIONS.md](docs/DECISIONS.md).
5. [docs/DOMAIN-REPORTING.md](docs/DOMAIN-REPORTING.md), [docs/API-SCHEMA-CONTRACT.md](docs/API-SCHEMA-CONTRACT.md), [docs/DESKTOP-SYNC.md](docs/DESKTOP-SYNC.md).
6. [docs/SECURITY.md](docs/SECURITY.md), [docs/AI-HARNESS.md](docs/AI-HARNESS.md), [docs/BILLING.md](docs/BILLING.md), [docs/UX-DESIGN.md](docs/UX-DESIGN.md).
7. [STAGES.md](STAGES.md), [MILESTONES.md](MILESTONES.md), [docs/TASKS.md](docs/TASKS.md), [docs/QUALITY-GATES.md](docs/QUALITY-GATES.md), [docs/DEPLOYMENT-COST.md](docs/DEPLOYMENT-COST.md), [docs/PROGRESS.md](docs/PROGRESS.md).

## Authority and change control
Latest explicit user decisions in this pack override older conflicting *proposals* in reference files. Never silently reduce approved requirements. For detailed confirmed UX, consult the Notion snapshots in reference/ (especially notion-erp-module-requirements.md); apply latest superseding statements, e.g. mandatory Search instead of AutoLoad. Archived architecture packs and original desktop contract are reference only; the updated sync contract here controls. If conflict remains, stop that task and record it in DECISIONS.md; continue independent work.
The feature register names F03–F12 come from the supplied final decision package; do not invent F01/F02 or pretend the earlier numerical classification counts are authoritative. Technical lead Sathvik; Mama is business/UX approver; ERP developer owns real SQL Server schema and transaction rules.


## Mobile production readiness extension (revision 1.1)
Required reading for every implementation/release task: [NFR-SLO](docs/NFR-SLO.md), [Mobile Engineering](docs/MOBILE-ENGINEERING.md), [CI/CD](docs/CICD.md), [Test Strategy](docs/TEST-STRATEGY.md), [Observability & Recovery](docs/OBSERVABILITY-RECOVERY.md), [Privacy & Compliance](docs/PRIVACY-COMPLIANCE.md), [App Store Release](docs/APP-STORE-RELEASE.md), [Domain & DNS](docs/DOMAIN-DNS.md), [Release Checklist](docs/RELEASE-CHECKLIST.md), [Sources](docs/SOURCES.md). These are mandatory engineering requirements; numeric SLOs proposed for M0 approval, not achieved.
Latest domain authority: I solutions.Aiii; isolutionsaiii.com primary; isolutionsaiii.in separate secondary redirect-only. Prior example domains and unconfirmed VPS plans superseded. No DNS changes authorized by document update. Archive reference documents unchanged.


## Engineering workspace (M0)
- Session start/end protocol for every assistant: [AGENTS.md](AGENTS.md) and the checkpoint at the top of [HANDOFF.md](HANDOFF.md).
- Contributing and security policy: [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md).
- Engineering workflows (portable): [docs/ENGINEERING-WORKFLOWS.md](docs/ENGINEERING-WORKFLOWS.md). Learning record: [docs/LEARNING.md](docs/LEARNING.md). Flows: [docs/DATA-FLOWS.md](docs/DATA-FLOWS.md). Patterns: [docs/PRODUCTION-PATTERNS.md](docs/PRODUCTION-PATTERNS.md). Service contracts: [docs/SERVICE-INTEGRATION.md](docs/SERVICE-INTEGRATION.md). Design tokens: [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md).
- Repo check: `python3 scripts/check_repo.py .`
