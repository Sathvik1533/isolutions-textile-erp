# Codex report (lane B)

Owner: Codex only. Format and rules: [README.md](README.md). Newest section on top.

## CX1 Alembic for ai-sync — BLOCKED
- **Branch / PR:** feat/CX1-aisync-alembic, [PR #15](https://github.com/Sathvik1533/isolutions-textile-erp/pull/15) (DRAFT), implementation head c008b87; base caed924. This report-only follow-up supplies the current checkpoint head.
- **Model and tool:** GPT-6.1 Sol, Codex CLI tools.
- **Estimate vs actual:** estimated 3–4½ hours (CI 30–60 minutes); approximately 15 minutes so far, CI wait zero. CX2–CX4 estimates remain 2–3, 3–4½, 3–5 hours.
- **Files changed:** services/ai-sync/{Dockerfile,pyproject.toml,poetry.lock,aisync/db.py,aisync/__main__.py,aisync/migrations/env.py,aisync/migrations/versions/0001_baseline.py,tests/test_schema_version.py,tests/test_boundaries_and_startup.py}; docs/reports/CODEX.md.
- **Working directory:** /Users/k.sathvik/cx1-aisync-alembic. The original checkout and its dirty HANDOFF, DECISIONS and UX-DESIGN files were preserved.
- **Re-run these** from services/ai-sync:
  `poetry run ruff check .`
  `poetry run mypy .`
  `APP_ENV=ci VALKEY_BROKER_URL=redis://:change-me-test@127.0.0.1:1/0 DATABASE_URL=postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test poetry run pytest -q -W error::DeprecationWarning`
  `poetry run pip-audit --strict`

| Acceptance | Result | Evidence |
|---|---|---|
| Schema equivalence / upgrade-downgrade-upgrade | NOT RUN | Requires real Docker PostgreSQL; no containers started |
| Claim grants / real SQL denial | NOT RUN | Existing real-DB fixture still assumes repeated schema initialization repairs grants; revise before CI |
| Refuse non-head schema | PARTIAL | Development evidence only: seven tests visibly failed on original missing check, then passed after implementation; current test mocks revision lookup |
| Existing tests / lint / types / audit | PARTIAL | Development evidence only: 105 passed, five DB tests skipped; Ruff clean; mypy 24 files clean; pip-audit reports no known vulnerabilities |
| Gitleaks / actionlint / image Trivy / exact-head CI | NOT RUN | No image built locally; PR #15 CI result not yet observed |

- **Real-world coverage:** unknown/empty/newline/regional-digit revisions refused in unit tests. Crash during migration, DB outage mid-transaction, concurrent migrations, disk full, schema drift, privileges and populated legacy-schema adoption remain NOT COVERED. Advisory lock and transaction were implemented but unverified.
- **Questions for Claude (blocking):** .github/workflows/docker.yml standalone image smoke starts ai-sync without a migrated PostgreSQL. Fail-closed startup makes that smoke fail. Lane B cannot edit .github. Please authorize/review a workflow change to supply a migrated database or move ai-sync startup evidence into Compose; retain a separate negative startup check. No check was weakened.
- **Pending implementation:** direct celery CLI path (aisync.worker) also needs the schema gate; update grant-repair fixture for versioned migrations; real migration equivalence/rollback tests, ownership checks, schema-version SELECT grant restricted to runtime; extend build guard to inspect migration graph. Do not treat baseline as review-ready.
- **Production gaps:** API entry-point gate catches DB exceptions safely. Migration transaction and advisory lock are unmeasured. The fixed revision constant must stay synchronized with the graph. Existing tables use IF NOT EXISTS baseline SQL and still require explicit equivalence testing.
- **R2 / spend / real data:** none needed. Disposable local dumps in CX3 exclude offsite storage.
- **Next:** resolve CI ownership question, complete CX1 tests and runtime evidence, then update draft PR #15. CX2–CX4 remain unstarted. Launch approval was given as “Yeah, continue.”

## CX1 to CX4 — NOT STARTED
Waiting for Sathvik to write "approved: CX1-CX4" in the launch message. Brief: docs/briefs/CODEX-LANE.md.
