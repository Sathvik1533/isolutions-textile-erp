# Sync Engine Audit (Stage 1, 22 Dec 2026)

- **Status:** audit only. Evidence is from reading committed code on GitHub. **I did not run the backend sync tests here**; the numbers below are not re-verified.
- **Question:** is there a real synchronization engine in the Mobile project, and what is real versus simulated?

## Findings

| Area | What exists | Real or simulated | Evidence |
|---|---|---|---|
| **Mobile app** | No sync engine. Offline support is a read-only saved copy of the report catalogue (CR-01), plus a session cache. No upload queue, no retry of writes, no conflict handling. | Real but read-only | `grep` for sync, outbox, replay, conflict in `apps/mobile` finds only auth and cache code |
| **Mobile direct database access** | None. Mobile talks only to backend HTTP APIs. | Correct per architecture (M14) | `grep` for supabase, postgres in `apps/mobile` finds nothing |
| **Backend sync engine (T13a slice 1, PR #60, branch `feat/T13a-sync-foundation`)** | Real Postgres-backed batch engine: locked per-(tenant, source) checkpoint, idempotency claims, quarantine of bad events, mapper registry with unknown-mapping errors, source-order checks | Real code. **Its source is synthetic** and its sink writes to `aisync.sync_records` (a synthetic sink for slice 1) | `services/ai-sync/aisync/sync/engine.py` (194 lines), `registry.py`; engine docstring line 44 says "Synthetic sink for slice 1" |
| **Sync evidence** | Claimed by the PR author: tests pass; not re-run here | Unverified | PR #60 is `BEHIND` its base and not merged |
| **Supabase decision** | Decision #74 (dev database only, Free plan, Mumbai region, no Supabase Auth or Data API, no real data until privacy review) | Approved 19 Dec, but recorded only in PR #59, **which is not merged** | `docs/DECISIONS.md` on branch `docs/decision-74-supabase`; main ends at decision 73 |
| **Supabase setup** | `scripts/supabase-dev/bootstrap.sh`, `verify_security.sql`, `docs/reports/SUPABASE-DEV.md` on branch `feat/SB1-supabase-dev` (PR #58) | Scripts only; no evidence a project exists or was run | `git ls-tree` on that branch |
| **Secrets in tracked files** | No Supabase project URL, service key or token found | Clean | `git grep` for `supabase.co`, `sb_secret_`, JWT-shaped strings: no match in code |

## What this means

1. **The app has no sync engine to make "real".** Mobile is online-first. A "sync" for Mobile only exists once there is something Mobile writes offline. Nothing today writes offline, so the honest answer is: nothing to synchronize yet.
2. **The only real engine is the backend T13a work,** and it is for the Desktop-to-cloud direction (ERP events into the cloud). It is a sound base for Stage 3 (checkpoints, idempotency, quarantine, mapper registry), but it still runs on a synthetic source and sink, and it is not merged.
3. **Supabase must sit behind the backend API, not beside it.** Decision #74 forbids Supabase's Data API and Auth. Mobile connects to the core and auth services, which connect to Supabase as a PostgreSQL host. "Mobile connects to Supabase directly" would break architecture rule M14 and decision #74.
4. **Nothing in the repository gives access to a live Supabase project.** I cannot inspect the dashboard or the schema from here, and I must not handle a service-role key. Access needs the owner.

## What is needed to proceed (owner)

| # | Need | Why |
|---|---|---|
| S1 | Create the Supabase development project (Free plan, Mumbai) and give me a **read-only inspection path** through a secret stored outside the repo | To inspect the schema and verify persistence (Stage 2) |
| S2 | Approve merging PR #59 (records decision #74) before any Supabase work | #74 is the authority for the dev database; it is not on `main` yet |
| S3 | Approve PR #60 (T13a) separately, after review | It is the only real sync engine; it needs an update from `main` first |
| S4 | Define what Mobile must write offline (for example favourites, preferences, a draft) | Without it there is no Mobile sync to build |
| S5 | Confirm Mobile uses the backend API only, never Supabase directly | Architecture and decision #74 |

## Plan once approved

- **Stage 2:** Mobile reads and writes through the core API against Supabase; verify persistence in the dashboard; test RLS, tenant isolation and retries.
- **Stage 3:** generalise the T13a engine (checkpoints, idempotency, quarantine, mapping) with explicit entity mappings.
- **Stage 4:** SQL Server adapter, only when the Desktop ERP schema exists. Not claimed before it does.
- **Stage 5:** end-to-end tests across Desktop, Mobile and Web. Not claimed before Stage 4 exists.
