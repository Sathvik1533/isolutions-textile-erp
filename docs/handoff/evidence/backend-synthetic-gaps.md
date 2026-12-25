# Gap register: backend synthetic-first build (TEMP)

Branch: feat/synthetic-delta-feed. Scope: the change feed, its HTTP behaviour, the FastAPI route, the source interface, and the synthetic source. Nothing here reads the Desktop ERP schema.

## Plug-in points for the real schema (T12)
When the real schema arrives, only these change. Routes, handlers and tests do not.
1. A new builder in `aisync/sources/registry.py` (for example `erp_sqlserver`), implementing `aisync/sources/base.py:ChangeSource`.
2. The mapper from the real tables to `SyntheticRecord`-shaped rows (planned: `aisync/sync/mappers/`).
3. The registry setting `SYNC_SOURCE` in the deployed environment.
The client contract (`schema`, `records`, `next_cursor`, `has_more`, problem+json errors) does not change.

## Gaps
| ID | Area | Severity | Status | Proof or reason |
|---|---|---|---|---|
| G-01 | Performance: each page re-sorted the whole dataset | HIGH | CLOSED | Measured on 60,000 synthetic records, 50 per page: before p50 26.07 ms, p95 30.48 ms, max 51.96 ms. After (indexed source): p50 0.014 ms, p95 0.028 ms, max 3.52 ms. Build cost once: 51.5 ms. Equivalence with the reference function: test_synthetic_source_equivalence (3 tests, every page size, random cursors). |
| G-02 | Synthetic route could be mounted outside local/CI | HIGH | CLOSED | mount_changes_route refuses staging, production and empty APP_ENV. Break check: removing the guard fails 3 tests. |
| G-03 | Empty source setting silently used the default | MEDIUM | CLOSED | Empty or padded SYNC_SOURCE refused. test_unknown_source_name_is_refused. |
| G-04 | Synthetic data served in production | CRITICAL | CLOSED | select_source refuses synthetic outside local/ci. Break check: 2 tests fail. |
| G-05 | Cursor accepted impossible dates | HIGH | CLOSED | test_malformed_cursors_fail_closed; failed before the fix. |
| G-06 | Request id or query values echoed back | MEDIUM | CLOSED | test_refusal_never_echoes_the_input; invalid request ids replaced. |
| G-07 | No authentication on the route | CRITICAL before staging | OPEN | Acceptable only in local and CI, which the mount guard enforces. Must be closed before any staging use. Needs the auth service integration. |
| G-08 | No database persistence | HIGH | OPEN | The feed reads from memory. The ai-sync environment has no psycopg; core has it. Needs the database test environment and approval to use it. |
| G-09 | No load test | HIGH | OPEN | Needs a running server and a load tool (k6 or Locust). Not run. |
| G-10 | Tests not in CI | MEDIUM | OPEN | The new test modules are not in the project CI command. Needs the CI change reviewed. |
| G-11 | Starlette warning about httpx | LOW | OPEN | Test-client deprecation warning, not an error. Fix when the test client is upgraded. |
| G-12 | Memory per company not measured | MEDIUM | OPEN | The index holds every record in memory. Measure before any dataset above 10,000 per entity. |
| G-13 | AI router (approved) | HIGH | NOT STARTED | Needs the provider decision (D9) before any cloud call. Only a mock provider and a draft store can be built now. |
| G-14 | Django reporting endpoints (approved) | HIGH | NOT STARTED | Belongs in services/core. Not started in this build. |
| G-15 | Mobile live wiring (approved) | HIGH | NOT STARTED in this branch | Kiro is working on the mobile sync client in its own folder. Live wiring is still to be built. |

## Tests and checks
- Backend synthetic tests: 61 (feed, HTTP, routes, source selection, equivalence, mount guard), all passing on Python 3.13 in the ai-sync environment.
- Deliberate-break checks: tenant filter (6 tests fail), cursor comparison (5 tests fail), unknown parameters (2 fail), request id echo (1 fails), production refusal (2 fail), mount guard (3 fail).

## Shortcuts with upgrade triggers
- SHORTCUT: the index is built in memory; upgrade with G-08 (database-backed source).
- SHORTCUT: MESSAGES wording is copied from aisync/problems.py; upgrade when routes share that module.
