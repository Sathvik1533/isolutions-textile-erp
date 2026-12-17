# Production release checklist and evidence register
All boxes unchecked at revision 1.1; release gate, not a guarantee. Evidence record: feature ID + gate + NFR ID, commit/build, test run, actual/expected, environment, status, owner/approver, artifact link, exception risk/expiry. Security/correctness/privacy and payment rules cannot be waived by an agent. Feature-by-feature applies to AUTH, F03–F12, mobile printing and AI-01/02/03, plus domain/ops.
## Product/architecture
- [ ] M0 approved requirements, real schema/manifest, domain roles, critical journeys, workload assumptions and NFR thresholds (PRD, DECISIONS, NFR-SLO).
- [ ] Signed ERP integration contract/bidirectional ownership, test source parity, no ERP write commands; temporary adapter replacement verified.
- [ ] Diagrams, failure modes, provider exit strategy, versioned API and mobile update compatibility documented.
## Security/privacy
- [ ] Auth contract (AUTH-ARCHITECTURE §10): cross-service JWT validation/rejection, deleted/inactive users → 401 never 500, refresh reuse detection, single-flight refresh, lost-response reauthentication, zero grace, stale-cache rejection after logout, current and global logout, live permission invalidation, direct Django access attempts, rate limiting (429), Auth/DB outage (503), Valkey-only outage with authoritative checks, problem+json errors with request ID and user-friendly client messages.
- [ ] Database performance evidence (ADR-38/39): 1M/10M synthetic datasets, p95/p99, resources, sync lag, PostgreSQL health metrics, repeated on production-equivalent infrastructure.
- [ ] JWT/device logout/global revoke, RBAC + RLS/no tenant leaks, secure storage, network TLS, least privilege secrets/rotation, account recovery/delete request.
- [ ] Input/upload limits, idempotency, rate/abuse controls, dependency/SBOM scans, independent MASVS/ASVS review and remediated critical/high findings.
- [ ] Privacy policy, consent and provider data handling/DPA/retention/deletion, legal and store disclosures; billing decision approved.
## Quality and performance
- [ ] Unit/integration/E2E/mobile device and accessibility test, protected CI checks, human review of AI-generated code.
- [ ] 1M/10M representative rows, scoped real-world concurrency, soak/burst/poor-network, source impact, latency and memory SLOs pass for declared pilot workload.
- [ ] Offline/source outage, retries, duplicate events, background/foreground, export/print, cache invalidation, old mobile binary/new API tests.
## AI (each of 3)
- [ ] Purpose and prohibited behavior, model benchmark by language/format, field and complete-record exact-match, factuality and tool success, abstention, provenance and deterministic results.
- [ ] Human approval + schema/permission checks, adversarial prompt injection and data leakage, provider terms/consent, timeout/fallback/manual path, cost/latency bounds and ledger fairness.
- [ ] Model/prompt/provider change re-evaluation, trace redaction, reporting/correction UI, no unauthorized actions.
## Ops and hosting
- [ ] Quote ≤5k or approved exception; resources separate, TLS/domain/DNS/mail preservation, native PG PITR and encrypted logical backups, measured recovery and rollback.
- [ ] Logs metrics traces alert tests, on-call and escalation/support, privacy incident response, budgets and actionable quotas, health checks external.
- [ ] CI/CD immutable artifacts, same release commit, safe migrations, rollback rehearsal, feature flags, staged pilot, client communications.
## Mobile store and go/no-go
- [ ] Company developer accounts, signing credentials, release builds TestFlight / Play track, metadata/privacy forms, permissions, billing compliance, support/privacy/deletion URLs.
- [ ] Product Mama, technical Sathvik, operations and legal/security owners sign gates; no unresolved blocking defects, expected support/capacity, pilot success/rollback criteria.
- [ ] Limited pilot then general availability only after evidence and cost/incident review. A bounded readiness claim names tested platforms, workload, thresholds and remaining risks; never guarantee uninterrupted service.
