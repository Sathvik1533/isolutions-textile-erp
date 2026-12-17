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
