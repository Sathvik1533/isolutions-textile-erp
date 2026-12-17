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
| 2026-12-17 | Split authentication: one issuer (FastAPI, private key) and many verifiers (Django, public key); opaque refresh tokens; epochs for global logout; Valkey TTL as the idle timer | `docs/AUTH-ARCHITECTURE.md` | taught | If the signing key leaks, what happens to logged-in users and why? | |
| 2026-12-17 | Error contract: stable `code` + safe message + `request_id`; client chooses the friendly text | AUTH-ARCHITECTURE §8 | taught | Why should the app not show the server's message directly? | |

## Files studied
| Date | File | Responsibility (one line) | Key snippet | Understood? |
|---|---|---|---|---|
| 2026-12-17 | `scripts/check_repo.py` | Repo hygiene checks run by CI | `check_env_example`, `check_action_pins` | not yet checked |

## Topics needing revision
_None recorded yet._

## Learning path (planned, adjusts with progress)
1. Git + CI basics (M0) → 2. Python packaging with Poetry, Django project layout (M1) → 3. Auth: JWT, sessions, revocation (M2) → 4. Multi-tenant RBAC + PostgreSQL RLS (M2) → 5. Query design, indexes, pagination, JSON aggregation (M3) → 6. Outbox, idempotency, reconciliation (M4) → 7. Celery, async vs sync, background jobs (M5) → 8. AI harness, tools, evals (M6) → 9. Deployment, observability, recovery (M7).
