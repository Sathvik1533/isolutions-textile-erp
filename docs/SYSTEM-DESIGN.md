# System design
```mermaid
flowchart TD
  ERP[WPF ERP and SQL Server] <--> WORKER[Outbound .NET worker]
  WORKER <--> ING[FastAPI sync ingress and command endpoint]
  M[Android/iOS] <--> API[Django DRF shared API]
  W[React web] <--> API
  ERP <--> API
  API <--> PG[(Managed PostgreSQL)]
  ING --> PG
  API --> AI[FastAPI AI harness]
  AI --> API
  AI --> MODELS[STT and LLM providers]
  API --> CACHE[Redis cache and broker]
  CACHE --> CEL[Celery]
  CEL --> PG
  CEL --> BLOB[Private Blob]
```
Desktop's cloud preferences/commands use authenticated API or connector, not direct cloud DB. All network paths TLS; restrict managed DB private access. DB ownership: ERP business records source authoritative; versioned read projection in cloud; application-owned data authoritative PostgreSQL; SQLite bounded cache only. Different schemas/roles, independent migrations. Avoid duplicate auth and sync loops. Django owns business tools and authorization; FastAPI gets narrowly scoped service/user context and validates identity, delegates permissions; no parallel ledger writer authority.
## Access paths
Clients → Nginx → API v1 (`/api/v1/auth/*` → FastAPI auth service; business APIs → Django, which verifies auth-service JWTs; see AUTH-ARCHITECTURE.md, ADR-37). App tokens revocable (see SECURITY). Redis cache keys include authenticated tenant/user/context/report/version/permission epoch; no unscoped cache. FastAPI sync endpoint site-specific credentials. Celery workers revalidate access at execution and file delivery; durable task status/idempotency in PG. Heavy workloads have per-tenant quotas, queue priorities, timeouts, retry/backoff, DLQ. Cache invalidation by source version and permissions.
## Performance
Summary-first queries using indexes and server-side COUNT/SUM/group; bounded JSON inline only if payload safe, else detail pagination keyed by stable group/report context. Avoid N+1 and raw full-database fetch. Use connection pooling, bounded workers and keyset pagination where feasible. Stable search snapshots preserve authorized order; on revocation recheck all pages/summaries/exports. Store only bounded cache (~50 MB target/100 MB cap subject to test) on device; preserve permitted pending drafts separately; never cached data after revocation. Target 25-50 rows/page initial; configurable. Data freshness watermark per source/source epoch. Use read-only named views/parameterized queries; no arbitrary client SQL.
## Evolution
Modular monolith + two small specialized FastAPI modules/services as required; no Kubernetes, Kafka or sharding V1. Use versioned API/manifests, expand-contract migrations, flags, compatible old mobile clients, rollback. Supabase only future candidate; no duplicate DB without ownership and reconciliation design. Single VM/DB tier is a failure boundary, not enterprise HA. Three containers (`services/auth`, `services/core`, `services/ai-sync`) with per-container resource limits on that VM (ADR-37). Database scaling path and tenant placement: ADR-38/39 (optimize → vertical → more PostgreSQL servers with tenant routing → dedicated instances; no sharding in V1; MySQL not a failover).


## Mobile and operational boundary
App lifecycle, secure cache, device crash monitoring, update runtime/API compatibility and poor-network paths follow MOBILE-ENGINEERING. CI/CD and protected release approvals in CICD. Azure Monitor/OpenTelemetry, external probe, Sentry and sanitized Langfuse, PITR + independent encrypted export/restore in OBSERVABILITY-RECOVERY. One canonical domain isolutionsaiii.com, erp/api/staging subdomains proposed; secondary .in only redirect. Explicitly measure NFR-SLO, not claim 99.9% with single node. Model provider receives minimized approved data only per PRIVACY-COMPLIANCE.

## Tenancy and workload isolation (ADR-61)
One shared PostgreSQL 17 server, one database per tenant, plus a control plane that knows who lives where.
```text
 request --> auth (token: tenant id)  -->  registry lookup (server-side only)
                                              |
        +-------------------------------------+-----------------------------+
        |  Control plane DB: tenant registry, auth sessions, identity (proposed)
        +-----------------------------------------------------------------+
        |  Server A (shared)                      Server B (later, if needed)
        |   tenant_1 DB   tenant_2 DB  ...        tenant_9 DB (heavy, dedicated)
        +-----------------------------------------------------------------+
 shared on one server: CPU, RAM, disk  ->  limits, budgets and load shedding protect them
```
The tenant is taken from the verified token and live membership; a database name or host from a client is never used. Connection pools are lazy and bounded by one server-wide budget. Heavy work (reports, exports, sync, AI) has its own capacity budget and tenant-fair scheduling so login and light requests keep headroom. If Valkey is down the limits fall back to bounded in-process budgets and heavy work is shed. Separate databases do not isolate CPU, memory or disk by themselves. Moving a tenant to another server follows the relocation procedure in ADR-61 and changes no client contract.

## Module boundaries (extensibility, DECISIONS #63)
Keep these separate so a schema or source change touches one layer only: database models; API validation schemas; business services; database access and tenant routing; Desktop ERP synchronization adapters; mobile and web UI. Contracts between layers are versioned and stable. The product is a metadata-driven report engine: report definitions, filters, columns, permissions and outputs are data (manifests), never hardcoded screens; reports run only on approved registered data sources with parameterized queries and server-side authorization.
