# Auth-contract spike (ADR-37) — throw-away evidence, not application code

Proves the corrected authentication contract in [docs/AUTH-ARCHITECTURE.md](../../../docs/AUTH-ARCHITECTURE.md):
a FastAPI auth service (`app/authsvc`) is the only token issuer; Django (`app/coresvc`) only verifies.
The two packages never import each other; tests wire them over HTTP (WSGI/ASGI transports) in one process.
Real PostgreSQL 17 and Valkey 9.2 are used; the ERP verifier is a mock.

Run locally: `./run_spike.sh` (both Django versions) or `./run_spike.sh v61`. Set `VALKEY_SERVER` if
`valkey-server` is not on PATH. CI: `.github/workflows/auth-contract.yml`.

| File | Covers |
|---|---|
| `app/tests/test_tokens.py` | Signature, `iss`/`aud`/`exp`/`nbf`, required claims, `alg=none`, HS256 confusion, wrong `typ`, unknown `kid`, key rotation and emergency removal, JWKS fetch storm |
| `app/tests/test_sessions.py` | Deleted/inactive users (401, never 500), enumeration, rotation, reuse detection, concurrent refresh, logout, logout-all, ERP password change, idle timeout, throttled activity, absolute lifetime |
| `app/tests/test_permissions.py` | 403 for missing permission, live permission removal, cross-tenant, ignored tenant header, membership, internal endpoint credentials |
| `app/tests/test_resilience.py` | Valkey outage and data loss, Valkey + auth down (503), no session resurrection, verifier/Django down (503), rate limiting (429), sanitized 500, request-ID correlation |
| `app/tests/test_boundaries.py` | No cross-service imports, Django cannot sign, auth has no AI dependency (code level) |
| `app/tests/test_platform.py` | Django system checks, migrations, PostgreSQL 17 + pool, middleware |

Idle and absolute limits are scaled down in timing tests. The defaults are 15 minutes and 12 hours. Refresh is strictly single-use with zero grace. The synthetic client tests cover shared refresh and lost responses. All protected requests require Auth and PostgreSQL even with a warm Valkey entry. See [local measurements](../../../docs/AUTH-ARCHITECTURE.md#12-evidence).
Moves into `services/auth` and `services/core` as their regression suite in T04.
