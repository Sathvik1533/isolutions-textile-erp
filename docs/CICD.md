# CI/CD and automated release workflow
Proposed primary tools: private GitHub repository + GitHub Actions, Expo EAS Build/Submit/Update (or company-owned local native builds if approved cost/compatibility), Azure Container Registry or reviewed registry with private access (price before purchase), Docker Compose release manifests. Azure OIDC short-lived identity where supported; no long-lived cloud secrets in repo. Select tool versions and licences at M0; verify quotas, no claim free tier unlimited.
## Branch/PR workflow
Protected main; feature branch task ID; small PR with acceptance tests, migration/rollback, NFR evidence, reviewer. Require independent human review before merge. CI least permissions, pin actions to reviewed full commit SHAs, dependency lockfiles, protected environments; do not expose secrets to untrusted forks. Build reproducibly, artifact SHA, SBOM (Syft/CycloneDX candidate), scan (Trivy, Gitleaks, pip-audit, npm audit, Semgrep/Bandit). Review severity and false positives; fail for unresolved critical/high exploitable. Never auto-deploy from agent changes.
## CI checks (required unless explicit documented reason)
| Trigger | Jobs | Evidence |
|---|---|---|
| PR | ESLint, Prettier check, TypeScript, Jest/RNTL; Ruff/type checker/pytest; OpenAPI drift; dependency/secret scan | Test/coverage reports |
| PR integration | PostgreSQL/Redis service containers; API, RLS, billing ledger, sync/outbox, migration forward/rollback-safe compatibility, golden report parity | Logs & fixture manifests |
| Main merge | Build images, scan, SBOM, immutable digest; Expo preview builds on approved budget | Signed artifacts, checksums |
| Nightly/approved | Maestro E2E Android emulator + iOS simulator/mac runner or approved device test; Playwright web; k6/Locust smoke, AI eval with mocked providers and controlled paid test separately | Device/OS/build and test reports |
| Release candidate | Promote same reviewed commit/digest; staging real signed builds; manual approval after quality, security, privacy, restore drill | Release manifest and signoff |
## Backend deploy
Separate dev/staging/prod subscriptions/resource groups/data/keys as budget permits; temporary staging cannot use prod data. Deploy backward-compatible migrations first (expand, backfill, validate); snapshot/restore point; health/readiness endpoints; deploy immutable image digest to staging then smoke. Production approved window, Compose rolling/recreate restart may cause downtime on single VM; announce maintenance, check health/metrics, retain previous image/config. Rollback executable app only if schema compatible; otherwise forward-fix or approved restore/reconcile. No irreversible down migration. Document manual runbook and deployment identity.
## Mobile pipeline
EAS profiles development/preview/production, separate env, channel + runtimeVersion per compatible binary, company signing credentials backup/restricted access. Build Android AAB, iOS distribution archive; preview to internal track/TestFlight as appropriate, then exact approved build via EAS Submit or store console. Native dependency/permission changes require new binary. OTA EAS Update only compatible JS/assets and policy-compliant; staging same runtime, approval, staged update/rollback to prior compatible bundle where supported. Store binary rollback is not instant: halt rollout, server flag disable, submit corrected binary. Maintain API backward compatibility for supported installed app versions; minimum-version policy only approved/security necessity. No auto submit without human gate.
## Release manifest
Commit, build number, runtime version, image digest, schema migration version, API compatibility, store track, EAS channel, SBOM, test/scan links, NFR results, backup point, approvers, rollout criteria, rollback steps, cost. Secrets kept in approved secret store.


## Implemented M0 workflows (ADR-23)
| Workflow | Active now? | What it does |
|---|---|---|
| `ci.yml` | Yes | Hygiene checker unit tests + checks (required docs, relative links, .env.example placeholders, forbidden files, action SHA pins); actionlint with checksum-verified binary |
| `security.yml` | Yes | Gitleaks full-history secret scan (PR, main, weekly); dependency review on PRs (fail on high, deny AGPL/SSPL) |
| `python.yml` | Skips until `services/*/pyproject.toml` + `poetry.lock` exist | Poetry 2.5.1 (pipx), `poetry check --lock`, ruff format/lint, mypy, pytest + coverage with PostgreSQL/Redis containers, pip-audit; Django migration check + apply |
| `auth-contract.yml` | On changes to the spike, on `main`, weekly | Auth-contract suite on Django 6.1.4 and 5.2.20 with PostgreSQL 17.11 and Valkey 9.2.2 service containers, normal and DeprecationWarning-as-error runs (moves into services at T04) |
| `typescript.yml` | Skips until `apps/*` or `packages/*` have `package.json` + `bun.lock` | lint, typecheck, Jest/RNTL tests, bun audit |
| `docker.yml` | Skips until a Dockerfile exists | buildx build, no push |
| `deploy.yml` | Manual only, gated by `DEPLOY_ENABLED` + protected environment; no deploy steps | Placeholder for T24 (staging) and EAS preview |
All actions pinned to full commit SHAs; Dependabot proposes updates. Scripts expected per package (`lint`, `typecheck`, `test`) are set at scaffold time (T01/T03).
Poetry (D8, approved): each service has `pyproject.toml` + committed `poetry.lock`; CI runs `poetry check --lock` then `poetry install`; pip-audit is a dev dependency of each service and runs in CI. Production images use a multi-stage build (Poetry only in the builder stage, `poetry install --only main --no-root`, runtime copies the `.venv`); Poetry never ships at runtime. Until services exist the Python jobs show **skipped**, which is not a passed service-level test. Auth-contract and fallback (Django 5.2) suites per AUTH-ARCHITECTURE run once `services/core` and `services/auth` exist (T01/T04).

Repo setting required: **Dependabot alerts / dependency graph enabled** (Settings → Code security). Without it, `dependency-review` fails with `Forbidden`. Enabled on 2026-12-17.

## CodeRabbit
See [the shared review workflow](CODE-REVIEW.md). The GitHub App supplies review comments. The CodeRabbit configuration workflow validates settings only. Hosted activation is unverified.
