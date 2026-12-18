# Codex report (lane B)

Owner: Codex only. Format and rules: [README.md](README.md). Newest section on top.

## CX3 Local backup and restore drill — WORKING
- **Branch / PR:** feat/CX3-local-backup-restore; draft PR pending. Started at e09a40d; updating to main after external PR19 merge b72a155. Latest code is this WIP checkpoint.
- **Model:** GPT-6.1 Sol, Codex. **Estimate:** 3–4½ hours incl. 30–60 minutes CI; work in progress, about 30 minutes so far; CI not started.
- **Files:** infra/backup/{backup.py,drill.py,test_backup.py}; docs/reports/CODEX.md.
- **Re-run:** `python3.13 -m unittest discover -s infra/backup`; `APP_ENV=local python3.13 infra/backup/drill.py --image isolutions-aisync:cx1` (build CX1 image from its recorded branch first).
| Acceptance | Result | Evidence |
|---|---|---|
| One million rows, ten tenants, 534.25 fixture; source/restore row checksums | PASS initial drill, development only | archive 22,109,236 bytes; backup32.389s, verified restores62.744s and46.714s (verification included) |
| Roles, grants, database ACL and per-role search paths restored | PASS initial drill | Deliberately omitting database metadata restoration failed verification; correction passed |
| Corrupt/truncated input, repeat-output refusal | PASS initial drill | Both corrupt variants refused before restore; original bytes restored and verification passed |
| Wrong environment, hostile container names, nonempty guard, twenty lock contenders | PASS unit | Four tests pass; initially failed before implementation |
| Restored UPDATE/DELETE/TRUNCATE SQL denials and unsafe-grant controls | PENDING | Code added after initial drill; final rerun needed |
| Mid-dump DB loss / disk-write failure / nonempty live target | NOT RUN yet | Next controls to add |
| Local security scans, CI exact head | NOT RUN | Before handover |

- **Known limits:** physical disk-full and host SIGKILL/daemon loss not yet covered. Container watchdog is600s with automatic removal; filesystem lock can remain after host kill. Live application writes may advance sequences outside MVCC, so strict sequence comparison may reject a valid live backup. This drill uses quiescent fixtures. No offsite, PITR, encryption/authenticity or production-readiness claim.
- **Fixture path (#55):** existing main core.synthetic_seed (current TEMP contract) plus approved ai-sync migration and runtime claim_and_record_effect. Real ERP mapping/import adapter remains unavailable until T12. No parallel business schema invented. Empty auth schema is included; real T04 session restoration is NOT COVERED until accepted.
- **Questions for Claude:** #55 is supplied in the launch message but absent on fetched main (decisions through52). Current seed is the explicit CX3/CX4 brief fixture; final production schema mapping remains T12.
- **Next:** finish real failure controls, final rerun/scans, then draft PR and green CI. Existing local private temporary disk only, no R2/account/bucket/spend needed.
- **Observed external update:** PR19 was merged by another session at13:13UTC. Codex performed no merge. PR15 remains draft.

## CX2 Cold-start measurements — BLOCKED
- **Branch / PR:** feat/CX2-cold-start-baseline, [PR #19](https://github.com/Sathvik1533/isolutions-textile-erp/pull/19) (DRAFT); final report head 39f684f86e819424113940ce93982cbae3cfa763 passed all14 checks; measured/guard head 2d7228fa22efcdd538681feff79c0cb5c772d9f5; base e09a40d. Latest head is this report checkpoint commit.
- **Model:** GPT-6.1 Sol, Codex. **Estimate / actual:** 2–3 hours incl. 45–60 minutes CI; about 20 minutes so far including about 12 minutes CI waiting (approximate, task remains partial).
- **Files:** infra/compose/verify.py; services/ai-sync/tests/test_cold_start_metrics.py; docs/reports/CODEX.md.
- **Re-run:** `python3 -m unittest discover -s services/ai-sync/tests -p test_cold_start_metrics.py`; full Compose CI runs `python3 infra/compose/verify.py`.

| Acceptance | Result | Evidence |
|---|---|---|
| Ten starts per service, min/p50/p95/max | PASS | CI amd64 [50288064488](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288064488), table below; all14 checks passed on 2d7228f |
| Never healthy fails clearly, finite bound | PASS unit | Six local controls pass. Initial four failed before helpers existed. Production-environment control visibly reached mocked Docker before the guard, then refused without Docker afterward |
| No performance thresholds | PASS unit | Very large finite latencies accepted; negative/non-finite/empty samples refused |
| First workload request vs 100th | NOT RUN | Current main Auth and ai-sync expose probes only; readiness request timings are explicitly labelled as probes |
| Separate development and CI numbers | PARTIAL | CI numbers below. Development timings NOT RUN to preserve the short single-service Mac policy (#45) |
| Gitleaks/actionlint/Trivy | PASS / PASS / N/A | Local history scan and actionlint exit0; this item changes no runtime image |

- **Questions for Claude:** nominate safe workload endpoints for Auth and ai-sync once available. This implementation measures process restart to observed health/readiness via Nginx and 1st/100th readiness requests after readiness. It explicitly does not claim business workload timings. No new endpoints or credentials introduced.
- **Gaps:** first workload endpoint and development timings remain unverified; caches remain warm; Nginx DNS and polling add observation delay. Host clock jumps, concurrent measurements on one Docker daemon, and process crash mid-sampling still need controls. APP_ENV outside local/ci is refused before Docker. The Docker command and HTTP calls have timeouts. No mutation retried. No target set.
- **Next:** verify this report-only checkpoint CI, then fetch main and start CX3 on feat/CX3-local-backup-restore. CX3 and CX4 are unstarted. Continue independently of the workload-endpoint question. R2/spend/real data: none.


CI amd64 evidence, milliseconds, n=10 per row. p95 uses nearest rank, so equals max
for this sample size. Shared database, Valkey and OS caches were retained.
These are process restart and observed probe measurements through Nginx.

| Service | Metric | Min | p50 | p95 | Max |
|---|---|---:|---:|---:|---:|
| Core | first healthz | 1696.084 | 1714.917 | 1763.879 | 1763.879 |
| Core | first readyz | 1859.597 | 1903.658 | 1956.600 | 1956.600 |
| Core | first measured readyz | 1.682 | 1.883 | 2.183 | 2.183 |
| Core | 100th measured readyz | 1.020 | 1.174 | 1.301 | 1.301 |
| Auth | first healthz | 2884.239 | 2925.209 | 2972.214 | 2972.214 |
| Auth | first readyz | 2900.172 | 2945.309 | 3001.403 | 3001.403 |
| Auth | first measured readyz | 2.065 | 2.294 | 2.493 | 2.493 |
| Auth | 100th measured readyz | 1.669 | 1.741 | 1.790 | 1.790 |
| AI/sync | first healthz | 2033.235 | 2089.610 | 2136.313 | 2136.313 |
| AI/sync | first readyz | 2063.902 | 2102.617 | 2149.087 | 2149.087 |
| AI/sync | first measured readyz | 6.135 | 6.600 | 40.690 | 40.690 |
| AI/sync | 100th measured readyz | 5.714 | 5.823 | 34.832 | 34.832 |
Prior d3941e0 run recorded 833.883 ms for Core's first measured readiness request;
the latest run's maximum was 2.183 ms. Both runs are retained in GitHub logs.
No outlier was removed and no tuning was applied.

## CX1 Alembic for ai-sync — READY FOR REVIEW
- **Branch / PR:** feat/CX1-aisync-alembic, [PR #15](https://github.com/Sathvik1533/isolutions-textile-erp/pull/15) (DRAFT). Full green final head **3a09d106a975296051bcc93038fa76939c260270** (all 14 checks passed, warnings fatal). Latest report/harness follow-up is the commit containing this section; verify its checks before merge.
- **Model:** GPT-6.1 Sol, Codex. **Estimate vs actual:** originally 3–4½ hours including 30–60 minutes CI; roughly one hour cumulative, approximately 15 minutes CI (approximate wall time).
- **Files:** services/ai-sync/{Dockerfile,pyproject.toml,poetry.lock,aisync/db.py,aisync/worker.py,aisync/__main__.py,aisync/migrations/**,tests/test_schema_version.py,tests/test_migrations_db.py,tests/test_idempotency_db.py,tests/test_boundaries_and_startup.py,tests/container_smoke.sh}; this report. Claude authored workflow commits 125b1c1 and ef705ac, merged without rewriting history. Codex authored no .github edits.
- **Re-run from services/ai-sync:** `poetry run ruff check .`; `poetry run ruff format --check .`; `poetry run mypy .`; `poetry run pip-audit --strict`; `poetry run pytest -W error::DeprecationWarning` with APP_ENV=ci and a disposable Docker PostgreSQL17.11 DATABASE_URL. From root: `docker build --memory 512m -t isolutions-aisync:cx1 services/ai-sync`, then `bash services/ai-sync/tests/container_smoke.sh isolutions-aisync:cx1`.

| Acceptance | Result | Evidence |
|---|---|---|
| Legacy information_schema, constraints and grants equal baseline; upgrade/downgrade/upgrade | PASS | CI amd64 [Python 50288847257](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288847257), **119 passed in 29.47s, zero skips** |
| Claim UPDATE/DELETE/TRUNCATE denied; version table read-only; owner-only migrations | PASS | Same run, actual SQL and unsafe-grant rollback controls |
| Unmigrated API/worker refused; migrated control accepted | PASS | Same run, plus capped local image/PG17.11 smoke (development evidence only) |
| Repeated / 20 concurrent migrations; incompatible legacy table rejected | PASS | Same run, independent processes and fresh disposable DBs |
| SQL error, connection termination and killed migrator leave no partial tables; retry succeeds | PASS | Same run. Dead-client server work may outlive client; immediate retry safely hits unchanged five-second lock timeout |
| All service tests / lint / mypy / pip-audit | PASS | Same run; obsolete SQLAlchemy prohibition updated because migrations explicitly require it |
| Image build/import guard/startup/Trivy; full Compose | PASS | CI amd64 [Docker 50288847286](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288847286); full stack and broker recovery passed |
| Local Gitleaks / actionlint / final image Trivy | PASS | Development evidence only. History scan redacted, no leaks; actionlint exit0; final packaged image scan exit0 for fixable HIGH/CRITICAL |

- **Failing controls:** `env -u DATABASE_URL poetry run pytest tests/test_idempotency_db.py -q` produces five errors, zero skips. Unsafe grants permit the same SQL that secure grants reject. Unmigrated start refuses, migrated start succeeds. SQL fault, killed process and connection termination show rollback and a successful retry after fault removal. Incompatible legacy fixture is refused, then clean migration succeeds.
- **Local scan commands:** `docker run --rm --memory 512m -v /var/run/docker.sock:/var/run/docker.sock -v /tmp/cx1-trivy-cache:/root/.cache aquasec/trivy:latest image --ignore-unfixed --severity HIGH,CRITICAL --exit-code 1 isolutions-aisync:cx1`; `docker run --rm --memory 128m -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:latest -color`. Gitleaks mounts this worktree at /repo and its common .git directory read-only at the original absolute path, then runs `git /repo --log-opts=origin/main..HEAD --redact`.
- **NOT COVERED / production gaps:** physical disk full; machine/DB-server power loss (client kill and server connection termination covered); clock jumps (migration has no time-based decisions); exhaustive hostile or huge DSN inputs (missing config and malformed revision controls covered). Legacy validation checks columns/defaults/constraints, not every possible index, trigger or ownership discrepancy. Migration use of IF NOT EXISTS is guarded by that shape validation. A manual hostile DBA can still alter schema or grants after a version is stamped. No production-readiness claim.
- **Local resources:** one image built at a time; smoke PG384MiB/API256MiB, no DB port published, cleanup verified. Mac free memory 33–37%; other lane containers untouched. Smoke refusal now has a ten-second observation bound even if the gate regresses. Original checkout's dirty work preserved.
- **Questions for Claude:** none blocking; workflow setup is resolved by Claude commits. Review the actual head and this report before merge. R2/spend/real data: none needed.
- **Next:** CX1 is ready for Claude review on PR15, still draft. Strict-warning and full-stack gates passed on 3a09d10. CX2 proceeded independently on PR19. No merge performed.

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


### Usage checkpoint — 18 Dec 2026

CX1 worktree /Users/k.sathvik/cx1-aisync-alembic is clean at 3a09d10; draft PR15
all14 checks pass. CX2 worktree /Users/k.sathvik/cx2-cold-start-baseline contains
this report-only checkpoint atop green 2d7228f. Six local controls also passed
with `python3 -W error::DeprecationWarning -m unittest discover -s services/ai-sync/tests -p test_cold_start_metrics.py`.
No other uncommitted work belongs to these worktrees.

Exact next step: `gh pr checks 19`, verify report-only diff against 2d7228f, then
`git fetch origin` and create CX3 from latest origin/main in a new worktree
(`feat/CX3-local-backup-restore`). Read CX3 brief, write safety tests first under
infra/backup, then implement the local dump/restore/verification drill. Synthetic
fixtures and Docker PG17.11 only. No DB host ports or shared lane-file edits.
Do not wait for Claude on CX2's workload question. CX4 follows CX3. Keep both
PR15 and PR19 draft. Original old T01 checkout's dirty files remain preserved.
