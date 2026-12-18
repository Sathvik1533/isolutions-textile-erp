# Technical debt register

Deliberate shortcuts only. Each code shortcut carries a marker: `shortcut: <limit>, <upgrade trigger>` (harvest with `/ponytail-debt` or `grep -rn "shortcut:"`).
Review this list at every milestone end; close, schedule or re-justify each row. A shortcut may never weaken security, tenant isolation, data integrity, idempotency, recovery, tests, accessibility, observability or AI guardrails.

| ID | Date | Location | What was simplified | Limit (when it breaks) | Upgrade trigger | Owner | Status |
|---|---|---|---|---|---|---|---|
| D01 | 2026-12-17 | `.github/workflows/deploy.yml` | Deploy jobs are placeholders that fail if enabled | No staging/prod deploy possible | T24 (M7) staging approval | Sathvik | Open |
| D02 | 2026-12-17 | CI | Python & Docker CI jobs (`python.yml`, `docker.yml`, `auth-contract.yml`) are active on service PRs; mobile (`typescript.yml`) stays skipped until T03 and local slices (`t01-fixes`, `slice-7`..`slice-10`) have not been pushed | No mobile CI coverage yet; local slices unexecuted in GitHub Actions (`CI NOT RUN`) | T03 turns `typescript.yml` green; pushing T01 slices runs `python.yml` / `docker.yml` / `security.yml` | Engineer | Open |
| D03 | 2026-12-18 | `services/core/core/internal.py` (`ServiceCheckView`) | T01 Slice 6 proof endpoint `/internal/v1/service-check` for `auth` -> `core` service credential | Fixed health/proof payload only; no identity resolution or event ingestion | T04 replaces with `/internal/v1/identity/resolve` and `/internal/v1/identity/events` | Engineer | Open |

## T00.2 review debt — 17 Dec 2026 (N08, N13)

Reproduced at cf7d4f7 under `tests/spikes/auth-contract/app`. No finding grants access, changes schema or blocks the spike. Production gates remain mandatory. Owners are the engineers implementing the named tasks.

| Task | Classification and scope | Acceptance before carrying into services |
|---|---|---|
| T01 | Low, I001 ×2 in identity/views.py and generated migration imports | Sort maintained imports. Verify generated-file policy and pass import checks. |
| T01 | Low, RUF012 ×7 on three model constraint lists, two DRF policy lists and two generated migration lists. Static framework declarations, no request mutation found | Use immutable or typed declarations where supported and document generated-file handling. Pass system checks, migration drift checks and service credential denial tests. |
| T01 | Low, mypy var-annotated on generated 0001_initial.py empty dependencies | Type the list or document a narrow generated-code exception. Pass mypy, migrate a fresh database and verify no schema drift. |
| T04 | Low, PLC3002 ×2 in test_tokens.py | Extract named token fixture helpers. HS256 confusion and tampering must still return 401 on both Django versions. |
| T04 | Moderate maintenance risk, BLE001 in authsvc/app.py. Final exception boundary returns a sanitized error and never grants access | Keep explicit expected error mappings and a reviewed final boundary. Verify 401/429/503, sanitized unexpected 500, request ID and no secret exposure. Require passing service lint and tests. |
