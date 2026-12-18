# Codex report (lane B)

Owner: Codex only. Format and rules: [README.md](README.md). Newest section on top.

## CX1 Alembic for ai-sync — WORKING
- **Branch / PR:** feat/CX1-aisync-alembic, [PR #15](https://github.com/Sathvik1533/isolutions-textile-erp/pull/15) (DRAFT), implementation head c008b87; base caed924. This report-only follow-up supplies the current checkpoint head.
- **Model and tool:** GPT-6.1 Sol, Codex CLI tools.
- **Estimate vs actual:** estimated 3–4½ hours (CI 30–60 minutes); approximately 15 minutes so far, CI wait zero. CX2–CX4 estimates remain 2–3, 3–4½, 3–5 hours.
- **Files changed:** services/ai-sync/{Dockerfile,pyproject.toml,poetry.lock,aisync/db.py,aisync/__main__.py,aisync/migrations/env.py,aisync/migrations/versions/0001_baseline.py,tests/test_schema_version.py,tests/test_boundaries_and_startup.py}; docs/reports/CODEX.md.
- **Working directory:** /Users/k.sathvik/cx1-aisync-alembic. The original checkout and its dirty HANDOFF, DECISIONS and UX-DESIGN files were preserved.
- **Re-run these** from services/ai-sync:
  `poetry run ruff check .`
  `poetry run mypy .`
  `APP_ENV=ci VALKEY_BROKER_URL=redis://:change-me-test@127.0.0.1:1/0 DATABASE_URL=postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test poetry run pytest -q -W error::DeprecationWarning`
  `poetry run pip-audit --strict`

| Acceptance | Result | Evidence |
|---|---|---|
| Schema equivalence / upgrade-downgrade-upgrade | NOT RUN | Requires real Docker PostgreSQL; no containers started |
| Claim grants / real SQL denial | NOT RUN | Existing real-DB fixture still assumes repeated schema initialization repairs grants; revise before CI |
| Refuse non-head schema | PARTIAL | Development evidence only: seven tests visibly failed on original missing check, then passed after implementation; current test mocks revision lookup |
| Existing tests / lint / types / audit | PARTIAL | Development evidence only: 105 passed, five DB tests skipped; Ruff clean; mypy 24 files clean; pip-audit reports no known vulnerabilities |
| Gitleaks / actionlint / image Trivy / exact-head CI | NOT RUN | No image built locally; PR #15 CI result not yet observed |

- **Real-world coverage:** unknown/empty/newline/regional-digit revisions refused in unit tests. Crash during migration, DB outage mid-transaction, concurrent migrations, disk full, schema drift, privileges and populated legacy-schema adoption remain NOT COVERED. Advisory lock and transaction were implemented but unverified.
- **Questions for Claude (blocking):** .github/workflows/docker.yml standalone image smoke starts ai-sync without a migrated PostgreSQL. Fail-closed startup makes that smoke fail. Lane B cannot edit .github. Please authorize/review a workflow change to supply a migrated database or move ai-sync startup evidence into Compose; retain a separate negative startup check. No check was weakened.
- **Pending implementation:** direct celery CLI path (aisync.worker) also needs the schema gate; update grant-repair fixture for versioned migrations; real migration equivalence/rollback tests, ownership checks, schema-version SELECT grant restricted to runtime; extend build guard to inspect migration graph. Do not treat baseline as review-ready.
- **Production gaps:** API entry-point gate catches DB exceptions safely. Migration transaction and advisory lock are unmeasured. The fixed revision constant must stay synchronized with the graph. Existing tables use IF NOT EXISTS baseline SQL and still require explicit equivalence testing.
- **R2 / spend / real data:** none needed. Disposable local dumps in CX3 exclude offsite storage.
- **Next:** run the new real-PostgreSQL tests in the existing Python job, fix observed defects, then finish local scan evidence. Workflow edits remain a cross-lane request. CX2–CX4 remain unstarted. Launch approval was given as “Yeah, continue.”

## CX2 to CX4 — NOT STARTED
Approved and queued after CX1. Brief: docs/briefs/CODEX-LANE.md.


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
