# Upcoming work: file-level plan (not executed, for approval)

Status: PLAN ONLY. Nothing below is built or merged. Each step waits for the owner's decision listed in "Decisions needed first".

## Step 1: sync and reports chains
- No new files. Each pull request is merged as it stands, with fixes only where a test fails.
- Merge order and base branches are in the "Merge order" section below.

## Step 2: T12 mappers (real Desktop ERP schema)
- New: `services/ai-sync/aisync/sync/mappers/`, one module per entity, registered in `registry.py`.
- Test data: synthetic fixtures built from the schema structure only (column names and types), under `services/ai-sync/tests/fixtures/`. No client values go into git.
- The real client schema stays outside the repository until the privacy review and the T12 gate are closed.

## Step 3: mobile live wiring
- New: `apps/mobile/src/reports/liveReportsTransport.ts`, calling `apiClient.ts`.
- Changed: `apps/mobile/src/reports/reportsApi.ts`, replacing `mockReportsTransport` calls with the live transport.
- New, after gate G-D13: `apps/mobile/src/sync/` for the polling loop with a delta cursor.

## AI router (after the owner's approval of cloud AI providers)
- New: `services/ai-sync/aisync/ai/` with routers, provider adapters and a draft store.
- New migration: `ai_draft_proposals`, a staging table only. AI never writes to ledger tables.
- `services/ai-sync/aisync/config.py`: environment-variable names only. Values are never committed.
- Table names `challans`, `invoices`, `ledger_entries` come from the T12 schema, not from guesses.

## Reporting (Django)
- New: `services/core/core/reporting/` for template and data endpoints.
- FastReport integration after the licence decision.

## Decisions needed first
1. Cloud AI providers (Gemini, Sarvam): approve or reject, given decision D9 (local models only).
2. Reporting endpoints go in Django (`services/core`), not ai-sync. Recommended: yes.
3. FastReport licence purchase, or another report designer.
4. Mobile sync: polling with a delta cursor first, real-time later. Recommended: yes.
5. Merge order below: which pull requests the owner gives a named yes to.

## Merge order (base branch checked on GitHub)
| Order | PR | Base before merge | Chain |
|---|---|---|---|
| 1 | #60 T13a sync foundation | main | Sync |
| 2 | #61 T13a reconcile | #60, retarget to main | Sync |
| 3 | #62 T13c connector (C#) | main | Sync |
| 4 | #64 T13c ingest | #61 | Sync |
| 5 | #65 T14 control commands | #64 | Sync |
| 6 | #72 T13 scheduled sync | #65 | Sync |
| 7 | #74 T14 alerts | #72 | Sync |
| 8 | #66 T07 report catalogue | main | Reports |
| 9 | #67 T08 search | #66 | Reports |
| 10 | #68 T09 paging | #67 | Reports |
| 11 | #69 T10 groups | #68 | Reports |
| 12 | #71 T11 favourites | #69 | Reports |
| 13 | #76 M3 report contract | #71 | Reports |
| 14 | #70 MR1 mobile report list | main | Mobile |
| 15 | #73 MR1 grid and tree | #70 | Mobile |
| 16 | #77 T19 credit ledger | main, rebased after #76 | Credits, needs G-WALLET |

Not in this order: #75 (handoff docs, owner decision), #78 (CI-only draft, never merge), #79 (dependency-bot update, separate).

Blockers on this order:
- Step 16 (#77) resolves a four-file conflict (`settings.py`, `tenancy.py`, `urls.py`, `pyproject.toml`). `tenancy.py` needs Claude's security review.
- The dependency audit step fails until decision D10 is made.
- PR #60's failing tests must be diagnosed before its merge.
