# Stages — incremental, mobile-first
No calendar promise without team capacity; milestones are evidence gates. Development starts locally, no paid cloud required.
0. Planning: review scope, temporary schema, role matrix, dependencies, contracts, UI approval; record open decisions. Scaffold can proceed with mocks without signing real ERP integration.
1. Foundations: private monorepo (apps/mobile, apps/web, services/core, services/ai-sync, packages/contracts, connector, infra, tests, docs); compatible toolchain, lockfiles, local Compose, CI and synthetic fixtures. Mobile navigation and theme skeleton.
2. Authentication/workspace: mock ERP verifier, JWT/session (FastAPI auth service issues; Django verifies — ADR-37), tenant/RBAC, company cascade, revocation and logout; device tests.
3. Core dynamic reports: manifest importer mock, library, favorites/recents, Search, stable snapshot, grid, nested JSON drill/group, summary, pagination, permissions. Golden data tests.
4. Output/admin: exports, print, WhatsApp/email modes and settings, audit grid/dates/snapshot/outputs, monitoring. Provider adapters mocked until approved.
5. Sync plus BI: source connector and canonical DTOs in parallel once signed; outbox, CT, replay, reconcile, source parity and real data mappings; deterministic charts and insights. Business writes off.
6. AI and billing: entitlements/ledger, routing/guardrails; AI-01 voice/text; AI-02 verified analysis; AI-03 Smart Entry with actual template confirmation. Integrate shared UI; model benchmarks, trial/usage controls.
7. Cloud staging: verify quote, private networking/domain/TLS/security/backups, 1M/10M load, soak, real device and ERP integration tests. No actual payment/live data before approval.
8. Pilot and release: client acceptance, operational runbook, store/legal/distribution gates, measured metrics, rollout and rollback. Desktop additional AI after scope approval; 20-client provider review.


## Mobile production gates across stages
M0 approve NFR-SLO, actual device compatibility matrix, risk/consent, provider costs; M1 protected CI and local release-development builds; M2 MASVS auth/cache tests; M3/M5 device accessibility and first-page SLO; M4 source replay and parity; M6 AI quality/privacy/cost/credit evals; M7 signed preview and staging load, independent security review, TLS/domain, backup/restore and alert drills, store billing/disclosure; M8 limited TestFlight/Play pilot as appropriate then GA only after signed release checklist and measured evidence. Do not defer mobile release/security/ops planning until final stage.


## Execution model and naming (revision 1.2)
One ladder, five levels. Existing identifiers are preserved; nothing below renumbers a feature or task.
| Level | ID format | What it is | Lives in |
|---|---|---|---|
| **Stage / Milestone** | Stage 0–8 = **M0–M8** (same ladder: the stage names the work, the milestone is the evidence gate that closes it) | A theme of work closed only by exit evidence | STAGES.md, MILESTONES.md |
| **Feature** | `AUTH`, `F03`–`F12`, `AI-01`–`AI-03` (from the supplied decision package; F01/F02 are not invented) | A product capability users can see; defined in the PRD with acceptance in QUALITY-GATES. A feature usually spans several tasks and sometimes several milestones | PRD.md |
| **Task** | `T00`–`T36` (sub-tasks such as `T00a`) | The smallest planned unit of delivery; belongs to exactly one milestone; has acceptance evidence; implements part of one or more features | docs/TASKS.md |
| **Session** | `<TaskID>.<n>`, e.g. `T04.1`, `T04.2` | One dedicated working session (one fresh Claude or Codex chat) doing one task or one named part of a task. Never mixes tasks. Starts with `/resume-development`, ends with `/session-handoff` | HANDOFF.md, PROGRESS.md |
| **Pull request** | branch `<type>/<TaskID>-<name>`; title starts with the task ID | The reviewable delivery of a session's work. One task per PR; stacked PRs allowed. Merge moves a task to Implemented; recorded evidence moves it to Verified | GitHub |
Relationships: a milestone has many tasks; a task has one or more sessions; a session produces zero or one PR (normally one); features and tasks are many-to-many (table below). Product execution is therefore **milestone-driven, feature-wise, task-based and session-scoped**.

Earlier chat labels `S0`–`S10` are retired. The version-pin work formerly called "S0" is session **T00.2** (decision O11 + task T27). The branch name `chore/S0-version-pins` is kept for history only.

### Feature ↔ task map (derived from PRD and TASKS wording; confirm, does not create IDs)
| Tasks | Milestone | Features served |
|---|---|---|
| T00, T27 | M0 | governance and approvals |
| T01–T03 | M1 | foundations (no business feature) |
| T04, T05 | M2 | AUTH |
| T06 | M2 | AUTH, F04 |
| T07 | M3 | F03 |
| T08, T10 | M3 | F05 |
| T09 | M3 | F05, F07 (verified: TASKS "Grid/paging/preferences" = PRD F05 grids/paging + F07 individual grid prefs and cross-device sync) |
| T11 | M3 | F07 |
| T12–T14 | M4 | sync contract and ingestion (enabler for F03–F11 data; ADR-01, ADR-04) |
| T15 | M5 | F06 and mobile printing |
| T16 | M5 | F09, F10, F08 (provider health and client-admin monitoring; ADR-40) |
| T17 | M5 | F10, F08 (audit history part only) |
| T18 | M5 | F11 |
| T19 | M6 | F12 (credits/billing) |
| T20, T21, T22, T23 | M6 | F12: AI harness, AI-01, AI-02, AI-03 |
| T24–T26, T28–T36 | M7–M8 (T28 is M1) | release, operations, security, privacy, pilot (enablers) |

**Mapping verification (17 Dec 2026, against PRD.md and the Notion reference):**
- **T09:** consistent. No change.
- **T17 discrepancy:** T17's acceptance points to the "detailed Notion acceptance suite"; in the Notion reference that suite is *Communication Audit History* (settings audit, audit output permissions, audit grids and preferences, lines ~795–935), which is PRD **F10**. PRD **F08** has three parts: provider health, client-admin monitoring (permission gated) and permanent audit history. T17 covers only the audit-history part. **Provider health and client-admin monitoring have no explicit task** (T32 is operator monitoring, not a client-admin screen). **Resolved 17 Dec 2026 (ADR-40): T16 owns them** (client-facing view); internal engineering monitoring stays in T32. Feature IDs unchanged.
