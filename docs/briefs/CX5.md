# Brief: CX5 tenancy routing and connection-budget spike (lane B, PRIORITY 1)

Status: **Approved for assignment by Sathvik, 18 Dec 2026.** Template: docs/TASK-BRIEF-TEMPLATE.md (all of it applies). Reviewer: Claude. Report: docs/reports/CODEX.md. Builder: Codex.

Written for: the Codex builder and Sathvik.

## Why this goes first
DECISIONS #61 and #62 chose one database per tenant on one shared PostgreSQL 17 server, with bounded pools, a global connection budget and a pooler decision (PgBouncer) that is **deferred to this spike**. T05 and T06 (Antigravity, lane A) cannot lock their routing, pool and migration design until these numbers exist. Findings are evidence, not decisions: Claude and Sathvik decide.

## Context to read
AGENTS.md, HANDOFF.md (top), docs/adr/0061-database-per-tenant-workload-isolation.md (all, especially sections 7 and 8 and the consequences), DECISIONS #44, #50, #61, #62, #63, docs/NFR-SLO.md (N21 to N26), docs/briefs/CODEX-LANE.md, `infra/backup/` and `scripts/perf/` (your own CX3 and CX4 patterns: throwaway containers, file secrets, cleanup, labels).

## File ownership
**You own:** `infra/tenancy-spike/**` (new), `services/ai-sync/tests/test_tenancy_spike_tools.py` (new, a thin wrapper so CI runs the harness unit tests), `docs/reports/CODEX.md`. Lane A owns `services/auth`, `services/core`, `apps/mobile`, `packages`: do not edit them. Never edit `.github`, DECISIONS, TECH-DEBT, PROGRESS, HANDOFF, AGENTS, CLAUDE.md, `.gitleaksignore`, `infra/compose.yaml`. If CI needs a change, write the exact proposal in your report.

## Scope
**In:** a local, throwaway harness (Docker PostgreSQL 17.11 pinned by digest, same pins as CX3 and CX4) that creates **15 synthetic tenant databases** (configurable; also run 30 as a stretch) on ONE server, each with its own role and password (file secrets, never in argv), then measures:
1. **Connection arithmetic.** Set `max_connections` to values you verify from Azure's documentation for the small pilot tiers (record the source and the numbers; mark anything you cannot verify as NOT VERIFIED). Show what happens with naive per-tenant pools of a fixed size (exhaustion), then with **bounded lazy pools under one global budget** and **idle-pool eviction**. Record connections used idle and active.
2. **Exhaustion behaviour.** When the budget is spent, a request must fail fast with a clear, retryable error (the service maps it to `503` with `Retry-After`), never hang and never take reserved connections. Reserved connections for admin, migrations and the control plane must stay available. Test with a heavy tenant holding its maximum while a light tenant and a control-plane lookup still succeed.
3. **Tenant routing correctness.** A pure `resolve_route(verified_claims, registry)` prototype that takes the tenant ONLY from verified claims and a server-side registry; a forged database name, host or tenant id in any client-supplied field is ignored. Credentials: tenant A's role cannot connect to tenant B's database or read B's data (actual denial codes), and cannot create objects in the control plane.
4. **Transaction safety.** A connection returned to a pool with an open transaction, a leftover `SET` (not `SET LOCAL`), a held advisory lock or a changed `search_path` must not leak into the next tenant's request. Prove the reset logic with real sessions; show the failing control.
5. **PgBouncer compatibility (decision input).** In a throwaway container, test transaction pooling against the same workload: named prepared statements, `SET LOCAL`, advisory locks, `statement_timeout`, long transactions, migrations via a direct (unpooled) connection. Record which patterns break and which work. Build the PgBouncer image from the pinned PostgreSQL image's package source (or another source you justify with a pinned digest and licence); do not pull an unvetted image. PgBouncer is **not adopted** by this brief.
6. **Memory.** PostgreSQL and pooler resident memory with 0, 15 and 30 tenant databases, idle and under a light mixed load, plus per-database catalog overhead; one CPU and 384 MiB like CX4 unless you justify otherwise.
7. **A one-page recommendation table** (facts only): pooler needed or not at 15 tenants and at the pilot `max_connections`, per-tenant pool maximum, global budget formula, idle timeout, reserved connections. Mark every number "development evidence only".

**Out:** any Django or FastAPI integration (lane A), any change to Compose, any pooler adoption or pin, any cloud resource, real data, any claim that a number is a target.

## Acceptance (copy into your report; each safety row needs a negative test and a control)
| # | Criterion | Evidence |
|---|---|---|
| 1 | 15 tenant databases, per-tenant roles, file secrets, throwaway cleanup (success and injected failure) | actual run output, cleanup proven |
| 2 | Naive pools exhaust the budget; bounded lazy pools with eviction do not | numbers for both, same workload |
| 3 | Exhaustion fails fast and retryably; reserved connections survive; light tenant unaffected by a heavy one | measured latencies and error codes |
| 4 | Forged tenant, database or host is ignored; cross-tenant connect and read are denied | tests plus actual denial codes; a failing control when the guard is removed |
| 5 | Connection reset prevents state leaks across tenants | tests with the leak reproduced first |
| 6 | PgBouncer compatibility matrix (works, breaks, workaround) | per-pattern result |
| 7 | Memory at 0, 15 and 30 tenants, idle and light load | table, labelled |
| 8 | Recommendation table and every NOT VERIFIED item listed | in the report |

## Real-world tests (template section 5)
Hostile and awkward tenant ids (empty, 65 characters, trailing newline, regional digits, uppercase variants of a UUID), a database killed mid-run, the same run twice, a concurrent run (one lock), disk full injected, clock and timezone not used for decisions, partial state cleaned.

## Time and handover
Give Sathvik your own estimate per step first (DECISIONS #51). Claude's expectation, a lower bound: **about 4 to 6 hours** of build and runs, little CI waiting because the evidence is local. One branch `feat/CX5-tenancy-spike` and one DRAFT PR from the latest `main`. Update docs/reports/CODEX.md at every stopping point (PR link, head SHA, exact re-run commands, the acceptance table with evidence, what you did NOT verify, estimate versus actual, model). Never merge. Evidence is "development evidence only" unless a CI job ran it.

## Stop and report if
A number would require a paid resource, a tenant database name or credential would have to appear in a log or argv, the harness needs a dependency that is not already pinned in the repo, or you find that the shared-server design cannot meet the budget at 15 tenants (that is a finding to report, not hide).
