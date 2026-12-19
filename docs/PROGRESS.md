# Implementation progress — checkpoint
Date: 17 Dec 2026 IST. Status: revision 1.1 mobile production documentation pack prepared; no application code, tests, cloud purchases or deployments performed.
Current milestone M0, next task T00. Read HANDOFF.md first. All M1–M8 tasks Planned and evidence NOT RUN.
## Latest changes
- Consolidated discussion, attached free AI workflow guide, prior architecture packages, desktop contract and Notion requirements.
- Primary managed Azure PG and VM, local fixture development, temporary source/mobile schema; genuine three AI experiences, Smart Entry staging; dynamic collected-piece grouping; tenant credit architecture.
## Next session
Inspect repo and available tools. Confirm version compatibility, scope and open blockers with Sathvik/Mama. Scaffold plan only first; start local M1 after approval.
## Update template
Date | Task | Status | Files changed | Commands/tests actually run | Evidence | Blocker/decision | Next task | Model + ponytail level | Tokens/cost (measured or NOT MEASURED) | Review findings (count by severity) | Rework (re-opened/fixed after review).


Latest revision: documented confirmed domain ownership/redirect strategy, specific mobile tooling, NFR N01–N20, CI/CD, test strategy, privacy/compliance, app store release, observability/recovery and final checklist. T27–T36 added. No DNS changes, purchases, code, app builds or production evidence. Next T00 with NFR/compatibility review.


## 2026-12-17 — M0 engineering foundation (T00 + M0 repo/CI per ADR-17)
| Field | Value |
|---|---|
| Task | T00, T00a repo foundation, T00b CI foundation, T00c shared assistant protocol, T00d personal skills |
| Status | Implemented locally; GitHub publish pending Sathvik's confirmation |
| Files changed | See HANDOFF.md checkpoint |
| Commands actually run | `python3 -m unittest discover -s scripts -v` → 12 tests OK; `python3 scripts/check_repo.py .` → see checkpoint; YAML parse of all `.github` files → OK |
| NOT RUN | actionlint locally (binary download blocked by local permission policy; runs in CI); all GitHub Actions runs (repo not yet pushed); branch protection (repo not yet created) |
| Blockers | GitHub MCP bad credentials (using gh CLI); repo visibility confirmation; O01–O16 unchanged |
| Next | M1 task proposal after M0 review (see HANDOFF) |

## 2026-12-17 — T00g session discipline + memory tools
| Field | Value |
|---|---|
| Status | Implemented on branch `chore/T00g-session-workflow` (PR pending review) |
| Actually run | `claude plugin list` → claude-mem 17.13.0 enabled (project); `graphify --version` → 0.9.110; `~/.claude-mem/telemetry.json` enabled=false written before install; skill frontmatter checks OK; `scripts/check_repo.py` PASS; unit tests 12/12 OK |
| NOT RUN | First Claude-Mem capture/injection (starts next session); graphify graph build (deferred to first code in M1 — no code yet); ECC-hooks-off confirmation via `/hooks` in a new session |
| CI on PR #1 | repo hygiene ✔, actionlint ✔, Gitleaks ✔, dependency review ✔ (after enabling the dependency graph — first run failed `Forbidden`) |

## 2026-12-17 — T00h ponytail/efficiency policy
AGENTS.md efficiency rules, AGENT-TOOLKIT ponytail policy (levels mapped to real plugin semantics), TECH-DEBT.md, PROGRESS template gains model/tokens/review/rework columns. Checks: see PR. Tokens for this session: NOT MEASURED (no cost tool run yet).

## 2026-12-17 — T00.2 version pins (O11) and Django 6.1 spike
Research only; no installs or builds. Sources: PyPI, npm registry, endoflife.date, Expo docs. Key findings: Django 5.2 LTS (simplejwt limit), Expo SDK 58 pins RN 0.88.2 (not npm latest), local Node 25 unsupported by Expo, no Xcode/Android SDK, Docker daemon stopped, Redis 8 licence change. NOT VERIFIED: Azure PG versions, EAS fees, Docker Desktop licence, real devices. Model: Sonnet 5.5, ponytail off. Tokens: NOT MEASURED.
| T00.2 revision 2 | Poetry replaces uv; Django 6.1.4 spike **12/12 PASS** on 6.1.4 and 5.2.20 (also with DeprecationWarning=error) on Python 3.13.16 + PostgreSQL 17.11 (private cluster) via `tests/spikes/django-compat/run_spike.sh`. Declared vs verified support recorded in VERSION-PINS.md. NOT RUN: Python 3.14, Channels, Celery/Valkey (T01), any mobile install. `python.yml` migrated to Poetry (not yet exercised: no service exists; actionlint runs in CI). |
| T00.3 `/mobile-preview` | Skill + docs created; no preview run yet (nothing to preview before T03). cmux not installed; Xcode and Android SDK absent. |
| T00.2 approval review | Sathvik approved D1–D7 (D6 pending Mama, non-blocking; D7 provisional); D8 presented, awaiting confirmation. PR #1–#3 reviewed: one real defect in the spike's refresh path (deleted user → HTTP 500) fixed with an explicit active-user check; 2 tests added; suite 14/14 on 6.1.4 and 5.2.20. Not merged; T01 not started. |
| T00.2 revision 3 (auth correction) | D8 approved. ADR-37: FastAPI auth service is the sole JWT issuer; Django verifies with public key and keeps business/RBAC/tenant/user directory. New docs/AUTH-ARCHITECTURE.md (contract, tokens, flows, idle optimisation, outage behaviour, error contract, acceptance). Simple JWT to be removed (R1 gone). T09 verified; T17/F08 discrepancy documented. Docs only: no code or spike changed in this revision; auth-contract spike pending design approval. T00.2 open; PRs not merged; T01 not started. |
| T00.2 revision 4 | D9/D10/D11 approved, D12 pending Mama, D13/D14 proposed. Auth-contract spike built (FastAPI issuer + Django verifier, real PostgreSQL 17.11 + Valkey 9.2.2): **72/72 on Django 6.1.4 and 5.2.20, normal and DeprecationWarning-as-error, run locally**; 5 mutations each caught (one after adding a missing `typ` test). Old simplejwt spike removed. CI workflow `auth-contract.yml` added. ADR-38 database architecture, ADR-39 scaling, ADR-40 F08 → T16. DB performance acceptance rows added. T00.2 still open pending review and merges; T01 not started. |

### T00.2 review — 17 Dec 2026, Codex, N08 / N13

- Clean start at `1563744`. PRs #1 → #2 → #3 open without submitted reviews. [Actions](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50071227415) confirmed 72/72 for both versions in both modes. Existing hygiene, secret and dependency checks passed. Service lint/types and migration jobs skipped. CodeRabbit NOT RUN (no reported check or local CLI).
- Local copy of `tests/spikes/auth-contract/run_spike.sh` with alternate loopback ports and [two temporary synthetic checks](AUTH-ARCHITECTURE.md#11-open-decisions-and-risks) passed 74/74 on Django 6.1.4 and 5.2.20, normal and deprecation errors, 47 warnings each. Both extra checks **confirmed exposure**. They are outside the committed suite. First run stopped after a binary linkage failure. Retry used the existing Valkey 9.2.2 source build with PostgreSQL 17.11.
- `python3 scripts/check_repo.py`, `python3 -m unittest discover -s scripts` (12 tests) and `git diff --check` passed. No production, performance or device tests for this documentation review. No paid resources or migrations. Token cost unavailable. Rollback is documentation only. T00.2 remains open for policy and PR review.

### T00.2 security correction — 17 Dec 2026, AUTH / N08, N01, N03, N13

- Sathvik approved R10, R8, D13 and D14. [Contract and measurements](AUTH-ARCHITECTURE.md#12-evidence). Login direction approved, implementation deferred. No change to production, schema, dependencies or cloud spending. Token cost unavailable.
- Baseline `baa8681` on Django 6.1.4 with the new regressions failed all six selected cases. Corrected code passed all six. `tests/spikes/auth-contract/run_spike.sh` with source-built Valkey 9.2.2 and private PostgreSQL 17.11 passed 87/87 on Django 6.1.4 and 5.2.20 in both modes. Starlette test-client warnings remain. The runner now propagates failures from the second mode.
- Both `poetry check --lock` runs, `python3 scripts/check_repo.py`, 12 script unit tests, `git diff --check` and Ruff E9/F/I/S checks on authsvc and the Django verifier/runtime passed. Local mypy with skipped imports and migrations excluded passed 21 service files. Full spike Ruff still reports 12 existing findings (23 at baseline, no new diagnostics). Full typing includes a pre-existing migration annotation error. No production/device/load gate run.
- Additional median report cost was 5.10 ms on 6.1 and 5.84 ms on 5.2 locally. Measure under concurrent load in T32. PR #3 is the source for hosted CI and optional CodeRabbit results. Human approval required before merging. If checks regress, hold the PR and fix forward. Reverting to the prior spike restores both exposures.

### T00.2 merge evidence

17 Dec 2026 — T00.2 verified and closed after Sathvik's acceptance and sequential merge commits into protected main. #2 and #3 were retargeted and updated by merge, preserving history. Each post-merge CI and security run passed before continuing.

| PR | Main commit | CI | Security |
|---|---|---|---|
| #1 | 7f22ee2484ec2ddf9c3c241076a65aad5b8a3215 | [Pass](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50085943966) | [Pass](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50085943144) |
| #2 | ea414161e9358d0635519babfd27da7e46c12bc8 | [Pass](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50086259017) | [Pass](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50086259106) |
| #3 | 669bc1c6eadccfd24d00a9e64fb1375e9f07ac69 | [Pass](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50086741648) | [Pass](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50086741669) |

[Final auth suite](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50086742309) passed 87/87 four times (Django 6.1.4 and 5.2.20, normal and deprecation errors, 61 warnings each). Service jobs skipped. Dependency review ran on PRs only. CodeRabbit review unavailable. [Debt register](TECH-DEBT.md) assigns 12 lint findings and one typing finding to T01/T04. M0 remains open for T27 approvals. Local backend work can proceed. No paid infrastructure, deployment or migrations. Token usage unavailable.

### T00 — shared CodeRabbit setup (N08, N13)
Added repository-wide V2 settings, a schema validation workflow and Claude/Codex review instructions. Hosted review activation NOT VERIFIED. Installation inspection returned 403 for the current token. No paid plan, secrets, merge or production change. Rollback by removing configuration and guidance.

Validation — official V2 JSON schema PASS; workflow YAML and least-privilege assertions PASS; repository hygiene PASS; 12 script tests PASS; git diff --check PASS. Hosted Actions/actionlint and actual CodeRabbit review NOT RUN for these uncommitted files.

### 18 Dec 2026 — Claude takeover checkpoint
Updated HANDOFF.md and CLAUDE.md to preserve completed T00.2 security work and merges, open PR #4, the pending ERP CodeRabbit files, public central policy commit 9453b07 and the verified Agent billing blocker. T01 remains unstarted. No account automation or paid usage enabled. Pending changes remain uncommitted.

### 18 Dec 2026 — PR #4 merge, PR #5 preparation and T01 prerequisites
**PR #4** merged by merge commit `f0a7fe7` after hygiene, actionlint, secret scan and dependency review passed; CI and Security on main then passed. Review found no blocking defect. Restored in PR #5: the dropped NOT RUN items (HANDOFF), the stale Simple JWT pin row in VERSION-PINS (replaced by PyJWT 2.15.1, cryptography 51.0.1, httpx 0.29.0; verified on PyPI 17 Dec).
**CodeRabbit:** the App is installed and commented on PR #4 but skips automatic review (fewer than 10 stars); that run predates the central policy and used defaults. No actual review exists. No paid feature, Autofix or automation enabled.
**Docker (verified, development only):** Desktop 4.50.0, engine 28.5.1, Compose v2.40.3; `hello-world` passed; VM `aarch64`, 4 CPUs, 3.83 GiB, 1 GiB swap. No `k8s_` containers or kube config; Resource Saver NOT VERIFIED from files. `postgres:17.11/17.12`, `valkey/valkey:9.2.2`, `python:3.13.16-slim` publish linux/arm64 and linux/amd64 (Azure B2als v2 is AMD x86-64 = amd64; VM size availability and price NOT VERIFIED).
**Host:** 8 GB Mac already used ~12.5 GB swap at baseline. Measurement runs must record `memory_pressure` and treat timings as noisy. Local Docker numbers do not prove Azure capacity.
**Gate:** Docker licence eligibility not yet stated by Sathvik. T01 not started. See the Approved T01 plan in HANDOFF.md.
**Update 18 Dec 2026 (after approvals):** Sathvik confirmed Docker Desktop Personal eligibility (owner statement) and approved merging PR #5 by merge commit. Resource Saver is "enable if available", not a blocker. Memory-pressure handling and the rule not to weaken acceptance criteria for local hardware limits are recorded in HANDOFF.md. A missing hosted CodeRabbit review does not block work when alternative review and required CI pass.

## T01 slice 2 — services/core skeleton (18 Dec 2026, branch `feat/T01-local-foundation`, uncommitted until approved)
**Built:** Poetry project (Django 6.1.4, DRF 3.18.3, psycopg 3.3.10 pool, gunicorn 27.0.1), fail-fast `read_config`, `/healthz` and `/readyz`, JSON logs with request ID, problem+json 404/500, deny-by-default DRF, production-oriented Dockerfile. No models, no login, no token verification (T04).
**Evidence (local, development only):** 35/35 pytest on a private PostgreSQL 17.11; ruff, ruff format, mypy strict clean; `pip-audit --strict` no known vulnerabilities; `manage.py check --deploy --fail-level WARNING` passes for production settings (W003 and W021 deliberately silenced with written reasons); image 285 MB builds in about 66 s; container ran as uid 10001 with `--read-only --cap-drop ALL --no-new-privileges --memory 256m`, idle memory 47 MiB (master and 2 workers); readyz 503 in 2.0–2.4 s with DB down and recovered about 5 s after it returned; placeholder secret in production exited 1; `docker stop` exit 0 in 1.1 s, no OOM kill.
**Found by running it, fixed:** gunicorn 27 control socket failed on a read-only home (now disabled); Django 4xx logs lost the request ID (formatter reads it from the attached request); config errors printed twice from workers (`preload_app`).
**NOT RUN / limitations:** container image vulnerability scan (no scanner installed); in-flight request drain during shutdown (no slow endpoint yet); load and p95 (T32); real Compose networking and separate least-privilege DB roles (slice 5); the 87-test auth regression suite (needs a source-built Valkey; run at CI/acceptance checkpoint, slice 9); CI for core (slice 9; `python.yml` still has the old `redis:7`); DATABASE_URL password is visible through `docker inspect` (acceptable for local placeholders, revisit file-based secrets in slice 5); psycopg pool warnings include the database host and port (no password); DRF problem+json handler arrives with identity in T04.
**Targeted checks (before commit):** gunicorn preload is fork-safe: 0 PostgreSQL client connections after boot and after `/healthz`, 4 after 60 `/readyz` calls with 20 concurrent (budget 2 workers × pool max 4 = 8 per core container; idle extras close after psycopg's 10-minute `max_idle`); regression test added; 36/36 pass. Image is native `linux/arm64` from a multi-arch base; the amd64 build is proven in CI (slice 9, new T01 image-security row). Connection budget across services is recorded at slice 5 when auth and ai-sync pools exist.
**Decisions recorded:** #42 configuration policy, #43 dynamic business context (future constraint), #44 database engineering workflow (no Supabase in V1 development).
**Decision recorded:** DECISIONS #41, auth rate-limit counters in the non-evictable session Valkey instance, with the five required properties.

## T01 slice 3 — services/auth skeleton (18 Dec 2026, committed and pushed; draft PR for CI)
**Built:** Poetry project (FastAPI 0.168.1, uvicorn 0.58.0, SQLAlchemy 2.1.10 `[asyncio]`, psycopg 3.3.10, cryptography 51.0.1, pydantic 2.14.4 — all as approved in VERSION-PINS), bounded fail-fast config, Ed25519 key loading, async engine with a fixed pool of 5, `/healthz`, `/readyz`, JSON logs with request ID, problem+json, docs hidden outside local/ci, hardened Dockerfile. No login/JWKS/limiter (T04).
**Evidence (development evidence only, local arm64):** 53/53 pytest also with DeprecationWarning as errors (real PostgreSQL 17.11 for DB tests); ruff, format and mypy strict clean (no type-ignore exceptions needed in `authsvc`); `pip-audit --strict` no known vulnerabilities; image 295 MB; hardened container (`--read-only --cap-drop ALL --no-new-privileges --memory 256m`, uid 10001, no Poetry/pip): 0 PostgreSQL connections until first use, exactly 5 under 20 concurrent readiness calls (all 200), 71 MiB after load, 0 ERROR lines; DB down → readyz 503 in under 0.06 s (connection refused is immediate), healthz 200, log has the error type only; DB back → ready within 1 s (`pool_pre_ping`); production hides `/docs` and `/openapi.json` (404); placeholder in production → exit 1; missing key → exit 1; key absent from `docker inspect`, image layer commands, image filesystem and logs; `docker stop` → exit 0 in 0.91 s, no OOM kill.
**Found and fixed during the slice:** SQLAlchemy 2.1 needs the `[asyncio]` extra for greenlet (found in the docs before it could fail at runtime); an unreachable absolute-vs-idle check and the test that passed for the wrong reason were removed.
**NOT RUN / limitations:** unresponsive-database timeout path in a container (only the refused-connection path was measured; the 3 s ceiling is unit-tested); in-flight request drain (no slow endpoint yet); image vulnerability scan, amd64 build and all container evidence move to CI (DECISIONS #45); the 87-test auth suite (CI); Alembic and `auth` schema (T04, with the first table); auth→core service credential (slice 6).
**Execution rule:** DECISIONS #45 (CI-first, minimal Mac load) and Docker Resource Saver enabled (owner confirmed), recorded in HANDOFF.

## T01 slice 4 — services/ai-sync skeleton and Celery foundation (18 Dec 2026, committed as `bc27d6d`, `3c66187`, `17623f9`; pushed with the handoff commit)
**Built:** Poetry project (FastAPI 0.168.1, uvicorn 0.58.0, Celery 5.7.0, kombu 5.7.0, redis-py 8.2.1, packaging 26.4; all as approved in VERSION-PINS, Celery 5.7.0 + redis-py 8.2.1 resolve together), bounded fail-fast config (live AI refused, spend cap 0 default), `/healthz` and `/readyz` (broker ping), JSON logs with request ID, problem+json, Celery factory (JSON only, no result backend, late ack, reject on worker loss, prefetch 1, time limits, visibility timeout invariant, capped jittered backoff), idempotency-key validation, one mock task, API and worker roles in one image. No LLM provider, LangChain, LangGraph, business table or sync workflow.
**Evidence (development evidence only, local arm64, no Valkey):** 65/65 pytest also with DeprecationWarning as errors, 99% coverage; ruff, format and mypy strict clean (scoped exceptions only for Celery's missing type hints); `pip-audit --strict` clean; image 244 MB; API container (`--read-only --cap-drop ALL --memory 256m`): healthz 200, readyz 503 in 0.02 s with no Valkey, 55 MiB, graceful stop 0.61 s exit 0; worker container: starts, masks the broker password, no SecurityWarning, waits for the broker with growing back-off instead of crash-looping, 75 MiB, stops in 2.77 s exit 0; no broker password and no task arguments in logs.
**Found by running the image and fixed:** `packaging` undeclared (worker crashed on start; hidden locally by dev tools); numeric gid without a group entry (Celery's false root warning) in all three Dockerfiles. Both Dockerfile changes also rebuilt for core and auth. New build-time import guard in all three Dockerfiles.
**Learning:** slice 3 and slice 4 check questions all answered correctly by Sathvik and recorded `checked`.
**CI (CI amd64 evidence):** draft PR #6 passed all 11 checks on `e6dc69a` (slices 1–3). On `0761c21` (slice 4 plus handoff) all 13 checks passed, now including the ai-sync lint/type/test job and its amd64 image build (CI amd64 evidence; build and unit level only, no container start, no image scan, no real Valkey). First-run failures (4 of 11) were our own code/config, fixed in `0561174` and `e6dc69a`.
**NOT RUN / limitations (all against a real Valkey, CI amd64, per DECISIONS #45):** task run on a real broker, retry-until-exhausted, ETA/countdown, late-ack redelivery, worker kill recovery, broker restart, duplicate-processing safety (slice 7); durable idempotency claim in PostgreSQL (slice 7); Valkey 9.2.2 and Celery 5.7.0 compatibility is still **conditional** (D2); the build-time import guard has not been shown to fail on a missing dependency (negative evidence is required) and CI does not yet start the containers (a start-up smoke check is required); image vulnerability scan and amd64 build (CI); readiness of the worker (Compose healthcheck, slice 5); no PostgreSQL check in `/readyz` until the service owns a table; `AISYNC_DB_APP_PASSWORD` is unused until slice 7.


## T01 slice 5 — Compose, 18 Dec 2026, implementation in progress

Restored the clean feature branch at `3b6178d`. CI amd64 evidence from `gh pr checks 6`
was 13 passed for that commit. Slice 5 has local changes only. The Compose file defines
eight long-running services, role bootstrap and a Django migration job. CI is set up
to check real readiness, effective limits, role isolation, Valkey policies and secret
handling. Development evidence only and exact commands are in the latest HANDOFF.
Full-stack acceptance is pending. Docker needs a gateway to publish localhost ports.
Sathvik's approval is required for the suggested loopback proxy and its second network.

**18 Dec, approved topology revision.** Decision 46 adds the loopback Nginx proxy.
The implementation and CI acceptance script are local. Development evidence only:
nine HTTP assertions passed with the proxy alone. Nginx configuration validation
passed. Sampled proxy usage was 2.621 MiB of 48 MiB on arm64. Project cleanup
removed the container and networks and retained named volumes. Full stack, real
upstream responses, backend egress, live grants, worker health and amd64 proxy
memory/startup remain unverified until the new commit runs on draft PR #6.

Slice 5 implementation committed as `66a4abf`. The CI test includes authorized
DML, attempted unauthorized SQL, and a recovery check after Auth recreation.
The two commits and feature-branch push were authorized together. Runtime
acceptance was pending at preparation of this checkpoint.

**Slice 5 verification (18 Dec 2026):** Verified commit `66a4abf` and checkpoint `7777a6b` against all Slice 5 acceptance criteria. All 14 CI checks on PR #6 passed on `7777a6b`, including `Compose foundation (CI amd64)` ([run 50161999328](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50161999328/job/154687218802)), confirming proxy health (5.34 s), memory (3.672 MiB / 48 MiB), backend egress block, role grants, Valkey policies, and Auth recreation recovery. No gaps found.

## T01 slice 6 — service credential between auth and core (18 Dec 2026)

| Criterion | Test or command | Expected result |
|---|---|---|
| Fail-fast config for `SERVICE_TOKEN_FROM_AUTH` (core and auth) | `services/core/tests/test_config.py`, `services/auth/tests/test_config.py` | Missing/empty token raises `ImproperlyConfigured` / `ConfigError`; `change-me*` refused in `staging`/`production` |
| Core rejects missing, wrong, or bearer-only credential on `/internal/v1/service-check` | `services/core/tests/test_internal.py` and CI `verify.py` | HTTP `401`, `application/problem+json`, `code: "SERVICE_UNAUTHORIZED"`, `X-Request-ID` echoed; token never logged |
| Core accepts valid `X-Service-Token` (`hmac.compare_digest`) | `services/core/tests/test_internal.py` | HTTP `200`, `{"status": "ok"}`, `Cache-Control: no-store`, `X-Request-ID` echoed |
| Auth `core_client` sends `X-Service-Token` + `X-Request-ID` with explicit timeout | `services/auth/tests/test_core_client.py` | Sends `GET /internal/v1/service-check` with headers and timeout; handles 200 and 401/5xx cleanly |
| Container-to-container auth → core call over `isolutions_default` network | CI `Compose foundation (CI amd64)` (`infra/compose/verify.py`) | Valid secret → `200` + matching `X-Request-ID`; missing/wrong token → `401 SERVICE_UNAUTHORIZED`; Nginx host port `18000` rejects `/internal/v1/service-check` with `404 NOT_FOUND`; secret absent from `docker inspect` |

**Slice 6 CI amd64 evidence (`5ac8cc1`):** 14/14 checks passed on PR #6, including `Compose foundation (CI amd64)` ([run 50166619823](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50166619823/job/154703411288)).

## T01 slice 7 — Valkey 9.2.2 + Celery 5.7.0 broker acceptance and durable idempotency (18 Dec 2026)

| Criterion | Test or command | Expected result |
|---|---|---|
| Fail-fast `DATABASE_URL` config & `/readyz` PostgreSQL + Valkey check in `ai-sync` | `services/ai-sync/tests/test_config.py`, `test_app.py` | Missing/empty/placeholder `DATABASE_URL` fails fast; `/readyz` returns `503` if either broker or DB is down |
| Durable tenant-aware idempotency claim committed atomically with business effect | `services/ai-sync/tests/test_idempotency.py` + CI PostgreSQL | First `(tenant_id, task_name, idempotency_key)` inserts 1 claim + 1 effect; duplicate is a no-op (count stays 1); different `tenant_id` succeeds; invalid key or rollback leaves 0 rows |
| Real Valkey 9.2.2 + Celery 5.7.0: task run, duplicate safety, countdown/ETA | CI `Compose foundation (CI amd64)` (`infra/compose/verify.py`) | Task runs via `broker` Valkey, records 1 effect; duplicate key stays 1; different tenant records 1; `countdown=2` waits before running |
| Real Valkey 9.2.2 + Celery 5.7.0: retry with backoff + retry exhaustion | CI `Compose foundation (CI amd64)` (`infra/compose/verify.py`) | `TransientError` retries and succeeds; exhausting `max_retries` fails loudly with 0 claims/effects committed |
| Real Valkey 9.2.2 + Celery 5.7.0: late-ack `kill -9` worker recovery + broker restart | CI `Compose foundation (CI amd64)` (`infra/compose/verify.py`) | `SIGKILL` mid-task triggers redelivery on restarted worker with 1 effect; `broker` Valkey restart preserves queued task (AOF + `noeviction`). Valkey stays CONDITIONAL (D2) until Claude reviews |

**Slice 7 status (18 Dec 2026, local branch `slice/T01-slice7`):**
- **Development evidence only (local arm64):** `services/ai-sync` `ruff check .` passed; `ruff format --check .` (20 files) passed; `mypy .` (19 source files) passed; `pytest` **83/83 passed**; `pip-audit --strict` passed (no known vulnerabilities); `docker compose -f infra/compose.yaml --profile <p> config -q` passed across all 6 profiles (`core`, `auth`, `ai`, `cache`, `session`, `full`); `scripts/check_repo.py` 5/5 and `scripts` 12/12 passed.
- **CI amd64:** `NOT RUN (local only)` for the fixes on `slice/T01-slice7` (under the local handover rule, no push was performed). Prior commit `a9b5cdb` on `feat/T01-local-foundation` had 12/14 CI checks pass and 2 fail (`infra/compose.yaml` YAML parse error and Gitleaks entropy flag on `services/ai-sync/tests/test_idempotency.py`), both fixed on `slice/T01-slice7`. Live Valkey 9.2.2 + Celery 5.7.0 Compose acceptance (`verify.py`) remains `NOT RUN` until `slice/T01-slice7` is pushed and run in CI amd64. Valkey remains **CONDITIONAL (D2)**.

## T01 fixes (Unit A — `slice/T01-fixes`, 18 Dec 2026)

| # | Criterion | Command or test | Expected result |
|---|---|---|---|
| A1 | `core_client` maps `httpx` errors (`TimeoutException`, `ConnectError`, `InvalidURL`), non-JSON/non-dict responses (HTML/invalid JSON/`[]`), and upstream `5xx` to `503 AUTH_UNAVAILABLE` `problem+json`, never `500` | `services/auth/tests/test_core_client.py` | Returns `(503, problem_body(..., 503, "AUTH_UNAVAILABLE"), rid)` with `retryable=True`; `200`/`401` pass-through preserved |
| A2 | Real-client (`client=None`) path executes end-to-end against local `127.0.0.1:0` server | `services/auth/tests/test_core_client.py::test_core_client_real_client_200_and_failure` | Live `httpx.AsyncClient` succeeds on `200` and maps non-JSON/refused port to `503 AUTH_UNAVAILABLE` |
| A3 | Negative safety: `core_client` errors/non-JSON responses never leak `SERVICE_TOKEN_FROM_AUTH`, `CORE_BASE_URL`, or raw upstream HTML in response or logs, and never return `500` | `services/auth/tests/test_core_client.py::test_core_client_negative_no_secret_url_or_html_leak` | Sanitized warning logs only `error` class + `request_id`; secret/URL/HTML absent from body and logs; status != `500` |
| A4 | Redundant `a9b5cdb` `.gitleaksignore` entry removed while preserving `services/core/tests/test_boundaries.py` allowlist entry | `git diff slice/T01-slice7 -- .gitleaksignore` & `services/ai-sync/tests/test_idempotency.py` inspection | Only `0d136d7f...` remains in `.gitleaksignore`; `test_idempotency.py` uses `"test-idempotency-key-0001"` (`gitleaks` CLI absent locally -> `CI NOT RUN`) |
| A5 | `ServiceCheckView` carries explicit `"shortcut:"` marker with T04 removal trigger and is tracked in `docs/TECH-DEBT.md` (positive + negative test) | `services/core/tests/test_internal.py::test_service_check_view_has_shortcut_marker` | Positive check passes on `ServiceCheckView` source; negative check fails when `"shortcut:"` marker is absent; row present in `docs/TECH-DEBT.md` |
| A6 | `services/auth` & `services/core` lint, format, strict `mypy`, `pytest`, `pip-audit`, and repo hygiene pass locally | `ruff format --check .`, `ruff check .`, `mypy .`, `pytest`, `pip-audit --strict`, `python3 scripts/check_repo.py .`, `git diff --check` | All local checks pass (`development evidence only`; `gitleaks` & hosted CI marked `CI NOT RUN (local only)`) |

## T01 slice 8 (Unit B — `slice/T01-slice8`, 18 Dec 2026)

| # | Criterion | Command or test | Expected result |
|---|---|---|---|
| B8.1 | `parse_mem_mib` parses `B`, `KiB`, `MiB`, `GiB`, `kB`, `MB`, `GB` `MemUsage` strings and rejects malformed input | `scripts/test_compose_verify.py` (`python3 -m unittest discover -s scripts -v`) | Converts valid strings to `float` MiB accurately; raises `ValueError` on malformed/empty/unknown-unit strings |
| B8.2 | `evaluate_memory_budget` enforces `<= 4096.0 MiB` total, `RestartCount == 0`, `OOMKilled is False`, and non-empty rows (positive + negative safety tests) | `scripts/test_compose_verify.py` (`python3 -m unittest discover -s scripts -v`) | Returns `{container: mem_mib}` on valid stack; raises `AssertionError` when total `> 4096.0 MiB`, `OOMKilled=True`, `RestartCount > 0`, or `rows` is empty |
| B8.3 | `check_stack()` enforces `RestartCount == 0` and `OOMKilled is False` across **all** project services (not only `proxy`) | `infra/compose/verify.py` (`check_stack()`) + static/unit inspection | Every service in `COMPOSE config --services` is asserted to have `RestartCount == 0` and `not info["State"]["OOMKilled"]` |
| B8.4 | `measure_memory(stage)` scopes `docker stats` strictly to `COMPOSE ps -q` container IDs (excluding unrelated host containers) and runs at `"idle"` and `"after light load"` | `scripts/test_compose_verify.py` (`test_measure_memory_scopes_docker_stats_to_compose_ids`) + `infra/compose/verify.py` | `docker stats --no-stream` receives only project CIDs from `COMPOSE ps -q`; prints per-container table and total MiB vs `4096.0 MiB`; called after `check_stack()` and after `check_routes()` + `check_broker_and_idempotency()` |
| B8.5 | Local lint, format, compile, script unit suite, repo hygiene, and Mac memory-pressure telemetry pass; full Compose `docker stats` marked CI-only | `python3 -m unittest discover -s scripts -v`, `python3 scripts/check_repo.py .`, `ruff check/format --check infra/compose/verify.py`, `py_compile`, `memory_pressure -Q`, `vm_stat`, `git diff --check` | Local checks pass (`development evidence only`); live full-stack Compose `verify.py` marked `CI NOT RUN (local only)` |

## T01 slice 9 (Unit B — `slice/T01-slice9`, 18 Dec 2026)

| # | Criterion | Command or test | Expected result |
|---|---|---|---|
| B9.1 | `.github/workflows/python.yml` pins `postgres:17.11`, `valkey/valkey:9.2.2` (`--health-cmd "valkey-cli ping"`), and `VALKEY_BROKER_URL`; `.github/workflows/auth-contract.yml` aligned; minimal permissions & 40-char SHAs preserved | `.github/workflows/python.yml`, `.github/workflows/auth-contract.yml`, `python3 scripts/check_repo.py .` | `postgres:17.11` in `checks` and `migrations`, `valkey/valkey:9.2.2` with `valkey-cli ping`, `VALKEY_BROKER_URL` set, `permissions: {}` + `contents: read`, `pins` PASS (CI run marked `CI NOT RUN (local only)`) |
| B9.2 | `.github/workflows/docker.yml` runs Trivy `CRITICAL,HIGH` (`ignore-unfixed: true`, `exit-code: "1"`, 40-char SHA `0.35.0`) and hardened container startup smoke check (`--read-only --cap-drop ALL --security-opt no-new-privileges`, `GET /healthz` 200, `docker stop` exit 0, `auth` key `0444` never logged) | `.github/workflows/docker.yml`, `python3 scripts/check_repo.py .` | Trivy pinned to `aquasecurity/trivy-action@57a97c7e7821a5776cebc9bb87c984fa69cba8f1`, per-service smoke envs set, zero secrets in logs (CI run marked `CI NOT RUN (local only)`) |
| B9.3 | Negative safety test: Dockerfile build-time import guard fails non-zero when a runtime dependency (`packaging`) is missing from `.venv` before runtime copy | `bash scripts/test_dockerfile_guard.sh` (and `docker.yml` `if: matrix.dockerfile == 'services/ai-sync/Dockerfile'`) | Build fails non-zero with `No module named` / `ModuleNotFoundError` at `RUN python -c`; throwaway `ci-guard-neg:test` image cleaned up |
| B9.4 | Positive & negative SIGTERM graceful drain: in-flight ~0.4s request completes HTTP `200` and server exits `0`; post-SIGTERM connection is refused/closed cleanly without `SIGKILL` | `services/{core,auth,ai-sync}/tests/test_graceful_drain.py` under real `gunicorn` / `uvicorn` | In-flight request finishes `200` and server exits `0`; post-SIGTERM connection is refused/closed; zero debug/slow routes in production code |
| B9.5 | Negative safety tests (workflow SHA pins & secret-bearing files) and local quality gates pass | `python3 scripts/check_repo.py .`, `python3 -m unittest discover -s scripts -v`, `ruff check .`, `ruff format --check .`, `mypy .`, `pytest`, `bash -n scripts/test_dockerfile_guard.sh`, `git diff --check` | All local checks pass (`development evidence only`); `trivy`, `actionlint`, `valkey-server`, and hosted CI jobs marked `CI NOT RUN (local only)` / `NOT RUN` |

## T01 slice 10 (Unit B — `slice/T01-slice10`, 18 Dec 2026)

| # | Criterion | Command or test | Expected result |
|---|---|---|---|
| B10.1 | `docs/PROGRESS.md` records T01 Unit A + Slices 8–10 summary with local results labelled `"development evidence only"` and CI-only jobs marked `"CI NOT RUN (local only)"` | `docs/PROGRESS.md` inspection | All Unit A and Slices 8–10 local counts match verified outputs; `"CI NOT RUN (local only)"` never claimed as passed |
| B10.2 | `HANDOFF.md` top checkpoint (`Latest T01 checkpoint`) summarizes Unit A (`t01-fixes`) and Slices 8–10 (`slice-8`, `slice-9`, `slice-10` under `/Users/k.sathvik/t01-handover/`), lists `CI NOT RUN (local only)` items, open questions for Claude, T02/T03 branch state, and keeps older checkpoints intact | `HANDOFF.md` inspection | Top checkpoint updated cleanly; older checkpoints preserved below; no `main` or `docs/DECISIONS.md` edits |
| B10.3 | `docs/LEARNING.md` adds Slice 8 (`docker stats` vs host `memory_pressure`, container-scoped IDs) and Slice 9 (CI service pinning, Trivy + import-guard negative evidence, `SIGTERM` drain) concepts as `taught` with check questions — never `checked` without Sathvik's answer | `docs/LEARNING.md` inspection (negative check: no new Slice 8/9 entry has status `checked`) | New Slice 8 & Slice 9 entries recorded as `taught` with short check questions; 0 un-answered entries marked `checked` |
| B10.4 | `docs/DATA-FLOWS.md`, `docs/PRODUCTION-PATTERNS.md`, `docs/SERVICE-INTEGRATION.md`, and `docs/TECH-DEBT.md` record Slice 6 `auth` -> `core` + `503 AUTH_UNAVAILABLE`, Slice 7 durable idempotency, implemented T01 patterns, `D03` consistency, `D02` update, and open T00.2 spike rows | `docs/*.md` inspection + `python3 scripts/check_repo.py .` | Accurate file paths, error codes, and boundaries; `D03` consistent with `ServiceCheckView`; `D02` reflects active Python/Docker CI jobs on PRs (mobile skipped until T03; local CI `CI NOT RUN`); T00.2 spike rows stay open until T04 |
| B10.5 | Negative safety checks & repo hygiene pass: broken Markdown link fails `check_repo.py` (`links`), 40-char workflow SHA pins pass (`pins`), script tests pass, and `git diff --check` is clean | `python3 scripts/check_repo.py .`, `python3 -m unittest discover -s scripts -v` (includes `test_broken_and_valid_links` & `test_tag_pin_fails`), `git diff --check` | `check_repo.py` passes 5/5 (`required`, `links`, `env`, `forbidden`, `pins`); unit suite proves broken link fails `check_links` and tag pin fails `check_action_pins`; `git diff --check` exits 0 |

### T01 Unit A + Slices 8–10 summary (18 Dec 2026 — development evidence only)

- **Unit A (`slice/T01-fixes`, handover `/Users/k.sathvik/t01-handover/t01-fixes/`):**
  - `services/auth/authsvc/problems.py` & `core_client.py`: extracted `problem_body(...)` with `AUTH_UNAVAILABLE` (`"Temporarily unavailable. Try again shortly."`), wrapped both `client is not None` and `client=None` paths in unified error handling mapping `(httpx.HTTPError, httpx.InvalidURL)`, non-JSON/non-dict responses, and `5xx` to `(503, problem_body(..., 503, "AUTH_UNAVAILABLE"), rid)` with sanitized warning logs (zero secret/URL/HTML leakage, never `500`).
  - `.gitleaksignore` & `services/core/core/internal.py`: removed redundant `a9b5cdb` `.gitleaksignore` entry (`test_idempotency.py` uses `"test-idempotency-key-0001"`), added `# shortcut:` marker above `ServiceCheckView` with T04 removal trigger, and added `D03` to [TECH-DEBT.md](TECH-DEBT.md).
  - **Development evidence only (local arm64):** `services/auth` **68/68** `pytest` (13/13 in `test_core_client.py`, 100% coverage on `core_client.py` & `problems.py`); `services/core` **44/44** `pytest` (6/6 in `test_internal.py`); `ruff check`, `ruff format --check`, `mypy .`, and `pip-audit --strict` clean on both; `check_repo.py` 5/5; `unittest` 12/12.
  - **CI NOT RUN (local only):** `gitleaks` CLI absent locally; `security.yml` (`fetch-depth: 0`), `python.yml`, and `docker.yml` (`Compose foundation (CI amd64)`) not run remotely.

- **Unit B — Slice 8 (`slice/T01-slice8`, handover `/Users/k.sathvik/t01-handover/slice-8/`):**
  - `infra/compose/verify.py` & `scripts/test_compose_verify.py`: added `parse_mem_mib()`, `evaluate_memory_budget()` (`<= 4096.0 MiB` total, `RestartCount == 0`, `OOMKilled is False`), all-service `RestartCount`/`OOMKilled` checks in `check_stack()`, and `measure_memory("idle" | "after light load")` scoped strictly to `COMPOSE ps -q` container IDs.
  - **Development evidence only (local arm64):** `python3 -m unittest discover -s scripts -v` **22/22** passed (including 10 positive/negative tests in `test_compose_verify.py`); `ruff check/format` on `verify.py` clean; `py_compile` clean; 6/6 Compose profile configs clean; `check_repo.py` 5/5; host `memory_pressure -Q` reported 36% free.
  - **CI NOT RUN (local only):** live full-stack `docker stats` measurement at idle and light load in `Compose foundation (CI amd64)`.

- **Unit B — Slice 9 (`slice/T01-slice9`, handover `/Users/k.sathvik/t01-handover/slice-9/`):**
  - `.github/workflows/python.yml` & `.github/workflows/docker.yml`: pinned `postgres:17.11`, `valkey/valkey:9.2.2` (`--health-cmd "valkey-cli ping"`), and `VALKEY_BROKER_URL`; added Trivy `CRITICAL,HIGH` scan (`aquasecurity/trivy-action@57a97c7e7821a5776cebc9bb87c984fa69cba8f1 # 0.35.0`), hardened container startup smoke check (`--read-only --cap-drop ALL --security-opt no-new-privileges`, `GET /healthz` 200, `docker stop` exit 0), and once-per-workflow negative import-guard test (`scripts/test_dockerfile_guard.sh`).
  - `services/{core,auth,ai-sync}/tests/test_graceful_drain.py`: added positive (in-flight ~0.4s request finishes HTTP `200`, clean shutdown) and negative (post-`SIGTERM` new connection refused/closed, no `SIGKILL`) tests under real `gunicorn` / `uvicorn`.
  - **Development evidence only (local arm64):** `services/core` **45/45**, `services/auth` **69/69**, `services/ai-sync` **84/84** `pytest` (plus 30/30 drain repeatability); `ruff`, `format`, `mypy`, `pip-audit --strict` clean across all three services; `bash scripts/test_dockerfile_guard.sh` failed non-zero (`rc=1`, `ModuleNotFoundError: No module named 'packaging'`) as expected; `check_repo.py` 5/5; `unittest` 22/22.
  - **CI NOT RUN (local only) / NOT RUN:** `python.yml`, `docker.yml` (Trivy scan, amd64 builds, startup smoke, `Compose foundation (CI amd64)`), `auth-contract.yml` (87-test suite; `valkey-server` binary absent locally), and `actionlint` (absent locally).

- **Unit B — Slice 10 (`slice/T01-slice10`, handover `/Users/k.sathvik/t01-handover/slice-10/`):**
  - Updated `docs/PROGRESS.md`, `HANDOFF.md`, `docs/LEARNING.md` (Slice 8 & 9 entries added as `taught`, never `checked`), `docs/DATA-FLOWS.md`, `docs/PRODUCTION-PATTERNS.md`, `docs/SERVICE-INTEGRATION.md`, and `docs/TECH-DEBT.md`.
  - **Development evidence only (local):** `python3 scripts/check_repo.py .` (5/5), `python3 -m unittest discover -s scripts -v` (22/22), and `git diff --check` clean; hosted CI jobs remain `CI NOT RUN (local only)`.

## T01 strict review and fixes (Claude, 18 Dec 2026)
Reviewed all seven Antigravity units from their handover bundles (heads and bases verified). **No unit merged; nothing here is production-ready.**
**Independent evidence (development evidence only, local arm64):** core 45, auth 69, ai-sync 84 pytest on the chain tip match the handover; T02 10/10 and the full 1,000,000-row seed (11 passed in 29.6 s; CLI 27.3 s; 10 tenants; top two = 80.0%; 534.25 fixture; 252 MB); T03 design-tokens 6/6 and mobile 13/13 with lint and type check clean on the locked versions (Node 24.22.3, bun 1.3.11); `expo export --platform ios` compiled a 5.3 MB Hermes bundle; 20 parallel idempotency claims gave exactly one effect.
**Fixed on this branch (each with a test that fails without the fix):** (1) `tenant_id` is required, no shared "default" tenant; (3) `fail_times` and `sleep_seconds` are refused outside local and ci; (7) Gitleaks: the earlier "lower entropy" claim was wrong (entropy 3.67 vs threshold 3.5), keys are now low-entropy and five earlier findings are allowlisted by fingerprint; verified by running Gitleaks v8.30.1 over `origin/main..HEAD` (5 findings before, "no leaks found" over 42 commits after); (8) a 401 or 403 from core maps to 503 AUTH_UNAVAILABLE and is logged; (11) the T03 mock sign-in works only in `__DEV__` (3 new tests fail against the original screen); (12) password managers work, preview-only UI is hidden in release.
**Found by running the CI tools locally, and fixed:** actionlint (with shellcheck, as on the runner) flagged two unquoted comma arguments in the Slice 9 smoke step and would have failed the workflow-lint job; the Slice 9 Trivy gate (CRITICAL,HIGH, ignore-unfixed, exit 1) failed all three images (14 Debian findings plus 6 inside pip's vendored libraries). Fixed in the Dockerfiles: Debian updates applied, pip removed from the base and the app venv. Now Trivy exits 0 for all three, each starts non-root with /healthz 200 and a clean `docker stop`, the ai-sync worker role stays up, and the import-guard negative test still fails as expected.
**Correction to an earlier statement:** the runtime images DID contain pip (an earlier smoke test reported it absent). It is now genuinely removed and verified.
**Open (see TECH-DEBT D04 to D10):** kill -9 redelivery unproven (D04, the most important); payload fingerprint (D05); claims-table privileges (D06); hand-written DDL (D07); seed guard and image content (D08); build-day dependence of the images (D09); mock sign-in until T04 (D10).
**NOT RUN:** the Compose stack, the live Valkey/Celery acceptance in `verify.py`, the Trivy step inside GitHub Actions, and the 87-test auth suite: these are CI jobs. T02 and T03 fixes (D08 and the mobile items beyond 11 and 12) are not applied; T02 and T03 stay on their own branches and PRs.

## T01 crash recovery, idempotency hardening and T02 fixes (Claude, 18 Dec 2026)
**CI amd64 evidence on the earlier head `0c0f870`:** 13 of 14 checks passed (lint, types, tests, pip-audit for all three services; three amd64 image builds with Trivy and the startup smoke check; Gitleaks; actionlint; dependency review; Django migrations; repo hygiene). The Compose job passed the Slice 5 and 6 checks, then ran the live broker acceptance: run, duplicate safety, tenant isolation, ETA and retry passed, and the `kill -9` step failed (`Expected 1 effects ... got 0`). Idle memory in that run: 351.6 MiB of the 4096 MiB budget (core 99.6, worker 80.4, auth 67.8, ai-sync 54.9, postgres 33.6, valkey x3 about 4 each, proxy 3.7).
**Root cause of the kill -9 failure (proven):** a killed worker's task stays parked in the broker's `unacked` set (nothing is lost). kombu restores it only after `visibility_timeout` AND a restore sweep, and the default throttle scans only every 10th sweep (about 100 s). With 1800 s that meant up to about 32 minutes. Experiment: with a 20 s timeout and the throttle removed, the task was redelivered 30 s after the kill with exactly one effect and the broker returned to `unacked=0`.
**Fix (commit `29567e8`):** `AISYNC_VISIBILITY_TIMEOUT_SECONDS` is validated (default 600 s, floor 420 s in production because hard limit 90 s + longest retry delay 300 s + margin, 15 s in local and ci); sweep every 10 s with throttle 1; CI uses 45 s; the kill test waits up to 150 s and then checks that no duplicate effect appears. Production crash recovery is therefore about 10 minutes. **Not yet proven in CI:** the live step runs on the pushed head.
**Also done (commit `ef9d3e9`):** payload hash on idempotency claims (key reuse with a different payload is refused, D05); `aisync_app` revoked from UPDATE, DELETE and TRUNCATE on claims (D06); five new tests against a REAL PostgreSQL that fail (not skip) in CI: 20 parallel claims give exactly one effect, a failing effect rolls the claim back, tenants are independent, privileges checked before and after.
**T02 (branch `fix/T02-review-fixes`, commit `575c4c7`, not yet a PR):** the seed refuses outside local and ci before opening any connection, and is excluded from the core image (verified by building it: module absent, `core.wsgi` loads). 62 passed, 1 skipped (the 1M test needs `RUN_1M_SEED=1`; it passed in full earlier: 29.6 s).
**Decisions recorded:** #47 visual direction, #48 Cloudflare R2 (preferred candidate; Sathvik is ready to purchase when told the storage task needs it).
**Still open:** D07 (hand-written DDL, needs real migrations before the first real table), D09 (Debian updates make builds depend on build day), D10 (mock sign-in until T04), the T03 PR, and everything after T01: T03 device testing, T04, T05, T06. Nothing here is production-ready.

## T02 (Unit C) — Canonical OpenAPI v1 contract, TEMP DTO fixtures, and 1M-row synthetic seed (18 Dec 2026)

| # | Criterion | Command or test | Expected result |
|---|---|---|---|
| 1 | OpenAPI 3.1.0 contract covers all v1 endpoints with explicit HTTP methods, TEMP markers (`x-temp-schema: true` + `TEMP`), DTO invariants, `Snapshot` fields, and `ProblemDetails` RFC 9457 error codes | `services/core/tests/test_contracts_and_seed.py` (`validate_openapi_contract`) | All required paths/methods present; every business schema marked `x-temp-schema: true` with `TEMP` description; all error codes from `API-SCHEMA-CONTRACT.md` & `AUTH-ARCHITECTURE.md` §8 covered |
| 2 | Canonical synthetic DTO fixtures include all TEMP entities, mandatory 5-piece `534.25` m fixture (`P001`–`P005`), `Snapshot`, and `ProblemDetails` examples | `services/core/tests/test_contracts_and_seed.py` (`validate_temp_fixtures`) | Sum `"534.25"`, average `"106.85"`, count `5`; UTC `Z` timestamps, decimal strings, preserved leading zeros, synthetic data only |
| 3 | Pure-Python contract validator never reads `../../packages/contracts` at import time and adds zero new dependencies | `services/core/tests/test_contracts_and_seed.py` + `poetry check --lock` | Importing `core.contracts` succeeds even without `packages/contracts`; `pyproject.toml`/`poetry.lock` unchanged |
| 4 | Negative safety: reject float quantities/money, stripped leading zeros, missing `request_id`/`problem+json`, non-TEMP markers, and missing `Snapshot` required fields | `services/core/tests/test_contracts_and_seed.py` | Validation raises `ContractValidationError` on float (`101.5`), stripped leading zero, missing `request_id`/malformed `ProblemDetails`, missing `x-temp-schema`/`TEMP`, and missing `Snapshot` fields |
| 5 | Deterministic 1M-row synthetic seed (`temp_synthetic` schema, `psycopg` `cursor.copy`, 80/20 Pareto skew across 10 tenants, duplicate human names, preserved leading zeros, `534.25` parity) | `python -m core.synthetic_seed --rows 1000000 --seed 42` + `test_contracts_and_seed.py` | Identical deterministic checksums for same `(seed, rows)`; top 2 tenants hold ~80% of `temp_piece` rows; `makemigrations --check --dry-run` clean |
| 6 | Negative safety: reject missing/empty `tenant_id`, reject duplicate `(tenant_id, piece_id)`, and prove zero cross-tenant query leak | `services/core/tests/test_contracts_and_seed.py` | Empty/missing `tenant_id` raises `ValueError`; duplicate `(tenant_id, piece_id)` raises `UniqueViolation`; `query_tenant_summary(conn, tenant_b)` returns 0 of `tenant_a`'s rows/meters and fails if filter bypassed/mismatched |
| 7 | Full 1M-row PG17 local run + `services/core` lint/types/tests/audit + repo hygiene | Throw-away PG17 (`127.0.0.1:54330`, `RUN_1M_SEED=1`), `ruff`, `mypy`, `pytest --cov -W error::DeprecationWarning`, `pip-audit --strict`, `scripts/check_repo.py`, `git diff --check` | `1,000,000` rows in `temp_synthetic.temp_piece`, 80/20 skew & `534.25` parity verified; all core & repo checks exit `0` |

## T03 Unit D — Expo SDK 58 UI shell, design tokens, and static login screen (18 Dec 2026)

| # | Criterion | Command or test | Expected result |
|---|---|---|---|
| 1 | Node 24 LTS pin (`.nvmrc`) and canonical single `packages/design-tokens/src/tokens.ts` holding all Light/Dark colors, typography (`tabular-nums`), 4-pt spacing, radii, elevation, motion, and touch-target minimums (marked `candidate / unapproved pending O06`) | `cat .nvmrc` & `cd packages/design-tokens && bun run test -- --ci` (`src/tokens.test.ts`) | `.nvmrc` equals `24`; all Light/Dark semantic tokens present; WCAG 2.2 AA contrast >= 4.5:1 passes on Light & Dark; negative test proves contrast checker fails on low-contrast pair |
| 2 | `packages/design-tokens` lint, typecheck, Jest CI test, and vulnerability audit | `cd packages/design-tokens && bun install --frozen-lockfile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high` | 0 lint/format issues, 0 TypeScript errors, all Jest tests pass, 0 high/critical vulnerabilities |
| 3 | `apps/mobile` Expo SDK 58 shell & static login screen (`app/index.tsx`, `app/(tabs)/`, `src/theme/ThemeContext.tsx`, `src/components/`) using pinned `VERSION-PINS.md` packages and zero network calls | `cd apps/mobile && bun run test -- --ci` (`__tests__/login.test.tsx`) | Renders `I solutions.Aiii`, `Welcome back`, `Username`/`Password` pill fields with icons, Show/Hide toggle (>= 44/48 target), dark `Sign in` pill button, password-reset placeholder note, empty validation + focus, loading double-tap guard, error + retry, mock success to 4-tab shell (`Home`, `Reports`, `AI Studio`, `More`), System/Light/Dark themes |
| 4 | Negative safety checks: zero hard-coded colors/radii/spacing/type-size literals in screens/components/theme, zero forbidden strings (`"Create Account"`, `"Sign in with Google"`, `"Sign in with Apple"`, `"Remember me"`, `"Sing in"`, `"Auto market"`, `"Enter your email"`), zero network symbols (`fetch(`, `axios`, `XMLHttpRequest`) | `cd apps/mobile && bun run test -- --ci` (`__tests__/safety.test.ts`) | Scanner passes on `apps/mobile/app/`, `src/components/`, `src/theme/`; negative unit test proves scanner fails on bad hex/radius/fontSize, forbidden string, and `fetch(` fixtures |
| 5 | `apps/mobile` lint, typecheck, Jest CI test, vulnerability audit, and repo hygiene | `cd apps/mobile && bun install --frozen-lockfile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high`, `python3 scripts/check_repo.py .`, `python3 -m unittest discover -s scripts -v`, `git diff --check` | 0 lint/format/TS errors, all RNTL/safety tests pass, 0 high/critical vulnerabilities, 5/5 repo hygiene, 12/12 script tests, clean diff |
| 6 | Visual inspection vs reference (`media_1797546001003_c9de47f1.png`) and CI `typescript.yml` | `checks/visual-inspection.md` & GitHub Actions (`typescript.yml`) | Design comparison documented honestly; physical device / Xcode / Android SDK and CI Actions marked `NOT RUN` / `CI NOT RUN (local only)` |

## T01, T02 and T03 merged (Claude, 18 Dec 2026)
PRs #6, #7 and #8 merged into `main` by merge commit (`29aec67`, `591fba4`, `9be0757`). CI amd64 on the last PR heads: PR #6 14/14 including the live Compose job (idle 317.7 MiB, after light load 356.5 MiB of 4096 MiB); PR #7 and #8 green (mobile and design-tokens jobs ran for the first time). CI on the final `main` commit: CI, Security and TypeScript succeeded. CodeRabbit skipped on all three, per the standing rule. Decisions #49 to #51 and debt D11, D12 recorded. Next: T04 in a new session (HANDOFF.md).

## Reviews, briefs and login spec (Claude, 18 Dec 2026 evening)
- PR #20 merged: T04 review record, T05 and Google/login-polish briefs, login screen spec, decisions #53 to #58, `expo-haptics` ~58.0.8 pin. Docs only; hygiene check passed, CI green.
- PR #17 (T04): NOT ACCEPTED YET on head 650458c, three fixes required. PR #15 (CX1): ACCEPT, needs Sathvik for the CI change. PR #19 (CX2): ACCEPT as partial. Re-run by Claude: CX1 ruff, format, mypy, pip-audit clean; CX2 unit tests 6/6 with a negative control. NOT RUN locally: CX1 database tests, container smoke, PR #17 tests.
- Login polish tests (local branch `test/login-polish-spec`, not pushed): 31 login, 10 hygiene, 13 platform, 6 token tests added on top of PR #17 head; existing suites 64/64; the new failures are expected spec gaps. Observation: one run of the existing suites showed 5 failures while another Jest process ran; two clean reruns passed 64/64 (cause not proven).
- Decision #59: logo deferred; the login keeps a placeholder slot.


## T06.1 permission epochs and grants enforcement (Claude, 19 Dec 2026)
| Field | Value |
|---|---|
| Task | T06.1, including the DG1 row D6 phone finding (Home refresh did not notice a revoked company) |
| Status | Built on `feat/T06.1-permission-epochs`, PR open; not merged |
| Files changed | `core/orgctx/migrations/0003_permission_epoch_triggers.py` (new), `core/identity/permissions.py` (new, `require_permission`), `tests/test_permission_epochs.py` (new, 14 tests), `tests/urls_auth.py` (uses the production helper), `tests/test_permissions.py`, `tests/test_context.py`, `tests/test_tokens.py` (manual epoch bumps removed, epochs relative), docs |
| Root cause of D6 | Nothing in production moved `permission_epoch` when a grant changed; the older tests bumped it by hand, so they passed while the phone saw no signal |
| Commands actually run | Baseline core 295 passed, 1 skipped; new tests red first (10 failed for the right reasons: epoch not moved, helper missing); after: core 309 passed, 1 skipped, coverage 95 %; ruff format and lint, mypy clean; `makemigrations --check` no changes; migrate forward, back to `orgctx 0002` (0 triggers, 0 functions), forward (12 triggers, 2 SECURITY DEFINER functions with pinned search_path). Local PostgreSQL 17.11, development evidence only |
| Mutation proofs | M1 no SECURITY DEFINER, M2 grant UPDATE trigger off, M3 outlets trigger off, M4 renames move epochs, M5 permission check ignores tenant, M6 tenant bump drops the tenant filter, M7 report Grant not covered: each caught by its named test (M2 first attempt was a no-op mutation and was redone) |
| NOT RUN | CI on the PR head (pending); phone re-run of D6 (Antigravity's mobile fix on #49 re-checks `GET /api/v1/context`); hard delete of a company or year cascades the stored selection away, so the next read says `none`, not `CONTEXT_REVOKED` (soft delete is the rule; noted, not changed) |
| Next | T06.2 per-tenant routing with the CX5 numbers |
| Model + ponytail | Opus 5.5, full. Tokens NOT MEASURED |
