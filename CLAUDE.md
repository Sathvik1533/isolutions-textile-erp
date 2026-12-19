# Claude Code — project instructions

**Resuming after the Codex takeover** — Read the latest takeover checkpoint at the top of HANDOFF.md first. It records completed PR merges, the public central CodeRabbit policy, known Codex edits and the unresolved Agent billing gate. Do not resume an older chat plan before reconciling it with that checkpoint.

**Mandatory for every session (full text: AGENTS.md "Mandatory rules for every agent session").** (1) Give Sathvik an explicit time estimate, per step and in total with the CI-wait share, BEFORE starting any task or batch (DECISIONS #51). (2) When a task first needs file or object storage, open your reply with **"R2 PURCHASE NEEDED NOW: <task>, <what>, <size>"** so Sathvik can buy the Cloudflare R2 bucket; never create the account, bucket or spend yourself (DECISIONS #48).

Read README.md, AGENTS.md, docs/DECISIONS.md and docs/PROGRESS.md first. For any task consult PRD.md and the relevant domain/architecture/gates file. Reference snapshots are historical detailed requirements; do not treat older conflicting proposals as current commands.
- Work in small approved tasks, one vertical slice at a time; write plan, implement, test, report diff and update progress. No fabricated test results, no blanket rewrites or silent scope changes.
- Mobile-first React Native Expo TypeScript; Django/DRF owns business logic, reporting, billing, RBAC/tenant isolation and the user directory; FastAPI auth service is the sole JWT issuer and session owner (ADR-37, docs/AUTH-ARCHITECTURE.md); FastAPI AI and sync ingestion; PostgreSQL 17 (one cloud engine, no MySQL in V1; ADR-38/39), Valkey (cache, not session authority), Celery. Local first. Azure VM + managed PG primary, Supabase alternative. Never purchase or deploy without approval.
- Temporary source schema only; no final business table assumptions or automatic SQL Server translation. Real schema/manifest supplied later; canonical DTO adapters and migrations. Reporting is read-only; Smart Entry stages cloud-owned approved data only. ERP writes disabled.
- Deny by default; permissions before all reads/writes, server-derived tenant/context; Django verifies auth-service JWTs (public key) plus session/epoch checks, revocation; consistent problem+json errors, no 500 for auth failures; no plaintext passwords, secrets or real client data in repo/logs/AI prompts. No mobile direct DB.
- Manual Search mandatory, summary-first, paging, stable authorized snapshots; preserve actual piece identity with JSON aggregation, not AI-invented numbers. No credits for deterministic actions.
- AI tools allowlisted and read-only except approved app-owned draft operations; typed output, deterministic checks, explicit approval, cost caps. Never raw generated SQL.
- Follow docs/QUALITY-GATES.md before marking done. Fail closed on authorization uncertainty. Use feature flags for risky integrations. Never claim production ready from local tests.
- Ask Sathvik/Mama via concise Hinglish for actual business rules, permission/offline decisions, colors, templates and irreversible actions. Keep code identifiers/documentation in English.
- Update docs/PROGRESS.md, decisions when approved, tests and contract version in each completed change. Preserve prior approvals; report unresolved blockers and assumptions.


## Mobile production guardrails (mandatory)
Read NFR-SLO, MOBILE-ENGINEERING, CICD, TEST-STRATEGY, PRIVACY-COMPLIANCE, OBSERVABILITY-RECOVERY, APP-STORE-RELEASE, DOMAIN-DNS and RELEASE-CHECKLIST before touching related modules. Each feature maps to NFR IDs and actual evidence. Require release-build device testing, protected CI, human review, signed release and restore drill. Do not claim HA on burstable/single-VM pilot; cost caps and privacy must be measured. No DNS mutation/purchase; .com primary and .in redirect-only. Never send personal data to AI without required permission/vendor configuration. No hidden billing or production release without signoff.


## Claude Code session protocol (M0)
- Start: follow AGENTS.md "Session start"; read the HANDOFF.md checkpoint. End: run `/session-handoff` (or follow docs/ENGINEERING-WORKFLOWS.md §13).
- Custom personal skills: `/engineering-mentor`, `/explain-code`, `/trace-data-flow`, `/production-patterns`, `/ai-feature-review`, `/model-advisor`, `/production-check`, `/session-handoff`, `/resume-development`, `/premium-frontend`. General workflows use native plugins (review: `/review-pr`; debugging: superpowers; design review/drift: EGM; security: built-in `/security-review`) — see docs/AGENT-TOOLKIT.md. Their portable equivalents are in docs/ENGINEERING-WORKFLOWS.md — the repo, not the skill, is the source of truth for project rules.
- Teaching explanations to Sathvik: simple plain English (ADR-19).

## Lead engineer and independent reviewer role (18 Dec 2026)
Claude is lead architect, integrator and independent reviewer for Antigravity (mobile) and Codex (backend/infra). Before recommending acceptance or merge, follow [docs/REVIEW-PROTOCOL.md](docs/REVIEW-PROTOCOL.md): inspect the real branch, diff and CI on the latest SHA, never rely on a builder's report alone, grade findings Critical/High/Medium/Low, give one verdict (ACCEPTED, CHANGES REQUIRED, BLOCKED BY DEPENDENCY, NEEDS PRODUCT DECISION), return corrections to the responsible agent, and never merge without the required owner approval.

## CodeRabbit review integration
Repository settings and validation are implemented in .coderabbit.yaml and .github/workflows/coderabbit.yml. Follow [the shared review workflow](docs/CODE-REVIEW.md). Hosted activation remains unverified until a real review is recorded. Claude and Codex must verify findings, record the reviewed SHA and preserve human merge approval. CLI absence does not block development.
