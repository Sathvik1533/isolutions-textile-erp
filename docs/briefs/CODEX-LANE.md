# Brief: Codex lane B (CX1 to CX4), parallel to Antigravity's T04

Status: **DRAFT until Sathvik writes "approved: CX1-CX4"**. Template: docs/TASK-BRIEF-TEMPLATE.md (read it first; all of it applies). Reviewer: Claude. Report: docs/reports/CODEX.md (your only shared-doc edit).

## Why this lane
These four items close production gaps that do NOT depend on T04 (login), so they can run at the same time as Antigravity without blocking it. All are local-only: no purchase, no deployment, no real data.

## Context to read
AGENTS.md, HANDOFF.md (top), docs/reports/README.md, DECISIONS #41 to #52, TECH-DEBT D04 to D09, D11, D12, docs/OBSERVABILITY-RECOVERY.md, docs/NFR-SLO.md, `services/ai-sync`, `infra/`, `services/core/core/synthetic_seed.py`.

## File ownership (stay inside it)
- **You own:** `services/ai-sync/**`, `infra/compose/verify.py`, `infra/backup/**` (new), `scripts/perf/**` (new), `docs/reports/CODEX.md`.
- **Shared, minimal edits only** (touch only the lines for your own service, rebase on main before handover): `infra/compose.yaml`, `infra/compose/bootstrap.sh`.
- **Antigravity owns:** `services/auth/**`, `services/core/**`, `apps/mobile/**`, `packages/**`. Do not edit them. Reading is fine.
- **Never edit:** `.github/**`, `docs/DECISIONS.md`, `docs/TECH-DEBT.md`, `docs/PROGRESS.md`, `HANDOFF.md`, `AGENTS.md`, `CLAUDE.md`, `.gitleaksignore`. If CI needs a change, write the exact proposal in your report; Claude and Sathvik decide.

## Items (do them in this order; one branch and one draft PR each: `feat/CX1-...`, `feat/CX2-...`, ...)

### CX1 Alembic for ai-sync (closes D07)
**Do:** replace hand-written `SCHEMA_SQL` in `aisync/db.py` with an Alembic baseline migration for `idempotency_claims` (with `payload_hash` and the D06 grants: runtime role `aisync_app` has INSERT and SELECT only) and the TEMP `mock_effects` table. Migrations run as the owner role, never as the runtime role. The service must fail closed at startup if the schema is not at head (no auto-create in production). Add the migration files to the image and extend the build-time guard.
**Out:** any new table, any change to Celery or task behaviour.
**Acceptance:** fresh database `upgrade head` gives a schema equal to what `SCHEMA_SQL` produced (compare `information_schema` and grants, show the diff is empty); `upgrade`, `downgrade`, `upgrade` works; `aisync_app` cannot UPDATE, DELETE or TRUNCATE claims (test against real PostgreSQL 17.11); starting against an un-migrated database refuses with a clear error; all 104 existing tests still pass; ruff, mypy, pip-audit clean.

### CX2 Cold start and first-request measurement (closes D11)
**Do:** extend `infra/compose/verify.py` to measure, for core, auth and ai-sync: container start to first healthy `/healthz`, first `/readyz`, first real request versus the 100th, over at least 10 cold starts each. Print a table with min, p50, p95, max.
**Out:** any pass/fail threshold (targets belong to T32 and need Sathvik's approval), any workflow edit (print to the job log).
**Acceptance:** numbers from a real CI amd64 run (link it) and, separately, development numbers from your machine, each labelled; the step never fails the job because of a number, but does fail if a service never becomes healthy; a service that cannot start produces a clear error, not a hang (bounded timeout).

### CX3 Backup and restore drill, local (pre-work for M7)
**Do:** `infra/backup/` with a backup script (`pg_dump -Fc` of the Compose PostgreSQL including the synthetic seed and the `auth` and `aisync` schemas) and a restore script into a fresh throwaway container, plus a verification script. Record local backup size, backup time and restore time (RTO baseline, labelled local, not a production claim).
**Out:** WAL archiving, point-in-time recovery, any offsite or object storage. If you conclude offsite storage is needed, open your reply with "R2 PURCHASE NEEDED NOW: CX3, <what>, <size>" and stop that part; never create an account or bucket.
**Acceptance:** after restore, per-tenant row counts and the deterministic checksums equal the originals (1M seed, 10 tenants, 534.25 fixture); roles and grants survive (`aisync_app` still cannot delete claims); a truncated or corrupted dump is detected and the restore refuses; restoring into a non-empty database is refused unless an explicit flag is given; scripts contain no password (read from the secret files used by Compose); the throwaway container is always removed, also on failure; Gitleaks clean.

### CX4 PostgreSQL performance baseline on the 1M seed (pre-work for T25)
**Do:** `scripts/perf/` with six report-shaped queries on `temp_synthetic` (tenant-filtered list with keyset paging versus OFFSET, group-by, date range, text search, nested JSON aggregation of the 5-piece fixture, a top-N). For each: `EXPLAIN (ANALYZE, BUFFERS)`, p50 and p95 over 30 runs, cold and warm cache. Propose indexes **in the report** and measure them on a throwaway copy of the temp schema only.
**Out:** any change to real schemas, any index applied to a non-temp table, any claim that a number is a target.
**Acceptance:** report table of query, plan summary, p50, p95, rows scanned, buffers, with and without the proposed index; every query tenant-scoped (a test proves a query without the tenant filter is rejected by the script); results labelled "development evidence only" unless you ran them in CI amd64; the database and temp copies are removed afterwards.

## After CX4: the Codex queue (do not start without Claude's brief)
1. **T19** subscription and credit reservations with simulated payments (concurrency, idempotency, release). Files: `services/ai-sync` and a new billing module as the brief says.
2. **T20** FastAPI model adapter with allowlisted read-only tools, traces and evals, mock model only, no raw SQL, token caps.
3. **T13** worker, outbox and ingestion with idempotent replay against the canonical DTOs (not the real schema).
Not yours: T12 (needs Mama's real schema), M7 deployment and spend, M8 UAT. Antigravity builds T04 to T11. Claude writes each brief when its prerequisites are accepted.

## Real-world tests (template section 5, mandatory for every item)
Hostile and awkward input (empty, huge, regional digits, trailing newline), a dependency down mid-run (kill PostgreSQL during backup or migration: no half-applied state), a second run of the same script (idempotent), a concurrent run, and for each safety test a visible failing control (show it fail against the broken or unfixed version first).

## Order of work and stopping
Estimate first (DECISIONS #51). Branch from latest main. Tests before code. Draft PR per item, CI green on the exact head SHA. At every stopping point and when usage runs low, update your section in docs/reports/CODEX.md and commit it. Blocking design question: write it under "Questions for Claude" and stop on that item, then continue with the next item if it does not depend on it.

## Pre-set answers (do not ask again)
PostgreSQL 17.11 in Docker only; no Supabase; Python 3.13 with Poetry 2.5.1; `uv`/`bun` rules from AGENTS.md; opaque ids and synthetic data only; Celery 5.7.0 and Valkey 9.2.2 are final (#52).
