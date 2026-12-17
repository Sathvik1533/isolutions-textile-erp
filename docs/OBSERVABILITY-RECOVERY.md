# Observability, operations and disaster recovery
## Stack and ownership (candidate, cost verify)
Azure Monitor + Application Insights/OpenTelemetry for API/VM/PG metrics/traces, Azure Budget alerts, Sentry React Native for release crashes (scrub PII, verify plan/region), Langfuse sanitized AI traces (external/limited plan, no heavy self-hosted on 4 GB VM). External uptime probe independent of VM (Azure availability test or approved low-cost provider), structured JSON logs and correlation IDs. Sampling/retention caps; no raw reports, audio/photos, prompts, payment credentials or passwords. Tenant-safe metrics and access-controlled dashboards. Ops owner Sathvik until named delegate; Mama client communication; ERP dev source outage/reconciliation.
## Alert matrix
| Signal | Proposed threshold | Action/owner |
|---|---|---|
| Health probe | 2+ failures over 5 min | Page ops, triage ingress/DB/VM |
| API errors | >1% sustained 5 min with meaningful volume | Investigate trace, rollback/restrict heavy jobs |
| p95 search | >2s sustained 10 min | Query plan/pool/credits, tenant throttle |
| CPU/RAM/disk | CPU>70%, RAM>80%, DB disk>70% sustained | Investigate/scale, check CPU credits |
| Sync lag | p95>30s connected or missing heartbeat | Site state, backlog, retry/reconcile |
| Crash/ANR | pilot crash-free <99.5% or blocker pattern | Stop rollout, disable feature, fix |
| AI cost/provider | tenant/global cap approaching, failures >5% sustained or eval regression | circuit break, fallback/manual, review routing |
| Credit mismatch | any | suspend affected AI charge path and reconcile |
| Backup/restore | any missed scheduled backup or failed drill | alert ops; restore verification |
| Security | suspected leak/revocation failure | isolate, revoke, incident process, no sensitive public detail |
| DNS/TLS/domain | expiry <30 days or HTTPS failure | renew/test, preserve mail DNS |
| Billing | forecast 50/80/100% budget | investigate/approve; Azure budget alerts not hard stop |
Configure notification channel, escalation and support hours before pilot; test alerts artificially in staging. Track MTTA/MTTR, user impact, error budget, cost by service/tenant, audit actions. Client dashboard shows staleness/trust/usage not raw internals.
## Backups and restore
Managed Azure PG PITR default 7 days configurable 7–35; propose 14 days if quote allows, independent encrypted nightly logical dump to private Blob with separate credentials/retention 7 daily/4 weekly proposed, verify checksum and restore. Do not assume Azure Backup service supports burstable; native managed backups plus logical export. PG cloud-owned credit ledger, preferences/audit, approved drafts and sync checkpoints critical; SQL Server source read model rebuild via consistent snapshots and event reconciliation. ERP developer owns source backup contract. Protect Blob documents, versioning/retention where cost approved, manifest references/checksum. Git/infra config and secret recovery separate; no secrets in dumps shared.
### Restore drill
1. Record incident start, last known good point, affected tenant/system, disable mutating endpoints and pause workers without losing durable jobs.
2. Restore PG PITR to isolated new server; verify integrity/schema/credit ledger/approved drafts/report totals/permissions; compare point-to-point recovery time and data gap.
3. For full VM loss deploy Compose from reviewed digest, restore config/keys, connect private PG, verify health.
4. Reconcile payments/AI reservations and source sync epoch/events; do not replay irreversible sends blindly. Reauthorize sessions and exports; can invalidate all sessions.
5. Approve cutover, re-enable workers, smoke and notify users; document evidence and rollback. Monthly restore drill pilot, quarterly regional recovery exercise where independent recovery exists. Proposed DB RPO<=5 min/RTO<=4h, region loss separate conditional target NFR-SLO; not guaranteed.
## Incident runbook
Severity P0 security/data loss or core outage: stop affected feature/rollout, preserve evidence, rotate/revoke, communicate according to approved privacy/legal plan, restore/reconcile, RCA and corrective tests. P1 degraded: rate limit/noisy neighbor, queue, feature flag/manual fallback, status notice. P2 minor: ticket and scheduled fix. Maintain on-call contacts/escalation and business hours; no 24/7 SLA unless staffed/approved. Never hide stale data or ask client to retry irreversible actions blindly.
