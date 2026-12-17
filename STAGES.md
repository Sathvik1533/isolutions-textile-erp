# Stages — incremental, mobile-first
No calendar promise without team capacity; milestones are evidence gates. Development starts locally, no paid cloud required.
0. Planning: review scope, temporary schema, role matrix, dependencies, contracts, UI approval; record open decisions. Scaffold can proceed with mocks without signing real ERP integration.
1. Foundations: private monorepo (apps/mobile, apps/web, services/core, services/ai-sync, packages/contracts, connector, infra, tests, docs); compatible toolchain, lockfiles, local Compose, CI and synthetic fixtures. Mobile navigation and theme skeleton.
2. Authentication/workspace: mock ERP verifier, JWT/session, tenant/RBAC, company cascade, revocation and logout; device tests.
3. Core dynamic reports: manifest importer mock, library, favorites/recents, Search, stable snapshot, grid, nested JSON drill/group, summary, pagination, permissions. Golden data tests.
4. Output/admin: exports, print, WhatsApp/email modes and settings, audit grid/dates/snapshot/outputs, monitoring. Provider adapters mocked until approved.
5. Sync plus BI: source connector and canonical DTOs in parallel once signed; outbox, CT, replay, reconcile, source parity and real data mappings; deterministic charts and insights. Business writes off.
6. AI and billing: entitlements/ledger, routing/guardrails; AI-01 voice/text; AI-02 verified analysis; AI-03 Smart Entry with actual template confirmation. Integrate shared UI; model benchmarks, trial/usage controls.
7. Cloud staging: verify quote, private networking/domain/TLS/security/backups, 1M/10M load, soak, real device and ERP integration tests. No actual payment/live data before approval.
8. Pilot and release: client acceptance, operational runbook, store/legal/distribution gates, measured metrics, rollout and rollback. Desktop additional AI after scope approval; 20-client provider review.


## Mobile production gates across stages
M0 approve NFR-SLO, actual device compatibility matrix, risk/consent, provider costs; M1 protected CI and local release-development builds; M2 MASVS auth/cache tests; M3/M5 device accessibility and first-page SLO; M4 source replay and parity; M6 AI quality/privacy/cost/credit evals; M7 signed preview and staging load, independent security review, TLS/domain, backup/restore and alert drills, store billing/disclosure; M8 limited TestFlight/Play pilot as appropriate then GA only after signed release checklist and measured evidence. Do not defer mobile release/security/ops planning until final stage.
