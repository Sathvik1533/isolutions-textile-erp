# ADR-61: Database-per-tenant on shared PostgreSQL, workload isolation and relocation

- Date: 18 Dec 2026
- Status: Direction approved by Sathvik (18 Dec 2026); control plane, usernames and pooling approved the same day (#62). This ADR's pull request is NOT to be merged until Sathvik reviews it. Refines ADR-38 and ADR-39 (see the table below); the rest of those two stays true.
- Deciders: Sathvik (owner); Mama approved the scaling direction in #39
- Related: DECISIONS #38, #39, #41, #43, #44, #50, #52; T05, T06, T08, T10, T13, T18, T24, T25, T29, T32; NFR N05, N08, N09, N10 and N21 to N26 (proposed, docs/NFR-SLO.md)

## Context
V1 serves several customer organizations (tenants) from one cloud PostgreSQL 17 server inside a budget of about 5,000 rupees a month. ADR-38 and ADR-39 chose one shared database with tenant isolation by row-level security (T06). We now want a harder boundary per customer and a way to move a heavy customer later without changing the app. A separate database does **not** give separate CPU, memory or disk: tenants on one server still compete for those. This ADR therefore pairs the boundary with enforceable workload limits.

## Decision
### 1. Tenancy
- **Database-per-tenant on shared PostgreSQL infrastructure**, with workload-based tenant placement and an extensible routing layer. PostgreSQL 17 stays the only cloud engine. Microsoft SQL Server stays authoritative for ERP business records.
- One **tenant** is one customer organization. It may contain many companies, branches, outlets and financial years. All organizational contexts and permissions stay dynamic and database-driven (#43).
- A **central tenant registry** (control plane) maps each tenant to a server and a database and records its state (`active`, `relocating`, `read_only`, `disabled`).
- **Separate credentials per tenant database**, least-privilege roles, **server-side routing only**. The tenant comes from the authenticated token and live membership, never from a client-supplied database name, host or connection detail.
- Row-level security and the T06 permission model remain **inside** each tenant database for company, branch and outlet scoping (defence in depth). The tenant boundary becomes the database.

### 2. Noisy-neighbour protection (enforced, not just dashboards)
- Per-tenant and global **concurrency limits**; **bounded connection pools** with one **server-wide connection budget** (sum of all pools plus reserved admin and migration connections stays under `max_connections`); **lazy** pool creation and **bounded idle-pool retention** (idle pools are closed).
- **Separate capacity budgets** for authentication, reporting, synchronization, exports and AI. Authentication and lightweight requests have reserved headroom that heavy classes cannot take.
- **Tenant-aware fair scheduling** for Celery jobs (per-tenant queues or weighted admission, so one tenant cannot fill the queue).
- **Statement deadlines, transaction limits, bounded query memory** (`statement_timeout`, `idle_in_transaction_session_timeout`, `work_mem` ceilings, row and page caps). Pagination, report-specific indexes and query optimization first.
- **Tenant- and permission-scoped caching** with freshness validation (a cache key always contains the tenant, the permission epoch and the data version).
- **Backpressure and load shedding** under sustained overload: reject heavy work early with `503` and `Retry-After`; protect login and light requests.
- **Idempotency, retry backoff with jitter, circuit breakers** (as already required for T13, T20 and T32).
- **Valkey failure behaviour (conservative, never silently open):** admission counters live in the non-evictable session instance (#41). If Valkey is unreachable, each process falls back to a bounded in-process budget (the global budget divided by the number of workers), reporting, export, sync and AI admissions are shed with `503` and `Retry-After`, and authentication keeps its in-process limiter. Limits are never dropped to "unlimited". The failure is logged and alerted.
- We do **not** claim that separate logical databases guarantee CPU, RAM or disk isolation. Only the limits above, measured under load, reduce interference, and noisy-neighbour risk is reduced, not removed.

### 3. Actionable observability
- Tenant-level and server-level metrics, alerts and **automated protective actions**: find expensive queries and the tenants causing load (`pg_stat_statements` with tenant tags); automatically reduce heavy-job concurrency under sustained pressure; protect authentication and light requests.
- **Controlled recovery with hysteresis:** separate enter and exit thresholds and a minimum dwell time, so throttling does not flap.
- **Audit record of every automatic action** (who or what, tenant, reason, values, time) in the control plane.
- Internal **capacity and cost recommendations**. **No automatic provisioning of paid infrastructure.**
- The agreed NFRs are the authority. Proposed thresholds (N21 to N26) are calibrated by testing before they are enforced.

### 4. Scaling path
Start with **one shared PostgreSQL server only after production-representative testing confirms capacity**. Then, in order: (1) query optimization and workload controls, (2) vertical scaling where financially justified, (3) additional PostgreSQL servers with tenant-aware routing, (4) dedicated placement for consistently heavy tenants.
**Tenant relocation procedure** (designed now, rehearsed in M7): verify the target and a fresh backup; set the tenant to `relocating` (**write fencing**: writes get `503` and `Retry-After`, reads continue); pause ERP sync at a **checkpoint**; backup and restore to the target; **reconcile** (per-table row counts and deterministic checksums, grants and roles); controlled **cutover** (registry flips, pools drain and reconnect); **rollback** by flipping back while the source stays read-only and intact until verified; unfence. `api.isolutionsaiii.com` and the application contracts do not change: clients never need an app update because a database moved.

### 5. Finance
Initial cloud budget target about 5,000 rupees a month. **No paid PostgreSQL server per client by default**, and no purchase driven by client count alone. Evaluate **10 to 15 tenants** with synthetic and pilot workloads that vary company count, concurrent users, data volume and report complexity. Any extra infrastructure cost needs **owner approval** after checking Azure region, compute tier, storage, backups, network egress, taxes and monitoring cost.

### 6. Mandatory acceptance evidence (at the assigned milestones, see TASKS.md)
No cross-tenant access; a heavy tenant running while a light tenant stays within target; connection exhaustion prevented; fair queue scheduling and tenant-specific throttling; Valkey failure and database outage behaviour; sustained-load protection and recovery; tenant backup, restore and relocation; 10 lakh and 1 crore representative synthetic records; measured latency, resource use, sync lag and cost projections. We do not claim zero bottlenecks or production readiness without this evidence.

### 7. Control plane (logical architecture approved; physical placement confirmed by the T05/T06 spike)
- A **control plane** holds what must be known before a tenant database is chosen: the **tenant registry** (tenant, server, database, state), the **identity directory** (who exists, which tenants they belong to, active or not, credential and permission epochs), **tenant membership**, and **permission metadata** needed for routing and live invalidation. Granular dynamic grants (company, branch, outlet, financial-year permissions, roles) stay dynamic and live **next to the business entities they refer to** (recommended: inside each tenant database); the control plane carries the epochs and flags that invalidate them. Final split is confirmed by the spike.
- **Ownership does not change (ADR-37):** FastAPI `services/auth` authenticates and is the only JWT issuer and session owner. Django `services/core` owns business authorization, reporting and the identity directory. Auth reads identity only through core's internal endpoints. One service owns each table (#44).
- **Evaluation of the existing core database as the control-plane database: feasible and recommended, no new server and no duplicate identity ownership.** Today Django already owns `IdentityUser`, `Membership` and `Tenant` there, and the auth service reaches them only through authenticated internal calls. The control plane is the existing core database kept small and free of business data; business tables move to the tenant databases. Both live on the same shared PostgreSQL server (nothing is purchased). Risks and mitigations: login and routing depend on it (a single point of failure), so it gets a dedicated bounded pool with reserved connections inside the global budget, short-lived validated caches of registry lookups, first priority in backup and point-in-time recovery, circuit breakers, and no heavy queries. If the spike shows contention, the control plane can become a separate logical database on the same server later without changing contracts.
- **Usernames are not globally unique.** The identity key is (tenant, ERP user reference); a username is unique only inside its tenant. The login contract therefore must carry or derive the tenant before credentials are verified against that tenant's ERP. Options for decision D12 (Mama): a workspace or company code field at sign-in; a tenant-qualified username such as `user@workspace`; a tenant implied by an invitation link or a remembered workspace on the device. Constraints for any option: generic errors that do not reveal whether a workspace or user exists; rate limits keyed by tenant, username and source; the token's `tid` is the routing input; the Google link (#53) is per tenant identity. D12 remains pending Mama and now gates the T05/T06 identity design (it does not change the T04 mock).
- **No purchase.** The control plane does not justify another PostgreSQL server at this stage.

### 8. Connection pooling
Bounded per-tenant pools and one **global connection budget** are mandatory. The final decision on a server-side pooler such as PgBouncer is **deferred to the T05/T06 compatibility and capacity spike**, which must test at least 15 synthetic tenants, active and idle pool behaviour, connection exhaustion, tenant routing, transaction safety (transaction versus session pooling, prepared statements, `SET LOCAL`, advisory locks, migrations) and memory consumption before the pooler is locked. A pooler is not adopted, pinned or installed before that.

### 9. Protective actions, runbooks and acceptance
No monitoring-only implementation: every alert maps to an automatic protective action or a written runbook step with an owner. Runbooks (overload, connection exhaustion, Valkey failure, database outage, sync lag, tenant relocation, restore) are part of the M7 deliverables. All proposed NFR thresholds stay proposals until measured acceptance; synthetic workloads of 10 lakh and 1 crore records, noisy-neighbour tests, pool limits, fair scheduling, automatic overload protection, synchronization recovery and tenant relocation are run at the assigned milestones. No automatic infrastructure purchase, paid provisioning or unapproved budget increase.

## What this changes in #38 and #39
| Earlier text | Status |
|---|---|
| #38 hybrid deployment: Desktop ERP on SQL Server authoritative, Azure cloud services | Unchanged |
| #38 one cloud engine, Azure PostgreSQL 17, shared, "enforced multi-tenant isolation (tenant from authenticated context, RLS in T06)" | **Refined:** still one engine and one shared server; the isolation mechanism becomes **one database per tenant**; RLS and permissions stay inside each tenant database as defence in depth, no longer the primary tenant boundary |
| #38 no MySQL as a second production engine; PostgreSQL is open source | Unchanged |
| #38 incremental sync with bounded batches, idempotency, durable checkpoints, retries, reconciliation; explicit record ownership | Unchanged, extended by #63 |
| #38 no direct database connections from mobile or web; server-side filtering and paging | Unchanged |
| #38 business tables provisional until the Desktop ERP mapping and sync contract are final | Unchanged, reinforced by #63 |
| #39 start with one shared PostgreSQL; optimize, then vertical scaling, then more servers with tenant routing, then dedicated instances for heavy tenants | Unchanged order; now gated on production-representative testing and implemented through the tenant registry |
| #39 `api.isolutionsaiii.com` public, database endpoints private, tenant routing from authenticated context only | Unchanged, reinforced (server-side routing only) |
| #39 no sharding, distributed database or extra servers in T01 | Unchanged (many databases on one server is not sharding; nothing is implemented in T01) |
| #39 V1 target 5,000 rupees a month, each expansion a separate costed decision | Unchanged, plus no per-client server (#61) |
| #39 MySQL only as a benchmark-justified future candidate | Unchanged |
| #39 outages: backups, tested restore, durable sync queues, replay, reconciliation | Unchanged, plus tenant backup, restore and relocation |

## Consequences and risks (recorded, with the question each one raises)
- **Many databases, one server.** Each tenant database costs catalog memory and, if pools are per tenant, connections. On the small pilot tier `max_connections` is low. Bounded pools and a global budget are mandatory; whether a server-side pooler such as PgBouncer is adopted is decided only by the T05/T06 spike (section 8). It is not approved, pinned or installed.
- **Django routing is not free.** Django supports multiple databases and routers, but a dynamic registry with many tenants needs custom connection handling and a tested migration fleet procedure (migrate N tenant databases, one at a time, with a version gate like CX1's startup check). The spike must prove it.
- **Where identity lives (decided in principle, #62).** The logical control plane holds identity, membership, routing and permission epochs; the existing core database is the recommended host; the T05/T06 spike confirms placement and the D12 tenant-identification option (Mama).
- **T06 changes shape, not purpose.** Cross-tenant leak tests now also prove credentials and routing (a tenant role cannot connect to another tenant's database; a forged tenant id or database name is ignored).
- **Fleet operations.** Backups, restores and monitoring are per database; CX3 (backup and restore) and CX4 (baseline) stay as planned and get tenant-aware follow-ups in T24 and T25.
- **How we would know it was wrong:** the 10 to 15 tenant test shows the connection or catalog overhead breaks the budget, or one server cannot hold latency targets with a heavy tenant, and a cheaper shared-schema design performs the same with less risk.

## Scope discipline
T01 scope is unchanged and complete. Nothing here is implemented now, and no business tables are created for it. Mama's clarifications on the provisional synthetic schema, mandatory synchronization and the dynamic report engine are in #63. The foundation lands in the existing milestones: tenant registry and routing in T05 and T06 (M2), workload controls with T08, T10 and T13 (M3, M4), evidence and relocation drill in T24, T25 and T32 (M7).
