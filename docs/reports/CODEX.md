# Codex report (lane B)

Owner: Codex only. Format and rules: [README.md](README.md). Newest section on top.

## CX1 Alembic for ai-sync — WORKING
- **Branch / PR:** feat/CX1-aisync-alembic, [PR #15](https://github.com/Sathvik1533/isolutions-textile-erp/pull/15) (DRAFT). Tested CI head 3eeed67; latest checkpoint is the commit containing this report. Base caed924.
- **Model:** GPT-6.1 Sol, Codex. **Estimate / actual:** original 3–4½ hours incl. 30–60 minutes CI; roughly 45 minutes cumulative so far incl. approximately 5 minutes CI waiting (approximate wall time).
- **Files:** services/ai-sync/{Dockerfile,pyproject.toml,poetry.lock,aisync/db.py,aisync/worker.py,aisync/__main__.py,aisync/migrations/**,tests/test_schema_version.py,tests/test_migrations_db.py,tests/test_idempotency_db.py,tests/test_boundaries_and_startup.py,tests/container_smoke.sh}; this report. Claude's workflow commit 125b1c1 was merged, preserving history.
- **Re-run** from services/ai-sync: `poetry run ruff check .`; `poetry run ruff format --check .`; `poetry run mypy .`; `poetry run pip-audit --strict`; `poetry run pytest -W error::DeprecationWarning` with APP_ENV=ci and DATABASE_URL pointing to disposable Docker PG17.11 as in the existing Python job. From repo root: `bash services/ai-sync/tests/container_smoke.sh isolutions-aisync:cx1` after building that image.

| Acceptance | Result | Evidence |
|---|---|---|
| Legacy information_schema, constraints and grants equal baseline; upgrade/downgrade/upgrade | PASS | CI amd64 [Python run 50283430713](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50283430713), 115 passed in 8.22s, zero skips |
| Runtime claim SQL writes denied, positive unsafe-grant controls rolled back | PASS | Same CI run; UPDATE, DELETE and TRUNCATE genuinely issued |
| Unmigrated API and worker refuse; migrated control accepted | PASS | Same CI; local capped PG17.11/image smoke also answered healthz and stopped cleanly |
| Repeat / 20 concurrent migrators / injected SQL failure rollback | PASS | Same CI; separate processes and disposable databases |
| Connection termination rollback / runtime-role migration refusal | PENDING | Added after tested head, next CI run required |
| All existing service tests, lint, types, audit | PASS on tested head | 115 passed; mypy 25 files; Ruff and pip-audit clean. New tests need next-head CI |
| Local Gitleaks / actionlint / Trivy | PASS, development evidence only | Gitleaks 5 commits, no leaks; actionlint exit 0; Trivy image scan exit 0 (fixable HIGH/CRITICAL, Debian 13.8) |
| Overall PR CI | FAIL | Docker standalone smoke needs schema/role setup; exact patch below. Compose still running when checked |

- **Failing control:** `env -u DATABASE_URL poetry run pytest tests/test_idempotency_db.py -q` now gives five errors, zero skips. Before CX1 startup checks, seven revision tests failed; genuine real-DB startup refusal is now paired with a migrated success. Grants tests demonstrate the same forbidden SQL succeeds only under deliberately unsafe, rollback-contained grants.
- **Local commands:** `docker build --memory 512m -t isolutions-aisync:cx1 services/ai-sync`; smoke script above; `docker run --rm --memory 512m -v /var/run/docker.sock:/var/run/docker.sock -v /tmp/cx1-trivy-cache:/root/.cache aquasec/trivy:latest image --ignore-unfixed --severity HIGH,CRITICAL --exit-code 1 isolutions-aisync:cx1`; `docker run --rm --memory 128m -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:latest -color`. Gitleaks mounted this worktree at /repo and its common .git directory read-only at its original absolute path, then ran `git /repo --log-opts=origin/main..HEAD --redact`. No host DB ports published. The smoke cleanup removed its containers and network.
- **Failures corrected:** local Dockerfile text replacement accidentally modified a comment (corrected before successful build); test PG tmpfs root ownership prevented initdb (now UID/GID999, mode0700). Mac free-memory readings 33–36%; other lane's containers untouched.
- **NOT COVERED:** real disk-full, clock/timezone changes (migration stores no wall-clock logic), killed migrator process, exhaustive hostile/huge DSN handling, incompatible legacy schema adoption. Current baseline uses IF NOT EXISTS and needs stronger pre-existing-shape validation before review. No production-readiness claim.
- **Next:** observe new-head CI; fix any test failures; finalize legacy shape validation and killed-process control; update CI request evidence. Then proceed CX2 independently while external workflow fix awaits Claude. CX2–CX4 approved, unstarted. R2/spend/real data: none needed.

### Cross-lane request for Claude

The startup gate stays fail-closed. The standalone Docker smoke must use a migrated
PostgreSQL for ai-sync. Proposed exact diff follows. No .github file was edited.
The Python job already provides PostgreSQL 17.11 and DATABASE_URL. Its requested
addition makes the missing-database control visible before the full test suite.
The ai-sync-owned smoke script uses only synthetic data, no host database port,
bounded waits, capped containers, and an EXIT cleanup trap.


```diff
--- a/.github/workflows/docker.yml
+++ b/.github/workflows/docker.yml
@@ -57,6 +57,7 @@
           ctx=$(dirname "${{ matrix.dockerfile }}")
           docker buildx build --file "${{ matrix.dockerfile }}" --tag "ci-validate:${{ github.sha }}" --load "$ctx"
       - name: Container startup smoke check
+        if: matrix.dockerfile != 'services/ai-sync/Dockerfile'
         run: |
           set -euo pipefail
           cid_name="ci-smoke-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-$(echo "${{ matrix.dockerfile }}" | tr '/.' '-')"
@@ -139,6 +140,9 @@
           rc="$(docker inspect -f '{{.State.ExitCode}}' "$cid_name")"
           echo "${{ matrix.dockerfile }} smoke check: /healthz=200, docker stop exit=$rc"
           test "$rc" -eq 0
+      - name: ai-sync migrated database startup smoke
+        if: matrix.dockerfile == 'services/ai-sync/Dockerfile'
+        run: bash services/ai-sync/tests/container_smoke.sh "ci-validate:${{ github.sha }}"
       - name: Trivy image vulnerability scan
         uses: aquasecurity/trivy-action@57a97c7e7821a5776cebc9bb87c984fa69cba8f1 # 0.35.0
         with:

```

```diff
--- a/.github/workflows/python.yml
+++ b/.github/workflows/python.yml
@@ -91,6 +91,14 @@
         run: poetry run ruff check .
       - name: Type check (mypy)
         run: poetry run mypy .
+      - name: ai-sync missing database must fail
+        if: matrix.service == 'services/ai-sync'
+        run: |
+          set +e
+          env -u DATABASE_URL poetry run pytest tests/test_idempotency_db.py -q
+          rc=$?
+          set -e
+          test "$rc" -eq 1
       - name: Tests with coverage
         run: poetry run pytest --cov --cov-report=term-missing
       - name: Dependency vulnerability audit (pip-audit is a dev dependency of each service)

```


**Continuation evidence.** Missing DATABASE_URL now produces five errors, zero
skips (`env -u DATABASE_URL poetry run pytest tests/test_idempotency_db.py -q`).
Added real migration round-trip, legacy equivalence, startup refusal, twenty-process
migration concurrency, SQL rollback fault, and version-table write denial checks.
These have not yet been observed passing against PostgreSQL. Updated direct Celery
module gate and migration graph-derived head. Claims grants are now checked through
real denied SQL plus rollback-contained unsafe-grant controls.


**CI setup follow-up after Claude commit 125b1c1.** Codex fetched and merged it
without rewriting history. It starts a blank smoke database. The migration owns
tables, while Compose bootstrap owns the schema and roles. Add this before the
migration invocation in the new smoke branch:

```diff
--- a/.github/workflows/docker.yml
+++ b/.github/workflows/docker.yml
@@
-            # Migrate the throwaway database with the image's own migration entry point (CI only).
+            docker exec "$pg_name" psql -X -v ON_ERROR_STOP=1 -U postgres -d smoke -c \
+              "CREATE ROLE aisync_app; CREATE SCHEMA aisync; GRANT USAGE ON SCHEMA aisync TO aisync_app;"
+            # Migrate the throwaway database with the image's own migration entry point (CI only).
```

The earlier full smoke replacement diff remains an alternative. Apply either the
replacement script or the setup addition, not both. PostgreSQL test fixture now
creates the runtime role before the migration. Migration graph packaged-image
guard was added, and the direct Celery import also verifies the schema revision.


**Latest CX1 extension.** Added strict legacy column/default/PK validation so IF NOT EXISTS
cannot stamp an incompatible table. Its negative fixture is paired with successful clean
migration after removing the fault. Added a killed-migrator test that waits for uncommitted
DDL, kills the client, verifies absence of partial tables and retries. Connection termination
and runtime-owner tests are also in the suite. Latest exact-head CI is pending. One local
image build and the capped smoke passed; local image Trivy passed before these test/legacy-
validation edits. Rebuild/re-scan required for the final packaged revision.

**CI correction at 4548697.** The expanded suite had 117 passes and two failures.
Runtime-role URL options used a space rendered as plus, which libpq interpreted
literally; use PostgreSQL's compact `-crole=aisync_app` option. Killing the
migrator client while PostgreSQL runs pg_sleep does not immediately terminate
server-side work. The retry correctly failed after the existing five-second lock
timeout. The test now observes that refusal, waits boundedly for the abandoned
session to close, and then retries. No timeout or migration gate was widened.
Claude's ef705ac CI owner-role setup was merged. The cross-lane request above is
now addressed in the shared workflow. Latest work remains pending CI verification.
