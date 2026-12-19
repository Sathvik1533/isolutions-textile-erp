# Codex report (lane B)

Owner: Codex only. Format and rules: [README.md](README.md). Newest section on top.

## CX2b First and 100th workload requests — WORKING

- Branch `feat/CX2b-workload-timing` from `b72ca6a`, [approved brief](../briefs/CX2B.md). Model GPT-6.2 Sol. Estimate 2–3 hours including 15–25 minutes of CI. [Draft PR #41](https://github.com/Sathvik1533/isolutions-textile-erp/pull/41), first head `e80b7d5`. [CI run](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50372882317) reported Auth benchmark HTTP_UNAVAILABLE; other configured checks passed. [Diagnostic rerun](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50374273982/job/155408963353) confirmed the first login fails with 503 AUTH_UNAVAILABLE. Compose provisions the auth owner and runtime roles but has no Auth migration step. Readiness checks SELECT 1 only. The benchmark now runs Auth’s packaged Alembic revision as the existing owner from a private disposable migration container with only the owner file mounted. See CI attempt [50375379218](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50375379218) on `f969942`. Runtime Compose acceptance passed on that head. The Python job on that head failed only on the type of a mock response header; corrected to Message in the follow-up.
- Files `infra/compose/verify.py`, `services/ai-sync/tests/test_cold_start_metrics.py` and this report. No production service or client contract changes. The existing amd64 Compose job calls the verifier; full-stack development timings NOT RUN under the CI-first policy.
- Rerun `python3.13 -m unittest discover -s services/ai-sync/tests -p test_cold_start_metrics.py`, `ruff check --config services/ai-sync/pyproject.toml --select B023 infra/compose/verify.py`, and the Compose CI workflow. Local 11 tests passed. Three tests failed against the missing implementation as the initial control. Ruff B023 and mypy passed. Full service-style lint for the legacy Compose file is outside this check.

| Acceptance | Evidence |
|---|---|
| Auth, Core and ai-sync first/100th over 10 process restarts | PASS, CI amd64 on f969942. Uses T04 synthetic seed, same auth image in a private disposable container, real login and /me, and Celery mock enqueue-to-committed effect observed with 10 ms polling. |
| Bounded failures and no latency thresholds | Explicit subprocess/health/effect deadlines, timing output validation and sanitized failures. CI fault controls for unhealthy service, failed seed and mid-sample kill remain NOT RUN. |
| Production refusal before Docker/HTTP | Local test verifies no subprocess; script entry also validates APP_ENV. |
| No secret, password or token in output | Credentials read only inside private Auth runner, token kept there across Core restart. Host command error test verifies discarded stdout and stderr. CI output inspected for the benchmark rows; exhaustive log fingerprint assertion is NOT RUN. |
| B023 corrected | Local Ruff B023 passes; nine unittest checks pass. |
| D11 wording | Readiness probes still measured separately. Once verified, request timings describe CI workloads only, with shared warm PostgreSQL/Valkey and no user-facing network or deployment target. |

- Rate limiting remains active for synthetic CI traffic. The dedicated Auth process uses a one-second configured window at the usual request count, five calls per batch, then waits outside the timed span. The normal Compose Auth remains on its regular configuration. Auth issues the Core measurement token before the Core restart so the login identity lookup cannot warm Core. The series fails without printing data if the token expires. Mocked missing-seed (401), rate limit (429) and token expiration controls pass. Their live variants and a mid-sample kill remain NOT RUN. The CI mock-header type mismatch is corrected in this report commit.
- Next: verify the test/report-only follow-up head, then hand it to Claude. CX6 has a separate worktree and no dependency on these timing results.

CI amd64 evidence on `f96994247c8c75929d798415c534cc0673c6c822`. [Live Compose run](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50375379218/job/155412807681). Each row has ten process restart trials. Times in milliseconds, p95 nearest rank.

| Service and request | Min | p50 | p95 | Max |
|---|---:|---:|---:|---:|
| Auth login first | 16.963 | 17.474 | 64.086 | 64.086 |
| Auth login 100th | 4.794 | 5.125 | 5.671 | 5.671 |
| Core /me first | 59.838 | 60.994 | 544.595 | 544.595 |
| Core /me 100th | 3.801 | 4.231 | 4.885 | 4.885 |
| ai-sync mock effect first | 520.514 | 527.976 | 583.668 | 583.668 |
| ai-sync mock effect 100th | 10.671 | 10.748 | 10.765 | 10.765 |

One-off Auth uses the stack's current local limiter configuration with a one-second benchmark window. Timing excludes pacing. No claim about session-Valkey limiter performance, production latency, true ERP verification, or mobile network cost. Dev full-stack timing remained NOT RUN.
## CX5 Tenancy routing and connection budget — BLOCKED

- Branch `feat/CX5-tenancy-spike` from `b72ca6a`. Approved [CX5 brief](../briefs/CX5.md). [Draft PR #40](https://github.com/Sathvik1533/isolutions-textile-erp/pull/40), tested implementation head `e12cd6a180df835c561597f27bb47ebbabd02872`; report-only follow-up adds the CI handoff. Model GPT-6.2 Sol. Estimate 4–6 hours including 10–20 minutes of CI. Results below are development evidence only.
- Files `infra/tenancy-spike/{Dockerfile.pooler,README.md,pooler.py,probe.py,routing.py,run.py,test_routing.py}` and `services/ai-sync/tests/test_tenancy_spike_tools.py`. Run the commands in the [spike README](../../infra/tenancy-spike/README.md). No service integration, client contract change, pooler adoption, provider purchase, or ERP mapping.
- Reconciliation. ADR-61 and briefs are on main through PRs 24 and 27. CX1, CX3, CX4 and the readiness-only CX2 follow-up are merged. T05 backend and T06 RLS are merged, and those slices do not settle the CX5 connection budget. CX2b and CX6 are distinct follow-ups.

| Acceptance | Result and evidence |
|---|---|
| 15 tenants, per-tenant roles, file secrets, owned cleanup | Real PostgreSQL 17.11 runs at 15 and 30 tenants. One anonymous database volume removed per successful run. Injected loss after PostgreSQL startup returned an expected nonzero exit; removal of the owned volume and zero leftover labelled containers verified. |
| Naive vs bounded connections | At 50 max, naive 3-per-tenant opens 34 tenant connections before 53300 at both tenant counts, with one observer taking the last regular slot. At 429 max, all 45 naive tenant connections opened. The bounded case held 32 tenants' sockets plus one observer, then drained to one observer after idle eviction in all three runs. |
| Exhaustion, light tenant and reservations | B1ms-style limit, 15/30 tenants: rejection 0.051/0.114 ms, Retry-After 1 s. Light SELECT with a heavy tenant holding all three of its leases took 56.36/12.53 ms, single observations. Both reserved roles connected at saturation; migration DDL rolled back and control plane could read its registry. No light-tenant latency SLO established. |
| Routing and actual grants | Unit tests reject missing, noncanonical and unknown verified tenant; request-supplied host/database/tenant fields ignored. 42501 for cross-database connect (confirmed in server diagnostics on the first run), read with CONNECT-only permission, and control-plane CREATE with CONNECT-only permission. Temporary grants revoked after controls. Final runs suppress routine server diagnostics. |
| Reused sessions | Real same-backend reuse with dirty search path/session setting and advisory lock observed before reset. Rollback plus DISCARD ALL returned clean state; unit tests also verify disposal when reset fails. Disabling eviction made its control fail with two remaining idle sockets. |
| PgBouncer matrix | With one backend per database/role pair, 45/90 logical clients used 15/30 tenant backend sessions under sequential query load. Protocol named prepare worked with tracking enabled. SQL PREPARE and session advisory locks were visible to a second client on the reused backend. SET LOCAL expired at transaction end and statement timeout cancelled a slow query. Held transaction occupied its backend, second client hit a bounded wait. Direct, unpooled DDL rolled back. |
| Resident memory and storage | Cgroup anonymous/shared MiB for 0 B1 fixture: 5.15/6.26 idle, 6.85/6.75 light; 15: 6.75/37.54 idle after provisioning, 44.38/37.54 with 32 held leases; 30: 7.22/37.56 idle after provisioning, 44.87/37.56 with 32 held leases. Post-workload pooler anonymous 1.60/1.65 MiB at 15/30. One tenant DB was 7,804,595 bytes including the fixture. Pure catalog-only delta and pooler zero-tenant/peak RSS NOT VERIFIED. |
| Recommendation | Start evaluation with bounded direct pools. The 15-tenant capped fixture fit the lower-tier arithmetic without a pooler. Formula was min(32, max_connections − 15 provider slots − 3 app slots), per-tenant cap 3 and 0.5 s idle expiry for this test. Size a shared or statically partitioned budget across real workers before adoption. Keep direct migrations and avoid session-scoped SQL if considering transaction pooling. Confirm with real concurrency, production-shaped load and Azure acceptance before selecting a pooler or tier. [Azure defaults](https://learn.microsoft.com/azure/postgresql/flexible-server/concepts-limits) |

- Local unit tests 4 passed, service wrapper 4 passed, Ruff, mypy and repository hygiene pass. Second concurrent fixture invocation was refused by the checkout lock; repeat fixture runs succeeded. A failed initial connection exposed psycopg handshake diagnostics without SQLSTATE, so the probe classifies controlled errors and the initial run independently verified PostgreSQL's codes. Initial PgBouncer image inherited fixable base-image findings. The final image uses Debian’s signed PgBouncer 1.24.1-1+deb13u3 package, with the package-generated unused TLS key removed. Unmodified severity gate and secret scan exit 0. Both 15 and 30 repeated on deb13u3, and 15 passed again after image key removal. History scan at e12cd6a passed. [Docker CI amd64](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50372767974) built the image. The startup smoke step failed because the workflow has no case for the pooler, and its downstream Trivy step was skipped. Local image scan passed.
- Not verified: live Azure, pooled throughput under concurrent queries, fleet-wide budget enforcement, actual schema and production load, physical disk full or injected ENOSPC, host SIGKILL/daemon failure, clock jump injection (lease deadlines use monotonic time), and pooler zero-tenant/peak memory. The 30-tenant stretch run fits the same 32-slot cap with no claim of spare latency headroom. No real credentials, data, or spend.
- Next permitted action: Claude owns the workflow and can apply the proposed smoke case below, then verify all checks on the reviewed commit. CX2b follows using the T04 synthetic verifier and private network. Its benchmark must exercise the rate limiter within documented bounds and keep credential material out of output. CX6 follows the [approved brief](../briefs/CX6.md).

### Cross-lane request for Claude

The accepted CX5 brief requires a locally built pooler image. The existing CI discovers every `Dockerfile*` but rejects this image at its HTTP-specific startup check. Add a dedicated smoke path that retains the existing image build, subsequent Trivy scan, and the unknown-image rejection. Proposed insertion into the `Container startup smoke check` run block in `.github/workflows/docker.yml`, immediately after `set -euo pipefail`:

```diff
+          if [ "${{ matrix.dockerfile }}" = "infra/tenancy-spike/Dockerfile.pooler" ]; then
+            docker build --tag "cx5-tool:${{ github.sha }}" services/ai-sync
+            APP_ENV=ci python3 infra/tenancy-spike/run.py \
+              --image "cx5-tool:${{ github.sha }}" \
+              --pooler-image "ci-validate:${{ github.sha }}"
+            exit 0
+          fi
```

Lane B left the gate and workflow intact. Runtime evidence for this fixture remains development only until this CI path runs. Review the build log and grant controls before adopting any recommendation.

## CX2 / D11 measurement-status correction — READY FOR REVIEW
- **Branch / PR:** feat/CX2-workload-status, [PR26](https://github.com/Sathvik1533/isolutions-textile-erp/pull/26) (DRAFT), base main856ff9e; implementation headb58eac1a0a20cb08c5dbecc601fc48c48f7ae6f7. Model GPT-6, Codex. Estimated10–15m including5–10m CI; about12m including roughly7m CI so far. D09 assessment estimate5–10m, actual about2m, no CI or image change.
- **Files:** infra/compose/verify.py; this report. Correct the outdated claim that Auth has no workload endpoint, add the missing sample-list type, sort its import. No timing, security, retry, timeout or threshold behaviour changed.
- **Re-run:** `python3.13 -m unittest discover -s services/ai-sync/tests -p test_cold_start_metrics.py`; `poetry -P services/ai-sync run mypy --check-untyped-defs infra/compose/verify.py`; `python3.13 scripts/check_repo.py`.
| Acceptance / evidence | Result |
|---|---|
| Readiness timings remain labelled probes; workload timings remain NOT RUN | PASS development evidence only, six regression controls pass; environment denial occurs before Docker and no latency threshold introduced |
| Type-check the edited measurement code | PASS development evidence only, root-script mypy --check-untyped-defs mode1file clean after adding dict[str,list[float]]; service strict checks unchanged |
| Compare stricter service-style Ruff against main | Baseline55findings, current54. Import ordering fixed; no new finding. Remaining40S101,5S603,1S310,2S607,2S608,2E501,2B023. Full ad-hoc lint remains FAIL, not reported clean |
| Local Gitleaks/actionlint/Trivy | PASS development evidence only, history over origin/main..b58eac1 no leaks; actionlint0; unchanged fixture-image Trivy fixable HIGH/CRITICAL+secret scan0 |
| Exact-head CI amd64 | PASS onb58eac1, [Docker/Compose50328614524](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50328614524); all9 configured checks pass. Service Python workflow NOT RUN for infra-only change; local six tests pass. Final report/main-sync head must still be checked |
- **Lint classification:** existing assertions in CI checks; fixed Docker argv and trusted local CLI path; fixed127.0.0.1 HTTP URL; SQL interpolates fixed service names; loop callback consumed synchronously before variables advance; two long lines. These are CI-harness maintenance findings; no runtime/public auth boundary changed. CI must run normal Python with assertions enabled. No blanket suppressions added. Claude should decide a separate harness-lint policy; this patch does not close that debt.
- **Failure / coverage limits:** existing six tests cover invalid/nonfinite inputs, bounded unhealthy failure, recovery, large-latency acceptance and environment refusal. This patch changes explanatory text and typing only; no new runtime safety mechanism, benchmark, crash/disk/concurrency/clock claim. Existing CX2 gaps below remain. No real data, spend, deployment or production-ready claim.
- **Questions for Claude:** D11 still needs approved representative workload scenarios, rate-limit-safe auth fixtures and an ai-sync workload endpoint. Auth login now exists; bypassing its limits for a timing loop is not proposed. Development full-stack timings NOT RUN under CI-first Mac policy.

### Owned queue triage and exact next action
- D07 implementation merged externally in [PR15](https://github.com/Sathvik1533/isolutions-textile-erp/pull/15), headfdb6ec1f58d307c6a31f2cc627908e85bacb4f02; technical register still says Open, Claude reconciles. D04–D06 are Done; do not redo them.
- D09 condition not met. `docker buildx imagetools inspect python:3.13.16-slim --format '{{json .Manifest.Digest}}'` returns the existing pinned `sha256:cf50a4f6ac4f026458b08d5222023d700ac806410dff5e9ca8728fa44f2b850f`. No newer base candidate observed; keep security upgrades. Bare-base rescan/build NOT RUN because no changed candidate, no Dockerfile edit or PR.
- D11 remains partial as above. D03/D08/D10/D13 are outside lane ownership; D12 is T24/Azure, outside approved local scope. No further eligible owned debt is ready.
- `git ls-tree -r --name-only origin/main docs/briefs` on freshly fetched main01325ed608e43bc9b31a8fbf809abd675c20dbea contains no T19/T20/T13 brief. **WAITING FOR BRIEF: T19**. Approved main01325ed was synchronized into this feature branch; only the owned CODEX report required conflict resolution. Restricted files match main exactly. No PR merge by Codex. Next permitted action is verify the final synchronized/report head CI, then stop. T19/T20/T13 implementation NOT STARTED.

## CX4 PostgreSQL baseline — READY FOR REVIEW
- **Branch / PR:** feat/CX4-postgres-baseline, [PR25](https://github.com/Sathvik1533/isolutions-textile-erp/pull/25) (DRAFT), base main9293bc0; verified implementation head7ed2cf24acb3f9e5cafcbad714ddd400db2b1a08. Final report head04a22f1de6696d116ab7b2c5b6bdfea6f563b393 passed all14checks, including [Compose50326613833](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50326613833). CX3 was blocked at this checkpoint; it subsequently merged externally on8ec1a83 with14 required checks green, recorded below.
- **Model / estimate vs actual:** GPT-6, Codex. Estimated3–5h including30–60m CI; about85m elapsed including measured restart waiting and about5m CI, versus3–5h estimate. One capped PostgreSQL fixture plus a bounded seeding tool, no full Compose on Mac.
- **Files:** scripts/perf/{baseline.py,test_baseline.py,README.md,RESULTS.md,results-development.json}; services/ai-sync/tests/test_perf_tools.py; this report.
- **Re-run:** `python3.13 -W error::DeprecationWarning -m unittest discover -s scripts/perf`; `APP_ENV=local python3.13 scripts/perf/baseline.py --image isolutions-aisync:cx1 --output /tmp/cx4-new-baseline.json`; `APP_ENV=local python3.13 scripts/perf/baseline.py --image isolutions-aisync:cx1 --controls-only --output /tmp/cx4-new-controls.json`; `poetry -C services/ai-sync run pytest tests/test_perf_tools.py`; `poetry -C services/ai-sync run ruff check ../../scripts/perf tests/test_perf_tools.py`; `poetry -P services/ai-sync run mypy --check-untyped-defs scripts/perf/baseline.py`.

| Brief acceptance | Result | Evidence |
|---|---|---|
| Six report shapes; paging keyset versus OFFSET | PASS development evidence only | Seven statements, both paging variants return identical rows; canonical seed42 gives1M rows, ten tenants and534.25 fixture |
| EXPLAIN ANALYZE BUFFERS,30 cold/warm runs, baseline/index bundle | PASS development evidence only | 28rows/840samples in [full table and plans](https://github.com/Sathvik1533/isolutions-textile-erp/blob/04a22f1de6696d116ab7b2c5b6bdfea6f563b393/scripts/perf/RESULTS.md); local arm64 PostgreSQL17.11 confirmed,1CPU/384MiB. PG-buffer cold via separate restart each sample; OS cache uncontrolled |
| p50/p95, plans, rows scanned, buffers | PASS development evidence only | Keyset cold p95:661.626ms to0.628ms; OFFSET1822.512ms to23.960ms. All samples included, warm OFFSET3730.614ms retained; full representative plans in committed JSON |
| Tenant-scoped queries; unscoped query rejected | PASS development evidence only | Six tests/29subtests; exact SQL allowlist + ASCII opaque tenant; missing/comment-forged/multi-statement/foreign-table input refused. Disabling guard produces22 failures |
| Proposed indexes only on throwaway TEMP copy | PASS development evidence only | Four proposals below; source TEMP table unchanged, before/after query digests equal. Actual read-only role denies UPDATE42501; unsafe grant permits same control then rolls back |
| Dependency loss, repeated/concurrent run, cleanup | PASS development evidence only | Killed owned PG fails query; restart restores same fixture result.20 output contenders, incomplete-output ENOSPC injection/recovery. Owned container and anonymous volume removal confirmed; no prune |
| Lint/types/repo checks/Gitleaks/actionlint/Trivy | PASS development evidence only | ruff exit0; mypy1file clean; repo5checks pass; current perf directory Gitleaks no leaks; actionlint0; existing fixture image fixable HIGH/CRITICAL+secret scan0. History scan over origin/main..7ed2cf2 passes, no leaks |
| Exact-head CI amd64 | PASS on7ed2cf2 | All14checks green; [Python50323215008](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50323215008)131passed28.74s; [Docker/Compose50323214717](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50323214717). Timings remain development only |

- **Index proposals:** `(tenant_id,recorded_at,piece_id) INCLUDE(quantity)`; `(tenant_id,quality text_pattern_ops,piece_id) INCLUDE(quantity)`; `(tenant_id,lot_code,piece_id) INCLUDE(quantity,design,colour)`; `(tenant_id,quantity DESC,piece_id)`. Measured together only on `cx4_copy.temp_piece`; full SQL in RESULTS.md. No real-schema application or target approved.
- **Failing controls:** initial missing implementation fails import; in-memory mutations disabling tenant/run/environment guards, p95 logic, scan counting, output exclusivity and incomplete-output cleanup all make their regression tests fail (22/1/1/1/1 failures,1timeout error,1failure respectively). Restored implementation six tests pass. Runtime denied/unsafe-grant and down/recovered database controls described above.
- **NOT VERIFIED / gaps:** true disk-cold cache, physical disk full (write error injected), machine/daemon/power loss and host SIGKILL, other tenant skews or concurrent performance, clock/timezone jumps (fixed UTC literals, monotonic deadlines), index write/build/storage costs and individual attribution, final production adapters/schema/API path (T12 under decision55). Original per-sample arrays not persisted; all30 observations fed summaries. Timings collected during implementation before separate runtime-control addition; SQL/formulas unchanged. No CI performance or production-ready claim. No user-supplied date input exists; fixed valid dates only.
- **Review / next:** CodeRabbit NOT RUN, bot explicitly skips draft PRs; Claude review pending. Final report head verified green; owned debt triage above. Questions for Claude none blocking CX4; R2/spend/real data none needed. Source artifacts and all Docker resources synthetic/local only.

## CX3 Local backup and restore drill — READY FOR REVIEW
- **Branch / PR:** feat/CX3-local-backup-restore, [PR23](https://github.com/Sathvik1533/isolutions-textile-erp/pull/23) (MERGED externally); base main b72a155. Implementation head215dd8e337f382cbd41d1c1b112655b30647564c; CI-observed report head e8c43a03d5ef7ae6ecfecce9cf1723dacc6f521d; latest report head is this commit. External merged head8ec1a83549084ea6400282cc7d398cf016c25cdb, merge01325ed608e43bc9b31a8fbf809abd675c20dbea at15:37:44UTC. No merge or history rewrite by Codex.
- **Model / estimate vs actual:** GPT-6.1 Sol, Codex. Estimated3–4½h including30–60m CI; approximately90m active/runtime work so far, CI pending (approximate).
- **Files:** infra/backup/{backup.py,drill.py,test_backup.py,README.md}; services/ai-sync/tests/test_backup_tools.py; this report.
- **Re-run:** `python3.13 -W error::DeprecationWarning -m unittest discover -s infra/backup`; `APP_ENV=local python3.13 infra/backup/drill.py --image isolutions-aisync:cx1`; `poetry -C services/ai-sync run pytest tests/test_backup_tools.py`; `poetry -C services/ai-sync run ruff check ../../infra/backup tests/test_backup_tools.py`; `poetry -P services/ai-sync run mypy --check-untyped-defs infra/backup/backup.py infra/backup/drill.py`.

| Brief acceptance | Result | Evidence |
|---|---|---|
| 1M rows, ten tenants, 534.25 fixture, per-tenant counts/checksums | PASS development evidence only | Final drill archive22,109,235bytes; backup32.572s, verified restore42.557s; repeated restores42.791s/40.734s |
| Roles/grants, schema, sequences, ACLs/search paths survive | PASS development evidence only | Fingerprints equal; actual app-role UPDATE/DELETE/TRUNCATE denied with42501; unsafe-grant rollback controls permit them; omitting metadata restoration visibly fails |
| Corrupt/truncated archive refused; original control restores | PASS development evidence only | Two damaged variants refused before container creation, original restores |
| Nonempty DB refused unless explicit flag | PASS development evidence only | Real throwaway table blocks restore; same fixture with flag succeeds |
| File secrets; cleanup success/failure | PASS development evidence only | Generated private files, no credentials in argv; owned container removed after injected failure. Anonymous-volume leak found by control, fixed; new real check confirms removal of one owned volume |
| Hostile/huge input, wrong environment, concurrent/repeated run | PASS development evidence only | Seven boundary tests; twenty contenders refused, lock release allows retry; repeated archive preserved; missing implementation and broken cleanup controls fail visibly |
| Dependency down / disk full / partial state | PASS development evidence only | Kill owned PostgreSQL before dump; no accepted archive/partial files. Injected ENOSPC cleans partial files and lock, retry succeeds |
| Lint, types, repo checks, actionlint, Trivy | PASS development evidence only | ruff exit0; mypy2files exit0; repo5checks pass; actionlint exit0; existing fixture image isolutions-aisync:cx1 fixable HIGH/CRITICAL + secret scan exit0 |
| Gitleaks history / CI amd64 | PASS on externally merged8ec1a83 | All14 required checks success; [Docker/Compose50327184486](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50327184486), [security50327184654](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50327184654). CodeRabbit SKIPPED, not passed. Claude applied Sathvik-approved exact historical fixture fingerprint; backup code unchanged |

- **NOT COVERED / production gaps:** physical disk exhaustion (ENOSPC injected), host SIGKILL/power or Docker daemon loss (watchdog600s, cleanup cannot be guaranteed while daemon down), full process kill, hostile signed/foreign archives, concurrent live writes and changing global roles, real clock/timezone shifts (canonical UTC and monotonic timing only). Sequence state can advance outside MVCC and cause refusal. No offsite/PITR/encryption/authenticity, no production-ready claim. Anonymous volumes from earlier runs cannot safely be attributed and were not pruned. Final ERP adapter/mapping remains T12; current existing TEMP seed plus actual ai-sync migrations/application claim function used. Auth schema empty, populated T04 session recovery NOT COVERED. Full drill CI amd64 NOT RUN; existing Python CI collects the seven boundary controls through the owned service wrapper.
- **Questions for Claude:** Historical fixture exception resolved by Claude with Sathvik approval; original request retained below. At the CX3 base, decision55 was supplied in the launch message; it is now recorded on main. Final ERP path remains unverified. External session merged PR19; no merge by Codex. CX2 workload timings remain NOT RUN until workload endpoints exist; development timings NOT RUN under CI-first Mac policy.
- **Current state:** merged externally; scanner blocker resolved as above. CX4 results are recorded above. R2/spend/real data none needed; private local temporary disk only.

### Resolved cross-lane request — historical synthetic fixture
Gitleaks history scan `docker run --rm --memory 256m -v "$PWD:/repo:ro" -v /Users/k.sathvik/Downloads/iSolutions-V1-Claude-Developer-Pack/.git:/Users/k.sathvik/Downloads/iSolutions-V1-Claude-Developer-Pack/.git:ro zricethezav/gitleaks:latest git /repo --log-opts=origin/main..HEAD --redact` exits1 for one known synthetic idempotency-key literal. Current fixture shortened; historical commit preserved. Resolved by Claude at8ec1a83 after Sathvik approval. Original proposal: Claude should verify `git show 3bde88b:infra/backup/drill.py` line147, then consider this exact fingerprint in the shared ignore file, which lane B must not edit:
```diff
+3bde88b1c120662407454fb9fb09ec4c37451be1:infra/backup/drill.py:generic-api-key:147
```
A whole-directory scan also flagged generated Python bytecode and an existing main core boundary-test string. Those are not new secrets; generated bytecode is untracked/ignored. Never suppress a rule or directory globally. No .github or .gitleaksignore edits by Codex.


## CX2 Cold-start measurements — BLOCKED
- **Branch / PR:** feat/CX2-cold-start-baseline, [PR #19](https://github.com/Sathvik1533/isolutions-textile-erp/pull/19) (MERGED externally); final report head 39f684f86e819424113940ce93982cbae3cfa763 passed all14 checks; measured/guard head 2d7228fa22efcdd538681feff79c0cb5c772d9f5; base e09a40d. Latest head is this report checkpoint commit.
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
- **Current continuation:** historical CX2 evidence retained; PR19 merged externally. CX3/PR23 and CX4/PR25 results are recorded above. Workload timings still NOT RUN. R2/spend/real data none.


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
