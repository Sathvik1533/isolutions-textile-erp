# packages/contracts

Status: **T02 scaffolded** (OpenAPI 3.1.0 canonical contract and TEMP DTO fixtures).

Versioned canonical API contracts (OpenAPI) and DTO fixtures shared by all clients. Task: T02 (M1).

## Contents

- `openapi/v1.json` — OpenAPI 3.1.0 canonical contract covering v1 auth, context, reporting, snapshot, preference, admin, communication, AI, smart-entry, billing, sync, and health endpoints plus RFC 9457 `ProblemDetails`.
- `fixtures/temp_dtos.json` — canonical synthetic DTO fixtures (`temp_tenant`, `temp_company`, `temp_branch`, `temp_outlet`, `temp_fiscal_year`, `temp_user`, `temp_piece` including the 5-piece `534.25` m textile fixture `P001`–`P005`, `temp_report_fixture`, `snapshot_response`, and `problem_details`).

## TEMP schema policy (ADR-05)

- Read root [AGENTS.md](../../AGENTS.md), [docs/API-SCHEMA-CONTRACT.md](../../docs/API-SCHEMA-CONTRACT.md), and [docs/AUTH-ARCHITECTURE.md](../../docs/AUTH-ARCHITECTURE.md) first.
- All business schemas here are **TEMP** until the real desktop/website schema mapping is supplied and approved.
- Every business schema in `openapi/v1.json` carries `"x-temp-schema": true` and `"TEMP"` in its `description`.
- All fixtures are 100% synthetic — zero real customer/ERP data or secrets.

## Validation

Run the pure-Python contract and fixture validator from `services/core`:

```bash
cd services/core
poetry run python -m core.contracts \
  --openapi ../../packages/contracts/openapi/v1.json \
  --fixtures ../../packages/contracts/fixtures/temp_dtos.json
poetry run pytest tests/test_contracts_and_seed.py
```
