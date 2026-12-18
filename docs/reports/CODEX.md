# Codex report (lane B)

Owner: Codex only. Format and rules: [README.md](README.md). Newest section on top.

## CX2 Cold-start measurements — BLOCKED
- **Branch / PR:** feat/CX2-cold-start-baseline, [PR #19](https://github.com/Sathvik1533/isolutions-textile-erp/pull/19) (DRAFT); green measured head d3941e0b09f36329c336c0a9bf2a13afaca054d7, environment-guard implementation 96936f1; base e09a40d. Latest head is this report checkpoint commit.
- **Model:** GPT-6.1 Sol, Codex. **Estimate / actual:** 2–3 hours incl. 45–60 minutes CI; about 30 minutes so far including about 8 minutes CI waiting (approximate).
- **Files:** infra/compose/verify.py; services/ai-sync/tests/test_cold_start_metrics.py; docs/reports/CODEX.md.
- **Re-run:** `python3 -m unittest discover -s services/ai-sync/tests -p test_cold_start_metrics.py`; full Compose CI runs `python3 infra/compose/verify.py`.

| Acceptance | Result | Evidence |
|---|---|---|
| Ten starts per service, min/p50/p95/max | PASS | CI amd64 [50287028137](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50287028137), table below; all14 checks passed on d3941e0 |
| Never healthy fails clearly, finite bound | PASS unit | Six local controls pass. Initial four failed before helpers existed. Production-environment control visibly reached mocked Docker before the guard, then refused without Docker afterward |
| No performance thresholds | PASS unit | Very large finite latencies accepted; negative/non-finite/empty samples refused |
| First workload request vs 100th | NOT RUN | Current main Auth and ai-sync expose probes only; readiness request timings are explicitly labelled as probes |
| Separate development and CI numbers | PARTIAL | CI numbers below. Development timings NOT RUN to preserve the short single-service Mac policy (#45) |
| Gitleaks/actionlint/Trivy | PASS / PASS / N/A | Local history scan and actionlint exit0; this item changes no runtime image |

- **Questions for Claude:** nominate safe workload endpoints for Auth and ai-sync once available. This implementation measures process restart to observed health/readiness via Nginx and 1st/100th readiness requests after readiness. It explicitly does not claim business workload timings. No new endpoints or credentials introduced.
- **Gaps:** first workload endpoint and development timings remain unverified; caches remain warm; Nginx DNS and polling add observation delay. Host clock jumps, concurrent measurements on one Docker daemon, and process crash mid-sampling still need controls. APP_ENV outside local/ci is refused before Docker. The Docker command and HTTP calls have timeouts. No mutation retried. No target set.
- **Next:** push the environment-guard and evidence follow-ups, verify their exact-head CI, then continue independent CX3. Workload-endpoint clarification remains open; no wait for Claude is required. R2/spend/real data: none.


CI amd64 evidence, milliseconds, n=10 per row. p95 uses nearest rank, so equals max
for this sample size. Shared database, Valkey and OS caches were retained.
These are process restart and observed probe measurements through Nginx.

| Service | Metric | Min | p50 | p95 | Max |
|---|---|---:|---:|---:|---:|
| Core | First healthz | 1861.596 | 1908.591 | 2375.575 | 2375.575 |
| Core | First readyz | 2062.070 | 2175.296 | 2773.990 | 2773.990 |
| Core | First measured readyz | 2.150 | 2.324 | 833.883 | 833.883 |
| Core | 100th measured readyz | 1.277 | 1.426 | 1.820 | 1.820 |
| Auth | First healthz | 3262.863 | 3318.274 | 3390.424 | 3390.424 |
| Auth | First readyz | 3283.821 | 3339.466 | 3423.485 | 3423.485 |
| Auth | First measured readyz | 2.777 | 2.951 | 3.379 | 3.379 |
| Auth | 100th measured readyz | 2.061 | 2.196 | 37.967 | 37.967 |
| AI/sync | First healthz | 2297.893 | 2378.561 | 2582.523 | 2582.523 |
| AI/sync | First readyz | 2340.685 | 2399.083 | 2600.058 | 2600.058 |
| AI/sync | First measured readyz | 7.711 | 8.444 | 54.270 | 54.270 |
| AI/sync | 100th measured readyz | 6.764 | 7.582 | 34.241 | 34.241 |

## CX1 Alembic for ai-sync — READY FOR REVIEW
- **Branch / PR:** feat/CX1-aisync-alembic, [PR #15](https://github.com/Sathvik1533/isolutions-textile-erp/pull/15) (DRAFT). Full green final head **a15f962dc77ae6aa790e8045920c20c9c54ad3be** (all 14 checks passed). Latest report/harness follow-up is the commit containing this section; verify its checks before merge.
- **Model:** GPT-6.1 Sol, Codex. **Estimate vs actual:** originally 3–4½ hours including 30–60 minutes CI; roughly one hour cumulative, approximately 15 minutes CI (approximate wall time).
- **Files:** services/ai-sync/{Dockerfile,pyproject.toml,poetry.lock,aisync/db.py,aisync/worker.py,aisync/__main__.py,aisync/migrations/**,tests/test_schema_version.py,tests/test_migrations_db.py,tests/test_idempotency_db.py,tests/test_boundaries_and_startup.py,tests/container_smoke.sh}; this report. Claude authored workflow commits 125b1c1 and ef705ac, merged without rewriting history. Codex authored no .github edits.
- **Re-run from services/ai-sync:** `poetry run ruff check .`; `poetry run ruff format --check .`; `poetry run mypy .`; `poetry run pip-audit --strict`; `poetry run pytest -W error::DeprecationWarning` with APP_ENV=ci and a disposable Docker PostgreSQL17.11 DATABASE_URL. From root: `docker build --memory 512m -t isolutions-aisync:cx1 services/ai-sync`, then `bash services/ai-sync/tests/container_smoke.sh isolutions-aisync:cx1`.

| Acceptance | Result | Evidence |
|---|---|---|
| Legacy information_schema, constraints and grants equal baseline; upgrade/downgrade/upgrade | PASS | CI amd64 [Python 50285617953](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50285617953), **119 passed in 28.41s, zero skips** |
| Claim UPDATE/DELETE/TRUNCATE denied; version table read-only; owner-only migrations | PASS | Same run, actual SQL and unsafe-grant rollback controls |
| Unmigrated API/worker refused; migrated control accepted | PASS | Same run, plus capped local image/PG17.11 smoke (development evidence only) |
| Repeated / 20 concurrent migrations; incompatible legacy table rejected | PASS | Same run, independent processes and fresh disposable DBs |
| SQL error, connection termination and killed migrator leave no partial tables; retry succeeds | PASS | Same run. Dead-client server work may outlive client; immediate retry safely hits unchanged five-second lock timeout |
| All service tests / lint / mypy / pip-audit | PASS | Same run; obsolete SQLAlchemy prohibition updated because migrations explicitly require it |
| Image build/import guard/startup/Trivy; full Compose | PASS | CI amd64 [Docker 50285617419](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50285617419); full stack and broker recovery passed |
| Local Gitleaks / actionlint / final image Trivy | PASS | Development evidence only. History scan redacted, no leaks; actionlint exit0; final packaged image scan exit0 for fixable HIGH/CRITICAL |

- **Failing controls:** `env -u DATABASE_URL poetry run pytest tests/test_idempotency_db.py -q` produces five errors, zero skips. Unsafe grants permit the same SQL that secure grants reject. Unmigrated start refuses, migrated start succeeds. SQL fault, killed process and connection termination show rollback and a successful retry after fault removal. Incompatible legacy fixture is refused, then clean migration succeeds.
- **Local scan commands:** `docker run --rm --memory 512m -v /var/run/docker.sock:/var/run/docker.sock -v /tmp/cx1-trivy-cache:/root/.cache aquasec/trivy:latest image --ignore-unfixed --severity HIGH,CRITICAL --exit-code 1 isolutions-aisync:cx1`; `docker run --rm --memory 128m -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:latest -color`. Gitleaks mounts this worktree at /repo and its common .git directory read-only at the original absolute path, then runs `git /repo --log-opts=origin/main..HEAD --redact`.
- **NOT COVERED / production gaps:** physical disk full; machine/DB-server power loss (client kill and server connection termination covered); clock jumps (migration has no time-based decisions); exhaustive hostile or huge DSN inputs (missing config and malformed revision controls covered). Legacy validation checks columns/defaults/constraints, not every possible index, trigger or ownership discrepancy. Migration use of IF NOT EXISTS is guarded by that shape validation. A manual hostile DBA can still alter schema or grants after a version is stamped. No production-readiness claim.
- **Local resources:** one image built at a time; smoke PG384MiB/API256MiB, no DB port published, cleanup verified. Mac free memory 33–37%; other lane containers untouched. Smoke refusal now has a ten-second observation bound even if the gate regresses. Original checkout's dirty work preserved.
- **Questions for Claude:** none blocking; workflow setup is resolved by Claude commits. Review the actual head and this report before merge. R2/spend/real data: none needed.
- **Next:** finish checking the report/harness head CI, then CX2. CX2–CX4 approved and queued.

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


**Resolved.** Claude's commits 125b1c1 and ef705ac implement a migrated owner/runtime-role smoke setup.
All checks passed on 6db65d4. Historical diffs above document the requested cross-lane changes;
do not reapply them automatically.
