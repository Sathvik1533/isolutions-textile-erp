# Task backlog (small agent tasks)
Naming (stage/milestone, feature, task, session, PR) is defined in [STAGES.md](../STAGES.md#execution-model-and-naming-revision-12). The "Stage" column below holds the milestone ID.
Each task must have acceptance evidence and update PROGRESS.md; all initially Planned.
| ID | Stage | Task | Acceptance |
|---|---|---|---|
| T00 | M0 | Read docs, inventory, verify version compatibility and blockers | Written plan/decisions, no purchase |
| T01 | M1 | Reuse existing repo, scaffold local Compose | Local health checks, CI, lint and [debt acceptance](TECH-DEBT.md) |
| T02 | M1 | Canonical OpenAPI DTO fixtures and reproducible seed | 1M rows generator, isolated tenant data |
| T03 | M1 | Expo UI shell, theme tokens | Android/iOS dev build or clear device limitation |
| T04 | M2 | Mock verifier and JWT/session | Negative/idle/refresh/revoke tests |
| T05 | M2 | Tenant/context API and UI | Cascade/single/no access tests |
| T06 | M2 | RBAC/RLS and permission epochs | Zero cross-tenant regression leaks |
| T07 | M3 | Report catalogue and manifest | New authorized report without app code |
| T08 | M3 | Search/filter/snapshot API | Manual Search, error/empty/late response behavior |
| T09 | M3 | Grid/paging/preferences | Saved resets, current position, no excessive render |
| T10 | M3 | Nested JSON aggregation/group/drill | 5-piece fixture 534.25, exact grouping, no invention |
| T11 | M3 | Favourites/last 10 recents/workspaces | User/company sync, permissions |
| T12 | M4 | Real ERP mapping/contract signoff | Source schema/IDs/dialect rules approved |
| T13 | M4 | Worker/outbox/CT ingestion and replay | Idempotent, source impact, reconcile |
| T14 | M4 | Control commands/acks and verifier | Offline behavior, source no unauthorized writes |
| T15 | M5 | Excel/PDF and print jobs | Snapshot parity, permissions, real supported printers |
| T16 | M5 | Admin, communication settings and share | Modes/toggles/approved send/audit |
| T17 | M5 | Audit filters, dates, summaries, paging and output | Detailed Notion acceptance suite |
| T18 | M5 | Deterministic BI/grouping | Golden totals/graphs |
| T19 | M6 | Subscription/credit reservations and simulated payments | Concurrency/idempotency/release |
| T20 | M6 | FastAPI model adapter, tools, traces/evals | No raw SQL, token caps, negative tests |
| T21 | M6 | Speak to ERP | Multilingual benchmark, approved filters/manual search |
| T22 | M6 | AI BI assistant | Verified facts/citations/abstention |
| T23 | M6 | Smart Entry actual schema/template | Voice/photo/manual, review/approval/export |
| T24 | M7 | Quote, DNS/TLS, staging CI/CD and restore | Approved spend, rollback, privacy checks |
| T25 | M7 | 1M/10M and concurrency/soak | Metrics under agreed target, no source impact |
| T26 | M8 | UAT and pilot | Mama signoff, support and release checklist |


## Added mobile production tasks (do not defer verification)
| ID | Milestone | Task | Acceptance |
|---|---|---|---|
| T27 | M0 | Approve NFR-SLO/OS device matrix/traffic/retention | Open — record owner targets, risks and approval evidence |
| T28 | M1 | Protected CI, version pins, test harness, EAS profiles | PR checks/build and scan evidence |
| T29 | M2-M6 | Device lifecycle/cache/accessibility and real-device E2E | Android/iOS release candidates pass critical paths |
| T30 | M6 | AI privacy consent, benchmark/evaluation and cost gate | Provider terms approved, quality/cost/fallback evidence |
| T31 | M7 | Domain/DNS supervised redirect and .com API TLS | Primary live, 301 root/www verified, no mail impact |
| T32 | M7 | Monitoring/alerts, redaction, operational ownership | Synthetic fault alerts acknowledged, runbook |
| T33 | M7 | Managed PG PITR, encrypted export, restore/VM rollback | Measured RPO/RTO, reconciliation and drill evidence |
| T34 | M7 | Real-world load/soak and independent mobile/API security review | NFR gates pass, critical/high resolved |
| T35 | M7-M8 | Privacy rights/SDK disclosure, store billing policy and signed builds | Approved legal/distribution, TestFlight/Play tracks |
| T36 | M8 | Limited pilot, staged rollout and GA go/no-go | RELEASE-CHECKLIST signoff + monitored results |


## M0 foundation sub-tasks (ADR-17)
| ID | Stage | Task | Acceptance | Status |
|---|---|---|---|---|
| T00a | M0 | Separate git repo, structure, policies, templates, .env.example | Hygiene check passes; no secret-bearing files | Implemented |
| T00b | M0 | GitHub Actions foundation (hygiene, actionlint, gitleaks, dependency review, gated app/docker/migration/deploy workflows) | First CI run green on GitHub; app jobs show skipped | Implemented, CI NOT RUN |
| T00c | M0 | Shared Claude–Codex protocol, handoff checkpoint, workflows, learning docs | AGENTS.md + docs present; links valid | Implemented |
| T00d | M0 | Personal skills for project-specific gaps (10) + native plugin mapping | 10 SKILL.md with valid frontmatter, loaded by Claude Code | Implemented |
| T00f | M0 | Phase A agent toolkit install + docs/AGENT-TOOLKIT.md | `claude plugin list` shows each enabled | Implemented  |
| T00e | M0 | Create GitHub repo, push, protect main | Repo exists, main protected, CI run recorded | Done: public repo, protected main, CI green on cf358cb (open: author email in cf358cb) |
| T00g | M0 | Session discipline: memory tools (Claude-Mem, graphify, EGM), session start/end workflows, API/domain ADRs | Plugins enabled + opt-outs verified; skills valid; CI green on PR | Implemented |
| T00h | M0 | Ponytail / implementation-efficiency policy | AGENTS + toolkit policy, TECH-DEBT.md, PROGRESS metrics columns; CI green | Implemented |
| T00.2 | M0 | Version pins, licence review and auth compatibility | Approved backend baseline and PRs #1–#3 merged. D6 tracked in T27. | Verified and closed |
| T01 (acceptance addition) | M1 | Also: Poetry projects for services/core and services/ai-sync; Valkey + Celery check (ADR-34); retain the 87-test spike until T04 transfers tests to their owning services, run in CI on Django 6.1.4 and the 5.2 LTS fallback; Valkey check also covers ack, worker recovery and duplicate processing (D2); pip-audit as a dev dependency of each service (CI calls `poetry run pip-audit`); Django 6.1.4 pins per approved D1 | listed checks pass | Done: T01 merged (PRs #6 to #12), CI amd64 14/14 |
| T03 (acceptance addition) | M1 | Also: live-preview workflow (docs/MOBILE-ENGINEERING.md "Live preview"), dev commands, Expo Go first, LAN API URL for physical devices | Expo QR works on a real phone or limitation documented | Partial: UI shell merged (#8, #11); phone preview reported by Sathvik but not recorded as evidence; LAN development configuration not built |
| T00.2 (security review) | M0 | AUTH / N08, R8 and R10 accepted | 87/87 on both Django versions in both modes on main | Verified |
| T00.2 (revision 3) | M0 | Auth correction (ADR-37): AUTH-ARCHITECTURE contract; auth-contract spike (FastAPI issuer + Django verifier) replaces the simplejwt spike; DB architecture/scaling ADR-38/39; F08 → T16 (ADR-40) | Spike 72/72 on 6.1.4 and 5.2.20, locally and in CI (both modes); superseded by final security suite | Verified |
| T01 (auth acceptance) | M1 | Scaffold `services/auth` (D9 approved) with Poetry; Poetry installed/verified without system Python changes; pip-audit scan verified on real services; session Valkey instance (noeviction + AOF) alongside cache and broker; Celery ack, worker recovery, duplicate processing; structured JSON logs with `X-Request-ID` correlation across auth → Django | Listed checks pass; skipped CI never reported as passed | Done: T01 merged; auth service skeleton then real login in T04 |
| T01 (image security) | M1 | Container image vulnerability scan for every service image in CI (amd64), failing on fixable high/critical findings; amd64 image build proven in CI while local development uses native arm64; no credentials in image layers, logs or `docker inspect` output (file-based secrets revisited in slice 5); in-flight request drain test on SIGTERM | Scan report attached to the PR; skipped scan never reported as passed | Done: Trivy and amd64 builds in CI (PRs #6, #15) |
| T04 (auth acceptance) | M2 | Auth service + Django verifier per AUTH-ARCHITECTURE: cross-service JWT validation and rejection (forged, expired, wrong `iss`/`aud`, `alg=none`/HS256, unknown `kid`); deleted/inactive users → 401 never 500 (PR #3 regressions); invalid credentials generic 401; refresh rotation, reuse detection (family revoked), no grace, client single-flight, reauthenticate on lost response; current logout and global logout; credential-epoch invalidation after ERP password change/deactivation; 15-min idle with throttled activity touch (≤1 write/min, never later than 15 min); auth rate limiting 429 + `Retry-After`; authoritative introspection every time, Auth/DB unavailable → 503 even with a warm cache; problem+json errors with request ID; key rotation drill | All cases automated | Done: PR #17 merged (`9293bc0`), CI 17/17; Django 5.2 fallback not in CI (open decision) |
| T05/T06 (auth acceptance) | M2 | Live permission invalidation (permission epoch, F04); cross-tenant access prevention (token `tid` vs live membership, RLS); direct Django endpoint access attempts denied | Zero leaks | Planned |
| T13/T20/T32 (resilience acceptance) | M4–M7 | Exponential backoff with jitter; idempotency keys for retried business operations; circuit breakers on ERP verifier, connector and AI providers; DB and Valkey outage drills; AI outage/quota/rate limit never blocks auth, reporting or deterministic features (separate AI queue, bounded concurrency, resource limits) | Fault-injection evidence | Planned |
| T16 (F08 acceptance, ADR-40) | M5 | Client-facing monitoring: sync status and data freshness per company, relevant service availability, AI feature availability with actionable messages, company-level usage and permitted activity history; permission gated, tenant scoped | No secrets, raw logs, internal hosts or other tenants' data visible (negative tests) | Planned |
| T32 (F08 internal, ADR-40) | M7 | Internal engineering monitoring: provider latency/error rates, health checks, circuit-breaker state, queue backlog, AI cost/tokens/evaluation traces, database metrics, alerts, incident diagnostics | Synthetic faults alert and are acknowledged | Planned |
| T08/T10/T18 (DB performance, ADR-38/39) | M3–M5 | Synthetic **10 lakh (1M) and 1 crore (10M)** record datasets locally (no cloud purchase); realistic report search, filters, grouping, stock movements, concurrent sessions and sync bursts; measure p95/p99 latency, throughput, CPU, RAM, storage I/O, connection usage, sync lag; PostgreSQL dead tuples, WAL volume, write amplification and HOT-update ratio; EXPLAIN plans and selective indexes reviewed; no per-request activity writes | Report with numbers; workload mix stated as a hypothesis | Planned |
| T13 (sync performance) | M4 | Incremental sync with bounded batches, durable checkpoints, idempotent replay and reconciliation counts/totals; sync lag measured under the 1M/10M datasets | Replay produces identical totals | Planned |
| T29/T32 (pre-launch performance) | M7 | Repeat representative tests on production-equivalent Azure infrastructure before launch; local results are not evidence for a smaller VM/DB | Measured on target size | Planned |
| T05/T06 (tenancy acceptance, ADR-61) | M2 | Tenant registry and server-side routing spike: 15 tenants inside one connection budget (lazy bounded pools, optional pooler decision), Django multi-database routing and a migration fleet procedure with a version gate, control plane confirmed (existing core database evaluated as host, no new server; usernames unique only per tenant, decision D12 with Mama), pooler decided from the spike (at least 15 synthetic tenants, active and idle pools, exhaustion, routing, transaction safety, memory), per-tenant credentials so a tenant role cannot connect to another tenant database, forged tenant id or database name ignored; RLS and permissions kept inside each tenant database | Zero cross-tenant leaks, routing and budget evidence | Planned |
| T08/T10/T13 (workload controls, ADR-61) | M3–M4 | Statement deadlines, transaction limits, bounded query memory, pagination caps, tenant- and permission-scoped caches with freshness validation, tenant-fair Celery scheduling, separate capacity budgets (auth, reporting, sync, exports, AI), Valkey-failure fallback to bounded in-process budgets with load shedding | Tests per control, failures labelled, no unlimited fallback | Planned |
| T24/T25/T32 (tenancy evidence, ADR-61) | M7 | Heavy tenant with simultaneous light tenant, connection exhaustion prevention, fair queue and tenant throttling, Valkey and database outage, sustained-load protection with hysteresis and recovery, audit log of automatic actions, tenant backup, restore and relocation drill (write fencing, checkpoints, reconciliation, cutover, rollback), 10 lakh and 1 crore synthetic records, latency, resource, sync lag and cost projections for 10 to 15 tenants; protective actions and written operational runbooks (not monitoring-only) | Measured report; owner approval before any added cost; no production-ready claim without it | Planned |
| T05 to T10 (provisional synthetic textile schema, #63) | M2–M3 | Realistic provisional synthetic schemas and data for the domain concepts in DOMAIN-REPORTING (clients and companies, dynamic branches, outlets and years, employees, roles and permissions, designs, colours, qualities, piece-wise metres, stock, inward, outward, dispatch, parties and billing), as service-owned migrations on Docker PostgreSQL; marked provisional; no business tables in T01 | Migrations reproducible, data synthetic, nothing treated as the final ERP schema | Planned |
| T07/T08 (dynamic report engine rule, #63) | M3 | A new supported report configuration (manifest entry over an approved registered data source, parameterized query, server-side authorization) appears without a new React Native screen, component or app release; no unrestricted SQL from mobile, web or AI | Test adds a report by manifest only and proves no app change; negative test for arbitrary SQL | Planned |

## T00 review tooling follow-up
CodeRabbit repository settings, schema validation workflow and shared Claude/Codex instructions are implemented locally. Acceptance requires valid schema and hygiene checks, then a real hosted review recorded with URL and head SHA after App activation. Hosted activation remains unverified. See [CODE-REVIEW.md](CODE-REVIEW.md).



## Status board and new tasks (18 Dec 2026, DECISIONS #64 to #68)
The consolidated board (completed, running, ready, blocked, estimates, critical path) is [EXECUTION-BOARD.md](EXECUTION-BOARD.md). This file stays the one authoritative task list.
| ID | Milestone | Task | Acceptance | Status |
|---|---|---|---|---|
| T03P | M2 | Login polish per docs/DESIGN-SYSTEM.md login spec, platform adapter, O06 palette, expo-haptics | Claude's failing tests pass, no test edited, release-build performance numbers or NOT RUN | Running (Antigravity, branch feat/T03P-login-polish) |
| T04G | M2 | Google sign-in (Microsoft under consideration) per docs/briefs/GOOGLE-AUTH-AND-LOGIN-POLISH.md | Tests G1 to G10 | Blocked: open questions and T05 |
| T05.1 to T05.4 | M2 | Slices of T05 (docs/briefs/T05.md section 10) | 20-row acceptance matrix | Ready: needs Sathvik's "approved: T05" |
| T06.1 to T06.4 | M2 | Grants and epochs enforcement; per-tenant credentials and routing (uses CX5 findings); row-level security inside tenant databases (Claude writes the SQL); cross-tenant leak tests | Zero cross-tenant leaks | T06.1 built (PR pending, 19 Dec); T06.3 and T06.4 merged (#31); T06.2 next (CX5 merged) |
| CX2b | M1 follow-up | First workload request versus the 100th on the real T04 endpoints (closes D11) | docs/briefs/CX2B.md | Assigned (Codex), not started |
| CX5 | M2 pre-work | Tenancy routing and connection-budget spike (15 tenants, pooler decision input) | docs/briefs/CX5.md | Assigned (Codex), priority 1, not started |
| CX6 | M3–M4 pre-work | Workload-control building blocks in ai-sync | docs/briefs/CX6.md | Assigned (Codex), not started |
| T13a | M4 | Schema-independent synchronization foundation on synthetic canonical DTOs (slice 1: mapping interface, incremental engine, checkpoints) | docs/briefs/T13A.md | Assigned (Codex), after CX5 and CX6 |
| T13b | M4 | Real Desktop ERP mapping and integration | Formal schema and business-rule reconciliation first | Blocked: Mama's and the Desktop ERP developer's contract (T12) |
| T24 (prepare) | M7 | Azure plan and verified pricing within the 5,000 rupee ceiling | Costed plan presented to Sathvik before any billable resource | Claude preparing (DECISIONS #67) |
| T13c | M4 | Connector (ours) that runs next to the Desktop ERP's SQL Server: outbound HTTPS only, reads the ERP outbox or Change Tracking, calls the versioned mapping, sends typed changes to the sync engine; developed against a synthetic SQL Server source before the real schema (docs/ERP-INTEGRATION-KIT.md, reference contract section 15) | Install, update and rollback drill; source impact measured; no public SQL port | Planned: brief after T13a slice 1 |

