# Brief: CX2b workload first-request timing on the real T04 endpoints (lane B, PRIORITY 2)

Status: **Approved for assignment by Sathvik, 18 Dec 2026.** Template: docs/TASK-BRIEF-TEMPLATE.md. Reviewer: Claude. Report: docs/reports/CODEX.md. Builder: Codex.

Written for: the Codex builder and Sathvik.

## Why
CX2 measured process cold starts and readiness probes only, and says so. The missing piece is TECH-DEBT D11: the first real request after a restart versus the 100th. T04 is merged, so real endpoints now exist.

## Context to read
HANDOFF.md (top), docs/TECH-DEBT.md D11, docs/reports/CODEX.md (your CX2 section), `infra/compose/verify.py`, `services/core/core/identity/management/commands/seed_t04_synthetic.py`, `services/auth/authsvc/app.py` (login), `services/core/core/identity/views.py` (`/api/v1/me`), DECISIONS #45, #50, #55.

## File ownership
**You own:** `infra/compose/verify.py`, `services/ai-sync/tests/test_cold_start_metrics.py`, `docs/reports/CODEX.md`. Read-only: `services/auth`, `services/core`. Never edit `.github`, compose files, DECISIONS, TECH-DEBT, PROGRESS, HANDOFF. If the Compose CI job needs a seeding step or a longer timeout, write the exact proposal in your report.

## Scope
**In:** extend the cold-start measurement with real requests, same method as CX2 (10 process-cold restarts per service, nearest-rank p95, min, p50, max, labelled "CI amd64 evidence" or "development evidence only"):
1. **auth:** first `POST /api/v1/auth/login` after the restart versus the 100th (synthetic account).
2. **core:** first authenticated `GET /api/v1/me` versus the 100th (this goes through JWKS fetch, the auth introspection call and the database: the true first-request cost).
3. **ai-sync:** there is no workload HTTP endpoint: measure enqueue-to-effect latency of the mock task (first versus 100th) as the workload proxy, and say so.
**Seeding:** the synthetic users come from `seed_t04_synthetic` (refused outside `local` and `ci`). Find out how to run it inside the Compose stack (for example `docker compose exec core python manage.py seed_t04_synthetic`) and call it from `verify.py`; credentials come from the synthetic fixture only, never printed. Use the login rate limit sensibly: login is rate limited, so spread the 100 requests or use the documented limits, and report if the limiter shapes the numbers.
4. **Also fix** the ruff B023 finding in the probe closure (`port` captured in a loop) with a default argument, keeping behaviour identical.
**Out:** any latency threshold or pass/fail on a number, any new endpoint, any change to a service, any cloud resource.

## Acceptance
| # | Criterion | Evidence |
|---|---|---|
| 1 | first versus 100th table for auth login, core `/api/v1/me`, ai-sync enqueue-to-effect, 10 cold starts each | CI amd64 run link; development numbers separately or NOT RUN with the reason |
| 2 | A service that never becomes healthy or a login that fails fails the step clearly with a bounded timeout; no number ever fails the job | tests with failing controls |
| 3 | Production environment is refused before any Docker or HTTP call (as in CX2) | unit test and negative control |
| 4 | No secret, token or password in any log or output | grep test over captured output |
| 5 | B023 fixed, behaviour unchanged | ruff on `verify.py` and the existing 6 unit tests |
| 6 | D11 wording for Claude to update: what is now measured, what is not | in your report |

## Real-world tests
Wrong environment, a missing seed (clear error, not a stack trace with secrets), login rate limiting, a token that expires during the run (5 minutes), the same run twice, a service killed mid-sampling.

## Time and handover
Give Sathvik your estimate first. Claude's expectation, a lower bound: **about 1.5 to 2.5 hours** including about 10 minutes of CI. Branch `feat/CX2b-workload-timing`, one DRAFT PR from the latest `main`, report updated at each stop. Never merge.
