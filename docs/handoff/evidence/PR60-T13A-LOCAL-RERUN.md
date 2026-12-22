# PR #60 (T13a sync foundation) independent local rerun, 22 Dec 2026

- **Scope:** `services/ai-sync` on `feat/T13a-sync-foundation`, read-only review. Nothing merged or pushed to that branch.
- **Environment:** Python 3.13.16 (Homebrew), locked dependencies via `poetry install --no-root`, local PostgreSQL 17 server on this Mac, one disposable database and role created for the run and removed afterward.
- **Ruff:** `All checks passed!`
- **Pytest, no database:** 147 passed, 1 failed (`test_celery.py::test_mock_ai_raises_transient_error_when_fail_times_not_reached`): `APP_ENV` was unset in my shell. Environment, not logic. Not yet re-run with the variable set.
- **Pytest, with a disposable database:** 169 passed, 2 failed, 9 errors, 51 subtests passed.
  - Failures: the Celery test above; `test_idempotency_db.py::test_the_runtime_role_cannot_update_or_delete_claims` (my single test role has owner rights, so the privilege check cannot hold).
  - Errors: 9 in `test_migrations_db.py`, which expect a separate migrator role and runtime role as the CI bootstrap creates them.
- **Conclusion:** the core sync tests (`test_sync_db.py`) and the idempotency tests pass against a real PostgreSQL. The failures are consistent with my single-role local setup, not with the sync logic, but I have **not** proven that. PR #60's own CI reports 16 checks passing. A green local run with the CI role layout is still needed.
- **Not verified:** the synthetic source and sink are unchanged; no live Supabase round trip; no tenant-isolation test beyond what the suite contains.
