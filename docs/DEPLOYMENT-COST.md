# Deployment, domain, operating cost and scaling
## V1 local → staging → production
Local PostgreSQL, Redis, mock ERP, Django/FastAPI and mobile simulator/device; synthetic 1M/10M rows. No purchase needed. Cloud staging with separate credentials/synthetic data; provision after approval, verify free Azure eligibility (750 h B1ms/32 GB/32 GB backup for eligible new accounts, 12 months, terms/region verify), don't waste allowance or assume free forever. Production primary Central India if verified availability, Linux VM + Docker Compose + Nginx HTTPS, managed Azure PostgreSQL private network, private Blob, automated backups/restore, alerting. Single-node and burstable DB limitations explicitly accepted for pilot only; no HA guarantee, upgrade for sustained workload. Staging teardown/charge tracking. No app secret embedded; signed Android/iOS artifacts, CI checks, backwards compatible release and rollback.
## Domain (mandatory)
Primary registered company domain isolutionsaiii.com, secondary isolutionsaiii.in redirect-only to primary, both Hostinger (user confirmed). Proposed erp.isolutionsaiii.com web, api.isolutionsaiii.com shared API, staging.isolutionsaiii.com restricted; files/status/support optional. Neither VPS purchase nor DNS redirect verified. No separate mobile domain. Company account MFA, registrar lock, recovery/renewal and DNS documentation. Configure TLS cert renewal, exact CORS, private DB, DNS expiry and uptime alerts. CDN static assets only; no public report cache. App identifiers, signing/release/test distribution, verified deep links where approved; privacy/support endpoints, email SPF/DKIM/DMARC if central email used. Domain purchase and store accounts require owner approval, fees separate. See reference/notion-domain.md (older network ideas superseded by outbound connector).
## Planning cost INR/month
| Item | Estimate |
|---|---:|
| Azure B2als v2 Linux VM (2 vCPU, 4 GB) | 1700 |
| Azure PG B1ms (1 vCore, 2 GB, burstable) | 1500 |
| VM/DB disks | 400 |
| Blob | 150 |
| IP/network | 250 |
| Logs | 150 |
| Subtotal | 4150 |
| Illustrative 18% tax provision | 747 |
| Total | 4897 |
Not a verified quotation; use Azure calculator for Central India, 730h, storage/backup/IP/egress/monitoring/tax. Estimate from discussion 17 Dec 2026; eligibility free tier may reduce ~1770/month including illustrative tax, never promise. Azure PG primary, Supabase Mumbai alternative at 20-client review, no automatic dual-write or second service. AI variable costs, communication providers, domain, store fees, SQL Server licence, dev/support and payment fees excluded. Budget alerts not guaranteed hard caps; enforce quotas and review. If verified cost >5000, seek approval/rework before provisioning.
| Clients (hypothetical) | Monthly shared cloud | Avg/client |
|---:|---:|---:|
| 1 | 5000 | 5000 |
| 5 | 5000 | 1000 |
| 10 | 5000 | 500 |
| 20–25 | 9000 at 25 | 360 at 25 |
| 50 | 15000 | 300 |
| 100 | 25000 | 250 |
| 200 | 45000 | 225 |
Scenario not measured capacity. 500-byte rows and 2–3x footprint: 1M ≈1–1.5 GB, 10M ≈10–15 GB; actual schema/indexes/WAL/documents/backup vary. At 20 clients review both providers (same benchmark datasets and region). Current pilot VM/DB may not support even 10 heavy clients; measure concurrency. Scale on p95 latency, CPU/memory, DB credits/storage, backlog, query load, per-tenant quotas; warnings CPU 70%, RAM 80%, DB disk 70%, sustained rather than instantaneous. Prefer indexes, pooling, batch sync, vertical then separate workers/horizontal, replicas/HA only justified. No sharding initially.
## Capacity notes for the corrected architecture (17 Dec 2026)
- D9 adds a third application container (`services/auth`) on the same VM: **no new Azure resource and no budget change**, but more RAM use. The planned VM has 4 GB for nginx, three Python services, Celery workers and Valkey. **Risk:** memory may be tight; T01 measures real usage (`docker stats`) before any size change. Options if tight, in order: fewer worker processes, share one Valkey instance configured `noeviction` + AOF between broker and session keys (separate key prefixes, memory alerts), then a costed VM-size decision.
- PostgreSQL has no licence fee; Azure PostgreSQL cost is compute, storage, backup and network (ADR-38).
- Scaling steps after V1 are **separate capacity decisions** with their own quotes (ADR-39): vertical resize, an extra PostgreSQL server with tenant routing, dedicated instances for high-usage customers, managed HA/standby. None is approved or purchased now.

## Operational runbook
Alert → identify tenant/workload → throttle fair queues → degrade noncritical AI/export with clear status → investigate traces/query → scale or rollback. Backup RPO/RTO agreement for cloud-owned ledger/drafts critical; managed PITR + independent tested recovery, no restore claims until drills. Rebuild read model from ERP; preserve application-owned data. Site offline queue/lease behavior SECURITY. Incident response contact and escalation owner before launch. Official references: https://azure.microsoft.com/en-in/pricing/calculator/ ; https://azure.microsoft.com/en-in/pricing/free-services ; https://supabase.com/pricing .


## Production hosting and operational gates
DOMAIN-DNS authoritative; do not transfer domains or modify mail records/nameservers. Azure quote primary, domain registrar not hosting decision. Add ACR/private registry, EAS, Sentry, Azure Monitor, backup retention, probes, CI runner and store fees to separate cost quote if required; existing 4897 estimate is prior pilot hypothesis, extended requirements may exceed it. No purchase without signoff; paid staging separate temporary resources only approved. NFR availability 99.5% candidate pilot, GA 99.9% requires measured HA/ops/cost plan. See CICD, OBSERVABILITY-RECOVERY, NFR-SLO and RELEASE-CHECKLIST.

## Multi-tenant capacity and cost policy (ADR-61)
- Target budget about 5,000 rupees a month for the initial cloud. One shared PostgreSQL 17 server hosts many tenant databases. **No paid PostgreSQL server per client by default and no purchase because the client count grew.**
- Start on the shared server only after production-representative testing (10 to 15 tenants with different company counts, concurrent users, data volumes and report complexity) confirms capacity. Local and CI numbers are not evidence for a smaller cloud server (see T29).
- Order of response to load: query optimization and workload controls, vertical scaling when financially justified, more servers with tenant routing, dedicated placement for consistently heavy tenants.
- Before any purchase, Sathvik approves it after verifying: Azure region, compute tier, storage, backup and retention, network and egress, taxes, monitoring and log costs, and the connection pooler cost if one is adopted.
- The system gives internal capacity and cost recommendations only. It never provisions paid infrastructure by itself.
