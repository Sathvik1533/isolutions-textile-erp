# Learning log

Shared by Claude and Codex so Sathvik's learning continues across assistants and sessions.
Status values: `taught` (explained) → `checked` (Sathvik answered a check question correctly) → `needs revision` (answer showed a gap).
**Never mark `checked` without a real answer from Sathvik.**

## Concept register
| Date | Concept | Where it appears in our code | Status | Check question | Notes |
|---|---|---|---|---|---|
| 2026-12-17 | Git repository boundaries (why the project needs its own `.git`, not the home-folder repo) | repo root | taught | What could have been pushed if we used the home-folder repo? | Home folder repo contains .ssh and credentials |
| 2026-12-17 | Continuous Integration (CI): a robot that checks every change the same way | `.github/workflows/ci.yml` | taught | Why must CI run on pull requests and not only on main? | |
| 2026-12-17 | Supply-chain safety: pinning actions to a full commit SHA instead of a tag | all workflows, `scripts/check_repo.py` (`check_action_pins`) | taught | A tag `v4` can move. What can an attacker do if they move it? | |
| 2026-12-17 | Least privilege for CI tokens (`permissions: {}` then per-job grants) | all workflows | taught | | |
| 2026-12-17 | Secret scanning and why deleting a leaked file is not enough | `security.yml`, root `SECURITY.md` | taught | You pushed a real key by mistake. What is the first thing to do? | |
| 2026-12-17 | Honest checks: "skipped" vs "passed" when code does not exist yet | `python.yml` / `typescript.yml` `detect` jobs | taught | | |
| 2026-12-17 | Fail closed with the right status: a deleted user made refresh crash (500); fixed with an explicit active-user check and tests | `tests/spikes/django-compat/app/spike/views.py` | taught | Why is a 500 on a login path a security smell, not only a bug? | |
| 2026-12-17 | Split authentication: one issuer (FastAPI, private key) and many verifiers (Django, public key); opaque refresh tokens; epochs for global logout; PostgreSQL activity time as the idle timer | `docs/AUTH-ARCHITECTURE.md` | taught | If the signing key leaks, what happens to logged-in users and why? | |
| 2026-12-17 | Error contract: stable `code` + safe message + `request_id`; client chooses the friendly text | AUTH-ARCHITECTURE §8 | taught | Why should the app not show the server's message directly? | |
| 2026-12-17 | Cache vs source of truth: Valkey speeds up session checks but PostgreSQL decides; a cache miss is not a logout; revoke writes the truth first, then the cache | `tests/spikes/auth-contract/app/authsvc/store.py` (`alive`, `revoke`, `replay_invalidations`) | taught | Valkey restarts empty. Why does nobody get logged out, and why can no revoked session come back? | |
| 2026-12-17 | Strict rotation with one caller at a time and a random replacement | `authsvc/app.py` `refresh`, `test_sessions.py` | taught | Two refreshes arrive at the same moment. Walk through what each one sees. | |
| 2026-12-17 | Mutation testing: break the code on purpose to prove the tests can fail; one surviving mutation revealed a missing test | AUTH-ARCHITECTURE §12 | taught | A suite is 100% green. What does that prove, and what does it not? | |
| 2026-12-17 | Hybrid database architecture and scaling ladder: optimize → vertical → more servers with tenant routing → dedicated instances | ADR-38/39 | taught | Why is adding MySQL as a "backup" for PostgreSQL not a failover? | |
| 2026-12-18 | Liveness vs readiness: "is the process alive?" never touches the database; "can it work?" checks PostgreSQL with a bounded timeout | `services/core/core/health.py` | checked | The database is down for 5 minutes. Which probe should fail, and what would go wrong if the other one failed too? | Measured: readyz 503 in about 2.0 s, healthz stayed 200. Sathvik (18 Dec): readyz 503 because DB-dependent work is impossible; healthz 200 because Django is alive — correct. Added: a failing liveness probe makes the orchestrator restart containers, so a DB outage would cause a restart loop and a cold start for everyone |
| 2026-12-18 | Sanitized error logging: log the error type and safe context, not raw exception text | `core/health.py` (`extra={"error": type(exc).__name__}`) | checked | Why log `OperationalError` and not the exception message? | Sathvik (18 Dec): messages can expose connection details, credentials or infrastructure — correct. Added: exception text can also carry user input (personal data, log injection); our rule covers our own lines only — the psycopg pool logger still printed host and port, so library loggers need control too (slice 5) |
| 2026-12-18 | Fail-fast configuration: refuse to start on a missing secret or a template placeholder outside local/ci; error text names the variable, never the value | `services/core/core/config.py` | taught | Why is a crash at start-up safer than a service that boots with `change-me` as its secret key? | Container exited 1 with a clear message |
| 2026-12-18 | Request ID in a context variable so every log line of one request carries it; Django logs 4xx after middleware, so the ID is also read from the request object | `core/jsonlog.py`, `core/middleware.py` | taught | A clerk reports an error at 3 pm. How do you find every log line for that one request? | A real defect found by running the container |
| 2026-12-18 | Multi-stage image, non-root user, dropped capabilities, read-only filesystem, base image pinned by digest, exec-form CMD so SIGTERM reaches the server | `services/core/Dockerfile`, `gunicorn.conf.py` | taught | What happens to in-flight requests during a deploy if CMD is written in shell form? | Stopped in 1.1 s, exit 0 |
| 2026-12-18 | A production fix found only by running hardened: gunicorn control socket needed a writable home and is an unauthenticated management interface, so it is disabled | `gunicorn.conf.py` | taught | Why did the unit tests not catch this? | |
| 2026-12-18 | Deny by default: a DRF view with no permission class is refused; Django does not sign tokens and has no signing key (boundary tests) | `core/settings.py`, `tests/test_boundaries.py` | taught | What would a developer have to do to accidentally expose a new endpoint? | |
| 2026-12-18 | Security invariants as hard bounds: configuration may tighten token and session lifetimes but never widen them | `services/auth/authsvc/config.py` (`ACCESS_LIFETIME = (300, 60, 300)`) | taught | Someone sets `AUTH_ACCESS_LIFETIME_SECONDS=86400` to "fix" frequent logouts. What happens, and why is that better than allowing it? | Process exits 1 with one JSON line |
| 2026-12-18 | Fail-closed key loading: validate type (Ed25519 only), format and encryption; redact the key object's repr; never echo bytes in errors | `services/auth/authsvc/keys.py` | taught | Why reject an RSA key even if it is a perfectly valid key? | 11 key tests |
| 2026-12-18 | Async database access for a high-frequency service: waiting on PostgreSQL costs no thread; fixed pool budget with max_overflow=0 | `services/auth/authsvc/db.py` | taught | Introspection runs on every protected request. What happens to a sync service with 40 threads when PostgreSQL slows to 2 s per query? | Pool hit exactly 5 under 20 concurrent calls; all 200 |
| 2026-12-18 | Reading your own tests critically: a test can pass for the wrong reason; an unreachable branch was removed | `services/auth/tests/test_config.py` | taught | | absolute-vs-idle check was unreachable by construction |
| 2026-12-18 | Why auth readiness checks PostgreSQL (the authority) and not Valkey (a mirror); a Valkey outage must degrade to a bounded limiter, never silently open a control | `services/auth/authsvc/app.py` `readyz` | checked | Why does auth's readiness check PostgreSQL but not Valkey? | Sathvik (18 Dec): PG is authoritative, readiness checks what verification depends on, Valkey-dependent controls must fail safe, never bypass security: correct. Gap noted: did not say why Valkey is *excluded* (including it would let a mirror outage take login down while PG could still answer every authoritative check) |
| 2026-12-18 | Fail closed at start-up: a keyless auth service must not look healthy; readiness only checks PostgreSQL, so only exiting keeps it out of rotation | `services/auth/authsvc/__main__.py` | checked | If the key file is missing, why is exiting 1 at once safer than starting and returning 503 on login? | Sathvik (18 Dec): cannot perform its primary job; immediate non-zero exit makes the misconfiguration visible and stops it appearing healthy: correct |
| 2026-12-18 | Late acknowledgement: ack after the task, so a crash redelivers; therefore a task can run twice and needs an idempotency key. Redis-type brokers also redeliver after `visibility_timeout`, which must exceed task + longest retry delay | `services/ai-sync/aisync/celery_app.py`, `idempotency.py` | checked | A worker dies after posting a stock adjustment but before acknowledging. What happens next, and what stops stock being adjusted twice? | Sathvik (18 Dec): the broker may redeliver and another worker may process it again; only a durable, tenant-aware idempotency mechanism prevents the double effect, validating the key does not; effect and completion record must be coordinated atomically, and cross-system operations need the sync contract, idempotent commands and reconciliation: correct, and goes beyond the question. Precise form: the key is claimed with a UNIQUE insert in the same PostgreSQL transaction as the effect. A crash before commit leaves no effect (safe rerun); a crash after commit but before the ack redelivers and finds the key. Real proof is slice 7 (CI) |
| 2026-12-18 | Undeclared transitive dependency: dev tools hid a missing runtime package (`packaging`) until the production image ran; a build-time import guard now catches this class | `services/ai-sync/Dockerfile`, `pyproject.toml` | checked | Why did 65 passing tests not catch a worker that crashes on start? | Sathvik (18 Dec): the dev environment had a package the final runtime image lacked; passing tests and a successful build do not prove the container starts, so we need dependency validation, final-image import checks, start-up smoke tests and integration tests: correct. Caveat recorded: our build-time import guard has no negative evidence yet (no build has been shown to fail on a missing dependency) and CI builds images but does not start them: both are open acceptance items |
| 2026-12-18 | A numeric gid is not a group: `USER 10001:10001` needs a real `/etc/group` entry or libraries misread the process as root | all three Dockerfiles | taught | | Celery's privilege check printed a false "superuser" warning |
| 2026-12-18 | Tests that cannot fail: Celery eager mode raises one Retry and stops, so a "retries until exhausted" eager test could never pass; test the arguments we control, prove the rest against a real broker | `services/ai-sync/tests/test_celery.py` | taught | | |
| 2026-12-18 | Compose memory budgeting (`docker stats` scoped to `COMPOSE ps -q`) vs host `memory_pressure`: measuring all project containers at idle and after load without picking up unrelated containers or mistaking 8 GB Mac swap pressure for container OOM | `infra/compose/verify.py`, `scripts/test_compose_verify.py` | taught | Why must `verify.py` pass `docker compose -p isolutions ps -q` IDs into `docker stats` and check `RestartCount`/`OOMKilled` on every service instead of running bare `docker stats` or checking only `proxy`? | Slice 8; live Compose `CI NOT RUN (local only)` |
| 2026-12-18 | Exact CI service pinning (`postgres:17.11`, `valkey/valkey:9.2.2`), Trivy image scan, and negative evidence for build-time import guards: proving a gate can actually fail when a runtime dependency is missing (`ModuleNotFoundError`) | `.github/workflows/python.yml`, `.github/workflows/docker.yml`, `scripts/test_dockerfile_guard.sh` | taught | A Docker build passes and Trivy scans the image; why do we also run `scripts/test_dockerfile_guard.sh` that intentionally breaks `.venv` and asserts `docker build` fails? | Slice 9; `test_dockerfile_guard.sh` passed locally; CI runs `CI NOT RUN (local only)` |
| 2026-12-18 | Graceful `SIGTERM` in-flight request drain (`gunicorn` `graceful_timeout` / `uvicorn` `timeout_graceful_shutdown` < Compose `stop_grace_period`) without shipping debug/slow routes in production code | `services/{core,auth,ai-sync}/tests/test_graceful_drain.py`, `services/core/gunicorn.conf.py` | taught | Why do our `SIGTERM` drain tests mount a slow test-only handler instead of adding `/sleep` to production, and what must happen to new connections after `SIGTERM`? | Slice 9; local tests pass (uvicorn child exits `-SIGTERM` after drain; PID 1 exits `0`) |

## T00.2 corrected flow — taught, unchecked

1. A clerk signs out. The next stock report asks Auth about the session even when Valkey still holds it. PostgreSQL says revoked → 401. No answer → 503 and no report.
2. A phone wakes and four requests need a new token. Single-flight means one request refreshes and the other three wait. The server checks `used_at IS NULL` inside the transaction. Only one request can consume the token.
3. If the response disappears, the phone cannot know whether the server already rotated. Clear local credentials and sign in again. Reusing the old token would end the whole device session.

Check question — Why does the app need single-flight even though the database already locks the session?

## T00.2 review exercise (before the correction) — taught, unchecked

1. A textile clerk signs out → FastAPI records the logout in PostgreSQL → a network fault prevents cache deletion.
2. The old phone requests a stock report → Django finds the stale session in Valkey → the report opens. Reconnecting alone leaves that entry in place. After cleanup, the phone receives 401.
3. In a separate session, two requests present one refresh token → the database lock puts them in order → both can leave with the same replacement. The lock controls updates. It cannot identify which phone sent the request.

See [the spike observations](AUTH-ARCHITECTURE.md#11-open-decisions-and-risks). Why should a test check the report immediately after logout as well as after cleanup?

## Files studied
| Date | File | Responsibility (one line) | Key snippet | Understood? |
|---|---|---|---|---|
| 2026-12-17 | `scripts/check_repo.py` | Repo hygiene checks run by CI | `check_env_example`, `check_action_pins` | not yet checked |

## Topics needing revision
_None recorded yet._

## Learning path (planned, adjusts with progress)
1. Git + CI basics (M0) → 2. Python packaging with Poetry, Django project layout (M1) → 3. Auth: JWT, sessions, revocation (M2) → 4. Multi-tenant RBAC + PostgreSQL RLS (M2) → 5. Query design, indexes, pagination, JSON aggregation (M3) → 6. Outbox, idempotency, reconciliation (M4) → 7. Celery, async vs sync, background jobs (M5) → 8. AI harness, tools, evals (M6) → 9. Deployment, observability, recovery (M7).

## T00.2 — stacked merges (taught, unchecked)

1. Merge #1 into main. Its merge commit has two parents and preserves both histories.
2. Retarget #2 to main, merge the new main into that branch and wait for fresh checks. Repeat for #3 after #2 lands.
3. Check the final files against the approved security commit with `git diff --stat cf7d4f7 669bc1c`. Empty output means identical files. The merge history differs.

Check question — Why do we still verify the tests on main after a PR passes?

## CodeRabbit setup — taught, unchecked
Configuration tells the reviewer what to inspect. The GitHub App performs reviews. The Actions job checks the configuration format. A valid file does not prove a review happened. Check question — What evidence proves CodeRabbit reviewed the latest code?

## T01 slice 2 — core service request path (taught, unchecked)

1. A phone or the auth service calls `GET /api/v1/...` → `RequestIdMiddleware` accepts a well-formed `X-Request-ID` or makes one, and stores it in a context variable.
2. `SecurityMiddleware` and `XFrameOptionsMiddleware` add safe headers → the URL resolver finds a view or raises 404 → our `handler404` returns problem+json with the same request ID.
3. The middleware writes one JSON line (method, path, status, duration, request ID). Probe paths log at DEBUG only.
4. `/readyz` opens a transaction, sets a 1.5 s statement timeout, runs `SELECT 1`. The pool wait (2 s) and connect time (2 s) are also capped, so a dead database costs about 2 s, not a hang.
5. The first start-up runs `read_config` once (gunicorn `preload_app`): a bad or placeholder secret stops the whole container with exit code 1.

Failure scenarios measured in the container (dev evidence only): DB stopped → readyz 503 in 2.0–2.4 s, healthz 200, log has the error type only; DB restarted → ready again about 5 s later without restarting the service; production with a placeholder secret → exit 1; `docker stop` → exit 0 in 1.1 s.

Check questions — (1) The database is down: which of `/healthz` and `/readyz` should fail, and why must the other one stay 200? (2) Why do we log `error: OperationalError` and not the exception message? **Answered correctly by Sathvik on 18 Dec 2026; see the concept register.**

Preload check (18 Dec): gunicorn `preload_app` loads the app in the master, then forks. Measured with `pg_stat_activity`: 0 connections after boot and after `/healthz`; 4 after 60 readyz calls (20 concurrent), within the budget of 2 workers × pool max 4 = 8 per core container. Each worker builds its own pool lazily on first query, after the fork. A regression test asserts that loading `core.wsgi` creates no pool.

## T01 slice 3 — auth service start-up and request path (taught, unchecked)

1. `python -m authsvc` configures JSON logging, then `read_config` checks every variable and the lifetime bounds, then `load_signing_key` validates the mounted key. Any failure → one CRITICAL JSON line naming the variable → exit code 1. No port is opened.
2. `create_app` builds the FastAPI app with an async engine that has **not** connected yet (0 connections measured until the first `/readyz`).
3. A request → request-ID middleware (same rules as core) → route or problem+json 404/405/400 → unhandled errors become a sanitized 500 with the request ID; the traceback stays in the server log. The request line logs the path, never the query string.
4. `/readyz` → `engine.begin()` → `SET LOCAL statement_timeout` → `SELECT 1`, all inside a 3 s ceiling. Valkey is not checked: a mirror's outage must not stop the authority.
5. SIGTERM → uvicorn stops accepting, finishes in-flight requests (up to 20 s), lifespan disposes the pool, exit 0.

Textile example: at 10 am fifty clerks open stock reports at once. Each report request triggers one session check against auth. With a fixed pool of 5, at most 5 PostgreSQL connections are used per auth process; the rest wait at most 2 s for a connection, then fail with a clear 503 rather than piling up unbounded connections that could exhaust PostgreSQL for every other service.

Check questions — (1) Why does auth's readiness check PostgreSQL but not Valkey? (2) The key file is missing at start-up. Why is "exit 1 immediately" safer than "start and return 503 on login"?

## T01 slice 4 — AI/sync request path and job path (taught, unchecked)

API path: `python -m aisync api` validates config (live AI refused, broker password required) → builds a Valkey client that has **not connected** → `/healthz` answers without touching Valkey; `/readyz` pings the broker (2 s connect, 2 s socket, 3 s ceiling) → 503 with the error type only on failure. No AI route exists: before slice 6 service credentials, any such route would be an unauthenticated door.

Job path (the foundation; real delivery is proven in slice 7): a caller queues `aisync.mock_ai(idempotency_key, text)` → the message is JSON on queue `isolutions.aisync` in the **broker** Valkey (no-eviction + persistence) → the worker takes one job, runs it, and only then acknowledges (late ack) → a retryable `TransientError` retries after 2, 4, 8 … seconds (random jitter, capped at 300 s, five retries) → bad input fails once. If the worker is killed mid-task the broker redelivers it, so the task must be safe to run twice: that is the idempotency key's job.

Textile example: at closing time the app queues "post the day's stock adjustment" with key `adjust-2026-12-18-outlet7`. The worker is killed after posting but before the ack. Redelivery runs the job again, finds that key already claimed, and does nothing. Without the key, 534.25 m of cloth would be adjusted twice.

Two bugs found only by running the production image, now fixed and guarded: `packaging` was an undeclared runtime dependency (dev tools had hidden it), and a numeric gid with no group entry made Celery warn about root.

Check questions — (1) A worker is killed after posting a stock adjustment but before acknowledging. What happens next, and what stops a double adjustment? (2) Why did 65 passing unit tests not catch a worker that crashed on start? **Both answered correctly by Sathvik on 18 Dec 2026; see the concept register.**

## T01 slice 5 — Compose concepts taught, 18 Dec 2026

1. A request for a textile report reaches the core API. Core uses its own database
   account. The separate migration account can change table definitions. CI creates
   a temporary test table inside a transaction and rolls it back after checking the grants.
2. A password travels from a private host directory to a mounted file, then into
   the service process. Docker's container configuration carries the file reference.
   A person who controls the Docker host still controls the files and processes.
3. A health probe asks whether a dependency can serve work. If PostgreSQL cannot
   accept connections, Compose holds back the role bootstrap. If the bootstrap exits
   with an error, the migration job cannot start.
4. Compose can accept a host port declaration before Docker proves it is reachable.
   The CI test must call each API from outside the containers. With an internal-only
   network, Docker has no gateway for port publishing.

**Questions awaiting Sathvik's answers** — Why should the core API use a different
database account from its migration job? What could cause a healthy API inside
Docker to be unreachable at 127.0.0.1 on the host?

### Slice 5 follow-up — approved loopback proxy

1. Docker publishes a host port through a network with a gateway. Nginx has that
   connection. The API and database containers remain on their private network.
2. Port 18001 selects auth. The path selects one of two probes. A caller supplying
   another hostname or an internal path cannot choose a new destination.
3. In the Nginx-only smoke test, an allowed probe returned 503 because its upstream
   was absent. The rejected introspection path returned 404 without contacting auth.
   Both responses carried the caller's valid request ID.

Still awaiting both earlier Slice 5 learning answers.

The recovery test stops Auth, checks the proxy’s 503, recreates Auth, and checks
that the same proxy process returns 200. Database denial tests issue real SQL
and require PostgreSQL to report insufficient privilege. Learning questions remain open.

## T01 slice 6 — service-to-service credential (`auth` → `core`, taught, unchecked)

1. Internal endpoints under `/internal/v1/*` are never meant for end users or the browser/mobile proxy. Nginx rejects `/internal/v1/service-check` at `127.0.0.1:18000` with 404 before it ever reaches `core`.
2. Inside the private `isolutions_default` network, `auth` (`core_client.py`) calls `http://core:8000/internal/v1/service-check` with two headers: `X-Service-Token` (mounted from `/run/secrets/service_token_from_auth`) and `X-Request-ID`.
3. `core` (`core/internal.py`) checks `X-Service-Token` with `hmac.compare_digest` (constant-time comparison so timing leaks cannot guess the token byte-by-byte). Missing, empty, wrong, or user `Bearer` tokens return `401 SERVICE_UNAUTHORIZED` in `problem+json` with `X-Request-ID` echoed.

Check questions — (1) Why does `core` reject `Authorization: Bearer <user-jwt>` on `/internal/v1/service-check`? (2) Why do we use `hmac.compare_digest` instead of `==` when checking `X-Service-Token`?

## T01 slice 7 — durable tenant-aware idempotency and Valkey/Celery acceptance (taught, unchecked)

1. With `task_acks_late=True`, if a worker is killed (`kill -9`) after committing a database change but before sending the ack to Valkey, Valkey redelivers the task to the next worker.
2. To stop a double business effect, `aisync/idempotency.py` inserts `(tenant_id, task_name, idempotency_key)` into `aisync.idempotency_claims` (`PRIMARY KEY`) in the **same PostgreSQL transaction** as `aisync.mock_effects`, using `ON CONFLICT DO NOTHING RETURNING idempotency_key`.
3. If the key is already claimed for that tenant, `ON CONFLICT DO NOTHING` returns no row and the task skips the effect. Including `tenant_id` in the primary key ensures one tenant's key cannot block another tenant's work.

Check questions — (1) Why must the idempotency claim and the business effect happen in the **same** PostgreSQL transaction? (2) What would go wrong if `aisync.idempotency_claims` had `PRIMARY KEY (idempotency_key)` without `tenant_id`?

## T01 slice 8 — Compose memory budgeting and host `memory_pressure` (taught, unchecked)

1. Bare `docker stats` lists every running container on the host, including unrelated projects. `infra/compose/verify.py` (`measure_memory(stage)`) collects only `docker compose -p isolutions ps -q` container IDs and passes those exact IDs to `docker stats --no-stream`.
2. `evaluate_memory_budget` sums MiB across all project containers against the `4096.0 MiB` (`MEMORY_BUDGET_MIB`) development budget at both `"idle"` and `"after light load"`, and `check_stack()` asserts `RestartCount == 0` and `OOMKilled is False` on **every** Compose service (not only `proxy`).
3. On an 8 GB Mac, `memory_pressure -Q` and `vm_stat` measure host swap pressure separately from container OOM kills so local Mac swap noise is never confused with an application defect.

Check questions — (1) Why does `verify.py` scope `docker stats` to `COMPOSE ps -q` container IDs? (2) What three failure conditions does `evaluate_memory_budget` reject even if `docker stats` prints numbers?

## T01 slice 9 — CI pinning, Trivy + import-guard negative evidence, and `SIGTERM` drain (taught, unchecked)

1. `.github/workflows/python.yml` pins `postgres:17.11` and `valkey/valkey:9.2.2` (`--health-cmd "valkey-cli ping"`) with `VALKEY_BROKER_URL` matching `aisync/config.py`, eliminating silent version drift between Compose and CI.
2. `.github/workflows/docker.yml` builds each image, runs a hardened startup smoke check (`--read-only --cap-drop ALL --security-opt no-new-privileges`, `GET /healthz` 200, `docker stop` exit 0), scans with `aquasecurity/trivy-action` (40-char SHA, `CRITICAL,HIGH`, `ignore-unfixed: true`, `exit-code: "1"`), and runs `scripts/test_dockerfile_guard.sh` once per workflow — intentionally uninstalling `packaging` before copying `.venv` to prove the build-time import guard fails non-zero (`ModuleNotFoundError`).
3. `services/{core,auth,ai-sync}/tests/test_graceful_drain.py` mount a **test-only** slow endpoint under real `gunicorn` / `uvicorn` (never shipping `/sleep` in production), send `SIGTERM` during a ~0.4s request, assert the in-flight request finishes `200`, and assert new post-`SIGTERM` connections are refused/closed.

Check questions — (1) Why do we test `scripts/test_dockerfile_guard.sh` by breaking `.venv` on purpose instead of relying only on passing Docker builds? (2) Why must `test_graceful_drain.py` verify both an in-flight `200` AND that post-`SIGTERM` connections are refused?

## Database-per-tenant on a shared server (ADR-61, taught, unchecked)
The story, as a building:
```text
   THE BUILDING (one PostgreSQL server)                    THE MANAGER'S BOOK (tenant registry)
   +-----------------------------------+                   tenant_A -> flat 12, server 1
   | flat A  | flat B  | flat C | ...  |  <- each flat is   tenant_B -> flat 07, server 1
   | own key | own key | own key|      |     a tenant       tenant_C -> flat 03, server 2 (moved)
   +-----------------------------------+     database
   shared pipes and wires: water = CPU, power = RAM, lift = disk
```
1. Each flat (tenant database) has its own lock and key, so a neighbour cannot walk in. That is the **data boundary**.
2. The pipes, wires and lift are shared. If one flat runs a huge report, everyone's water pressure drops. A separate lock does not give separate water: that is why a separate database does not isolate CPU, RAM or disk.
3. So the manager fits **meters and valves**: limits on how many taps a flat can open at once (concurrency limits), a fixed number of hoses for the whole building (the connection budget), a reserved tap for the front door (login) and for small errands (light requests), and a queue that serves flats in turn (fair scheduling).
4. If the meter board itself (Valkey) goes dark, the valves close to a safe default and heavy jobs wait; they never open fully.
5. When a flat keeps overloading the building, the manager first tunes its work, then adds a bigger pump, then opens a second building and moves the family. Moving uses a fence (no writes for a short time), a count and checksum of every box carried, and a way back if something is missing. The family's postal address (`api.isolutionsaiii.com`) never changes.
6. Buying a building per family (a server per client) is not the plan: the budget is about 5,000 rupees a month and we buy more only when measurements say so, with the owner's approval.
Where this applies later: any product that serves many customers from one cloud account (shared hosting, SaaS) uses the same trade-off between isolation, cost and noisy neighbours.

Check questions — (1) A tenant's database is separate, yet another tenant's report got slow. Which shared resources explain it, and which two controls reduce it? (2) What should happen to heavy report requests when Valkey, which holds the admission counters, is unreachable, and why must it not be "no limits"? (3) Name three steps of tenant relocation that protect against losing data.

## Control plane, usernames and the dynamic report engine (DECISIONS #62 and #63, taught, unchecked)
Back to the building. The manager's book (the registry) lives in the building's front office, not inside any flat; it is the **control plane**. It lists who exists, which flat each person may enter, and where each flat is. Because the book must be read before anyone knows which flat to open, it stays small and always available, and it must never hold the flats' belongings (business data).
```text
   visitor "ravi"  -->  front office (control plane): "which Ravi? which company?"
                           |  tenant chosen from the book, never from what the visitor says
                           v
                      flat 12 (tenant database)  <- belongings, rooms (companies, branches), keys
```
1. Two companies can each have a user called "ravi". The username alone cannot choose the flat, so the identity is the pair (tenant, ERP user). That is why login must carry or derive the tenant (decision D12 with Mama).
2. We reuse the existing front office (the core database) instead of buying another building: same server, no new cost, one owner per table.
3. More hoses (connections) than the building's pipes allow break everything, so every flat gets a small, bounded hose and the whole building has one hose budget. A "pooler" (a shared hose manager) is only chosen after we test 15 flats, busy and idle.
4. The ERP's real floor plan is not drawn yet, so we build with a provisional model flat. The reporting engine is like a flexible shelf system: a new report is a new label on the shelf (a manifest entry), not new furniture (a new screen or app release), and it only reads from approved shelves with fixed questions, never from a free-form query.
5. Actual implementation evidence so far: none (docs only, nothing implemented). The T05/T06 spike will add measured connection counts, routing tests and memory numbers here.

Check questions — (1) Why can the tenant not be chosen from the username alone, and what pair identifies a user? (2) Why must the control plane hold no business data, and what protects it as a single point of failure? (3) What must be true before PgBouncer is adopted? (4) How does adding a new supported report avoid a new app release?
