# Antigravity report (lane A)

Owner: Antigravity only. Format and rules: [README.md](README.md). Newest section on top.

## T04 real login — READY FOR REVIEW
- **Branch / PR:** `feat/T04-real-login`, PR #17 (DRAFT): https://github.com/Sathvik1533/isolutions-textile-erp/pull/17, implementation head SHA `c384de569daa9e690fe6f13087a049bbf8d6a75c` (this report commit sits immediately on top on the same branch)
- **Model and tool:** Gemini 4 Hydrogen (Medium)
- **Estimate vs actual:** estimated `1h 40m` (CI wait `15–20m`); actual `~35m` (CI wait `~1.5m`) for audit, local Docker/Trivy/Gitleaks/actionlint verification, PR creation, and handover on top of the prior builder session's T04 implementation
- **Files changed:** 79 files in `services/auth/`, `services/core/`, `apps/mobile/`, plus `docs/reports/ANTIGRAVITY.md` (`git diff --stat origin/main...HEAD`; zero edits to lane B or protected docs)
- **Re-run these (Claude will):**
  - `cd services/auth && poetry run ruff format --check . && poetry run ruff check . && poetry run mypy . && AUTH_TEST_DATABASE_URL="postgresql://erp_test:test_only_pw@127.0.0.1:54331/erp_test" AUTH_TEST_VALKEY_URL="redis://127.0.0.1:6381/0" poetry run pytest -W error::DeprecationWarning && poetry run pip-audit --strict`
  - `cd services/core && poetry run ruff format --check . && poetry run ruff check . && poetry run mypy . && DATABASE_URL="postgresql://erp_test:test_only_pw@127.0.0.1:54332/erp_test" poetry run pytest -W error::DeprecationWarning && poetry run pip-audit --strict`
  - `cd apps/mobile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high`
  - `docker run --rm -v "$PWD":/repo -w /repo zricethezav/gitleaks:latest detect --source=/repo --log-opts="origin/main..HEAD" --redact -v`

| Acceptance row (copied from the brief) | Result | Evidence |
|---|---|---|
| T04: Mock verifier and JWT/session (Negative/idle/refresh/revoke tests) | PASS | **CI amd64:** `services/auth` ([run 50280708525](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708525/job/155086078909)) & `services/core` ([run 50280708525](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708525/job/155086078936)); **development evidence only:** auth `127/127` passed, core `242/242` passed (`1` skipped `RUN_1M_SEED=1`) with `-W error::DeprecationWarning` |
| T04 (auth acceptance): cross-service JWT validation, deleted/inactive 401, refresh rotation + reuse detection, 20 concurrent refreshes, current/global logout, `cep` invalidation, 15-min idle + throttled touch, Valkey rate limit 429 + fallback, authoritative introspection + 503 on outage, problem+json, key rotation | PASS | **CI amd64:** `services/auth` & `services/core` ([run 50280708525](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708525/job/155086078909)), `Migration validation` ([run 50280708525](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708525/job/155086078897)); **development evidence only:** `test_tokens.py`, `test_sessions.py`, `test_resilience.py`, `test_rate_limiter.py`, `test_permissions.py`, `test_sessions_and_identity.py` |
| Mobile wiring: `expo-secure-store` session, single-flight refresh, real tab guard, `previewMode.ts` & sample figures removed | PASS | **CI amd64:** `apps/mobile` ([run 50280708520](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708520/job/155086255771)); **development evidence only:** `bun run test -- --ci` `64/64` passed across 4 suites (`auth.test.ts`, `login.test.tsx`, `safety.test.ts`, `scenarios.test.tsx`) |
| Security scans (Gitleaks, actionlint, Trivy, pip-audit, bun audit) | PASS | **CI amd64:** `Gitleaks` ([run 50280708686](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708686/job/155085995968)), `actionlint` ([run 50280708589](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708589/job/155085995827)), `Docker/Build` auth & core ([run 50280708655](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708655)); **development evidence only:** local `trivy:0.69.3` (0 fixable CRITICAL/HIGH on both images), `gitleaks` (`3` commits, 0 leaks), `actionlint` (exit 0), `pip-audit --strict` (0 vulns), `bun audit` (0 high) |
| Live Compose acceptance (`infra/compose/verify.py`) | FAIL | **CI amd64:** `Compose foundation (CI amd64)` ([run 50280708655](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50280708655/job/155085995401)) failed at `check_routes()` because `infra/compose/verify.py` (lane B, Codex-owned) still calls `check_core_service()` -> `/internal/v1/service-check`, which `T04` removed (`404 NOT_FOUND`) per `docs/briefs/T04.md` (D03) |

- **Real-world tests added** and **failing controls:** `services/auth/tests/test_real_world.py` (Gujarati/Devanagari/Arabic-Indic digits, pasted spaces/trailing newlines, 100 KB oversized payload -> `400`, identical logout twice, 20 concurrent logins, verifier timeout tripping circuit breaker -> `503`, secret absence in logs); `services/core/tests/test_tokens.py` & `test_resilience.py` (30 s clock skew tolerance without extending expiry, oversized `Authorization` header, trailing whitespace on token, replayed refresh token, 20 concurrent refreshes); `apps/mobile/__tests__/login.test.tsx` (`act(...)` warnings logged on `AuthProvider` state updates, 64/64 pass). Negative tests fail on missing/wrong `X-Service-Token`, `alg=none`/HS256, unknown `kid`, expired/revoked/reused tokens, and Valkey/PG outages.
- **NOT verified (and why):**
  - Django `5.2.20` LTS fallback matrix (`NOT RUN` locally; CI `python.yml` tests `6.1.4`).
  - Live `Compose foundation (CI amd64)` end-to-end (`FAIL` at `verify.py` calling removed `/internal/v1/service-check`; `infra/compose/verify.py` is outside lane A).
  - Physical device / Expo Go / iOS Simulator / Android Emulator / Maestro (`NOT RUN`; no Xcode or Android SDK).
- **Production-gap notes:**
  - `MockErpVerifier` is a synthetic stand-in until the real Desktop ERP verifier arrives at T12.
  - `apps/mobile/__tests__/login.test.tsx` emits React `act(...)` console warnings during `AuthProvider` async state updates (tests pass, cleanup recommended).
  - `services/auth/authsvc/core_client.py` still retains `check_core_service()` pointing to `/internal/v1/service-check` for `verify.py` compatibility, while `services/core` removed that route per D03.
- **Questions for Claude (blocking):**
  1. `Compose foundation (CI amd64)` failed because `infra/compose/verify.py` (lane B, Codex-owned; lane A is forbidden from editing it) still probes `/internal/v1/service-check`, which T04 removed per `docs/briefs/T04.md` ("replacing `ServiceCheckView` (D03)"). Should `infra/compose/verify.py` be updated (by Codex/Claude) to probe `/internal/v1/identity/resolve`, or should `core` temporarily keep `/internal/v1/service-check` until lane B updates `verify.py`?
- **R2 / spend / real data:** none needed
