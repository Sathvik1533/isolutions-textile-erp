# Authentication architecture and identity/session contract (ADR-37)
Status (17 Dec 2026): **direction approved by Sathvik; D9, D10, D11 approved; D12 pending Mama; D13 and D14 proposed.** Validated by the auth-contract spike: **72/72 tests pass on Django 6.1.4 and 5.2.20** ([evidence](#12-evidence)). Production implementation is T01/T04–T06.

This is the single authoritative contract for identity, tokens and sessions. If another document disagrees, this one wins for authentication; open a decision instead of working around it.

## 1. Who owns what
| Concern | Owner | Not allowed |
|---|---|---|
| Login and credential verification (through the ERP verifier), token issuance, refresh rotation and reuse detection, per-device sessions, revocation, 15-minute idle logout, global invalidation, auth rate limiting, auth audit | **`services/auth`** (FastAPI) | Django issuing or refreshing tokens; any second issuer |
| User directory (identity projection of ERP users), tenant membership, active/deleted state, credential and permission epochs, RBAC, object permissions, tenant isolation (RLS), admin, business validation, transactions, business audit | **`services/core`** (Django + DRF) | Auth service deciding permissions or writing Django tables |
| AI workflows and cross-platform synchronization | **`services/ai-sync`** (FastAPI) | Being in the login or reporting path |
| Passwords | **Desktop ERP only** | Storing, logging or replicating passwords or hashes in the cloud |
| Authoritative session state | **PostgreSQL schema `auth`** (written only by `services/auth`) | Anyone else writing it |
| Fast session cache | **Valkey** (D10: optimization, not authority) | Treating a missing key as proof of logout |

Rules: **one user directory** (Django), **one issuer** (auth), **no cross-service Python imports**, no cross-service table writes. Services talk through versioned HTTP contracts (`/internal/v1/...`) with a service credential, plus the Valkey keys in §6.

### Deployment (D9, approved)
Three separate containers in Docker Compose on the single planned Azure VM, each with its own Poetry project, lockfile, CI checks and **resource limits** (CPU/memory caps per container, separate worker processes, separate Celery queues for AI and exports). No extra infrastructure and no budget increase without approval.

**Limits of shared infrastructure (be honest):** all three share one VM's CPU, RAM, disk and network, one PostgreSQL server and one host. Container limits stop an AI or export spike from starving the auth process, but they do not protect against a VM, disk or PostgreSQL outage. A heavy export can still raise database latency for everyone; bounded concurrency (per-tenant and global semaphores, queue priorities, statement timeouts) limits that, and T32 load tests measure it. No high-availability claim (NFR-SLO).

## 2. Tokens
| Token | Format | Lifetime | Verified by | Stored |
|---|---|---|---|---|
| Access | JWT, **EdDSA (Ed25519)**, header `typ: at+jwt`, `kid` | **5 minutes** (D11, approved) | Django (public key) | Client memory / OS secure storage |
| Refresh | **Opaque** 256-bit random string | Rotated on every use; bounded by the 15-minute idle rule and the absolute session lifetime | Auth service only | SHA-256 hash in `auth.refresh_token` |

Access-token claims (all required): `iss`, `aud` (one audience: `isolutions-core`), `sub` (user UUID), `tid` (tenant UUID), `sid` (device session UUID), `cep` (credential epoch), `pep` (permission epoch, a hint only), `iat`, `nbf`, `exp`, `jti`. No roles or permissions are in the token; Django evaluates them live.

### Proposed lifetimes (D13 — values documented, not final until approved)
| Value | Proposed | Why |
|---|---|---|
| Inactivity logout | 15 minutes (mandatory) | PRD / SECURITY.md |
| Absolute session lifetime | **12 hours** after login | One working day; a stolen device session cannot live forever even with constant activity |
| Refresh token | Single use; successor issued on each refresh | Rotation + reuse detection |
| Concurrent-refresh grace | 10 seconds | Phone resume sends parallel refreshes |
| JWKS cache in Django | 60 seconds; unknown-`kid` refetch at most once per 30 seconds | Emergency key removal takes effect within 60 s; no fetch storms |
| Clock leeway | 30 seconds | Small clock differences between containers |

### Signing algorithm and keys (D14 — proposed)
EdDSA (Ed25519) is used now. A security advisory raised by tooling recommends ML-DSA-87, or ECDSA P-384 until ML-DSA is available, for some regulated environments; it has **not been reviewed** here. Recommendation: keep EdDSA for V1 and keep **algorithm agility**: the algorithm is chosen per key in JWKS, Django accepts only an allowlist from configuration, and a change of algorithm is a normal planned key rotation (§ below), not a redesign. Revisit when JWT libraries support ML-DSA.

- Private keys live only in the auth service's secret store. Django holds only public keys (JWKS from `GET /internal/v1/jwks`; entries containing private material are ignored).
- **Planned rotation:** publish the new key → wait for the JWKS cache (60 s) → start signing with it → retire the old key after its last token expired (5 min + leeway). Nobody is logged out (tested).
- **Emergency rotation:** retire the leaked key immediately; Django rejects its tokens within 60 s; clients refresh with their opaque refresh token and get tokens under the new key (tested).

## 3. Login flow (success and failure paths)
```
1 Client ──POST /api/v1/auth/login {username, password, device}──▶ services/auth
2   rate limit (Valkey; bounded in-process fallback if Valkey is down) ── over limit ──▶ 429 AUTH_RATE_LIMITED
3   ERP verifier via connector relay (mock in dev; timeout + circuit breaker)
        down ─────────────▶ 503 AUTH_VERIFIER_UNAVAILABLE
        wrong password ───▶ 401 AUTH_INVALID_CREDENTIALS
4   ──POST /internal/v1/identity/resolve──▶ services/core (Django)
        unknown / inactive / deleted / no membership ──▶ 401 AUTH_INVALID_CREDENTIALS (same as wrong password)
        Django unreachable ──▶ 503 AUTH_UNAVAILABLE
        ◀── {user_id, tenant_id, cep, pep}
5   write auth.device_session + auth.refresh_token (PostgreSQL), then Valkey cache (best effort)
6 Client ◀── {access, refresh, expires_in: 300}
```
After login the PRD workflow continues unchanged in Django: company → branch → outlet → financial year, showing only authorized options, dependent selection, and auto-selection when exactly one option exists. Django validates the selected context on every request; client-supplied tenant or company identifiers are never trusted. How the login screen identifies the tenant (D12) waits for Mama.

## 4. Refresh: rotation, reuse detection, concurrency
- Every refresh marks the token used and issues a successor. Refresh is **not** user activity and never extends the idle timer (tested).
- Before issuing, the auth service asks Django whether the user is still active and the credential epoch still matches; if not, the session is revoked and 401 is returned (deleted or inactive users never cause 500 — tested, including a hard-deleted user row).
- **Reuse detection:** an already-used token presented after its successor was used, or after the grace window, revokes the session and writes a `refresh_reuse_detected` audit event (tested).
- **Concurrent refresh:** the successor is derived deterministically (`HMAC(secret, old token)`), and the token row is locked (`SELECT … FOR UPDATE`), so two simultaneous refreshes of the same token both receive the same successor and the session survives (tested with two threads).

## 5. Django verification of every request
```
Bearer token
  │ 1 header: alg must be EdDSA, typ must be at+jwt, kid must be known ── else 401 AUTH_TOKEN_INVALID
  │ 2 signature + iss + aud (strict, single) + exp/nbf (30 s leeway) + all claims present and typed
  │ 3 session alive?  Valkey hit ── compare uid + cep
  │                   Valkey miss or down ── POST /internal/v1/sessions/introspect (PostgreSQL)
  │                   both unavailable ── 503 AUTH_UNAVAILABLE (never "signature only")
  │ 4 Django's own tables: user active, not deleted, credential epoch == cep, membership in tid active
  │ 5 throttled activity touch (skipped for background endpoints)
  ▼
view: permission check (403 PERMISSION_DENIED), tenant taken from the token, never from headers
```
Two independent revocation checks: the session state (auth-owned) and Django's credential epoch (Django-owned). If the auth service is down when an ERP password changes, Django still rejects old tokens at once (tested).

## 6. Sessions, idle rule and activity-write optimization (D10, approved)
- **PostgreSQL `auth.device_session` is authoritative** (revoked flag, last activity, created time). **Valkey is a cache**: `auth:sess:{sid}` → `{uid, tid, cep, idle, throttle, last}` with TTL = remaining idle time.
- A **missing key is not a logout** (Valkey may have restarted): Django asks the auth service, which decides from PostgreSQL and repopulates the cache only for sessions that are still valid (tested).
- **Activity touch:** Django extends the TTL only when it has dropped by more than 60 s, using an atomic script that only touches an *existing* key: at most one write per session per minute, never a new key (tested: five requests → zero writes). The auth service copies the last-activity time to PostgreSQL in batches (production: every ~5 minutes). Because PostgreSQL's copy is never newer than real activity, any fallback decision logs out **earlier, never later**, than 15 minutes.
- Background endpoints (polling) and refresh never extend the idle timer (tested).

**Outage behaviour:**
| Situation | Result |
|---|---|
| Valkey down | Django uses introspection; its Valkey circuit breaker opens after 3 failures so it stops waiting on Valkey (no retry storm; tested) |
| Valkey data lost | Introspection; user stays signed in; cache rebuilt (tested) |
| Valkey and auth service down | 503 `AUTH_UNAVAILABLE`, `retryable: true` (tested) |
| No cached public keys and auth down | 503 (tested) |
| Login while Valkey down | Works; rate limiting falls back to a bounded in-process limiter (tested) |
| Introspection calls | 0.5 s timeout, **no automatic retry**, circuit breaker; clients retry with exponential backoff and jitter |

**R10 remains open.** Auth records revocation in PostgreSQL and attempts to delete the Valkey key. If deletion fails, it queues the session ID in `auth.pending_cache_invalidation`. Refresh stops immediately. Django can still accept a cached session until cleanup or access-token expiry. The spike invokes `replay_invalidations()` manually in a test. It provides no scheduled replay or measured recovery bound.

## 7. Global invalidation and Desktop ERP identity
| Event | Path | Result |
|---|---|---|
| Logout (this device) | Auth service | Session revoked (tested) |
| Logout all devices | Auth service | All sessions revoked (tested) |
| ERP password change (only the ERP changes passwords) | Connector detects the change and sends `credential_changed` with **no password or hash** → sync ingestion → Django `POST /internal/v1/identity/events` (idempotent by event ID) bumps `credential_epoch` → outbox → auth `revoke-all` (retried with backoff) | Old tokens rejected at once by Django's epoch; refresh refused; later delivery revokes sessions (tested, including auth service down) |
| User deactivated / deleted | Same path, plus `is_active=false` or soft delete | Login refused with the generic message (tested) |
| Permission or workspace change | Django bumps `permission_epoch`; responses carry `X-Permission-Epoch`; clients refresh affected screens (F04) | Next request uses new permissions with the same token (tested) |

Desktop ERP users calling cloud APIs use the same login and tokens. The connector (a machine, not a user) uses a separate site credential and audience `isolutions-sync`.

## 8. API error contract (all services)
`application/problem+json` (RFC 9457):
```json
{ "type": "https://errors.isolutions.example/auth-session-ended", "title": "Auth session ended",
  "status": 401, "code": "AUTH_SESSION_ENDED", "detail": "Your session has ended. Please sign in again.",
  "request_id": "trace12345abc", "retryable": false }
```
Every response carries `X-Request-ID`; the auth service forwards it to Django so one ID follows a request across services and into the audit log (tested). **Clients show their own translated, actionable message chosen by `code`**, never the raw body, and offer the `request_id` as a copyable support code.

| Status | Codes | Client message | Client action |
|---|---|---|---|
| 401 | `AUTH_INVALID_CREDENTIALS` | Username or password is incorrect. | Stay on sign-in |
| 401 | `AUTH_REQUIRED`, `AUTH_TOKEN_INVALID`, `AUTH_SESSION_ENDED`, `AUTH_SESSION_EXPIRED` | Your session has ended. Please sign in again. | Clear tokens, go to sign-in |
| 403 | `PERMISSION_DENIED`, `TENANT_ACCESS_DENIED` | You don't have access to this. Contact your administrator. | Close the affected tab (F04) |
| 429 | `AUTH_RATE_LIMITED` | Too many sign-in attempts. Please wait and try again. | Disable the button until `Retry-After` |
| 503 | `AUTH_VERIFIER_UNAVAILABLE`, `AUTH_UNAVAILABLE`, `AI_UNAVAILABLE` | Temporarily unavailable. Try again shortly. | Retry with backoff; deterministic features stay usable |
| 500 | `INTERNAL_ERROR` | Something went wrong on our side. Support code: … | Offer retry and the support code |

Unknown, inactive, deleted users and wrong passwords give byte-identical login responses apart from `request_id` (tested). Exceptions are logged server-side and returned as a sanitized 500 (tested: secrets in the exception text never reach the response).

## 9. Resilience patterns
Rate limiting (Valkey counters per username + IP; bounded in-process fallback) · timeouts on every internal call · circuit breakers (Valkey, introspection, Django identity, ERP verifier) · no automatic server-side retries in the request path; clients and background jobs use exponential backoff with full jitter · idempotency (event IDs, outbox) · structured logs with `request_id`, never passwords or tokens · AI isolation: `services/ai-sync` runs in its own container with its own queue, bounded concurrency and resource limits; auth and reporting have no runtime dependency on it (code-level boundary tested; runtime isolation under load is T01/T32 evidence).

## 10. Acceptance (carried into tasks)
See [TASKS.md](TASKS.md) "auth acceptance" rows (T01, T04, T05/T06, T13/T20/T32). The spike's tests move into `services/auth` and `services/core` at T04.

## 11. Open decisions and risks
| ID | Item | Status / recommendation |
|---|---|---|
| D9 | Separate `services/auth` | **Approved** |
| D10 | Valkey as cache; PostgreSQL fallback; 503 if unknown | **Approved** |
| D11 | 5-minute access tokens | **Approved** |
| D12 | How login identifies the tenant | **Pending Mama**; does not block |
| D13 | Absolute session 12 h; grace 10 s; JWKS cache 60 s | **Proposed** |
| D14 | Keep EdDSA with algorithm agility; revisit ML-DSA / P-384 | **Proposed** |
| R6 | Two services in the login path | Health checks, restart policies, runbook (T32) |
| R7 | Introspection load if Valkey is down for long | Breaker + timeouts; measure in T32 |
| R8 | Grace window replays the same successor for ≤10 s | A second client can use that successor and receives a valid access token. D13 pending review. |
| R9 | Single VM: no HA | As in NFR-SLO |
| R10 | Revoked session's live access token accepted until cache replay (Valkey down at revoke time) | Refresh denied immediately. No guaranteed cleanup interval in the spike. |
| R11 | Spike runs both services in one process; real network, containers and limits not yet exercised | T01 Compose + T32 load tests |

### T00.2 follow-up for N08 (17 Dec 2026, synthetic fixtures at 1563744)

Two temporary checks reproduced the risks. These observations describe current behaviour. They are **not** security acceptance criteria.

1. **R10** — Extend the outage case in `test_resilience.py`. With only Auth cut off from Valkey, logout returned 204 and refresh returned 401. Django returned 200 on the report both before and after connectivity returned. Explicit invalidation replay removed one key, then the same access token returned 401.
2. **R8** — Repeat the first refresh from another test client within the proposed 10 seconds, before using the successor. It received the same successor, read the report and rotated the successor. Reusing the original after that returned 401. A row lock prevents branching but cannot tell two callers apart.

**Review before sign-off.** For R10, evaluate checking authoritative session state through Auth on every protected request, including cache hits. Require 401 after committed logout and 503 if status cannot be established. Measure the added latency and outage impact. For R8, prefer one in-flight refresh per app session and deny reuse without grace unless the caller can prove device ownership. A lost response may require signing in again. Neither change is approved or implemented. Add regression tests for the selected policies before closing these findings.

## 12. Evidence
Auth-contract spike, 17 Dec 2026, `tests/spikes/auth-contract/run_spike.sh` on macOS, Python 3.13.16, PostgreSQL 17.11 (private cluster), Valkey 9.2.2 (built from verified source), Poetry 2.5.1:

| Django | Normal run | DeprecationWarning as error |
|---|---|---|
| 6.1.4 | 72 passed | 72 passed |
| 5.2.20 | 72 passed | 72 passed |

Mutation check: five deliberate breakages (no epoch check, no reuse revoke, polling counted as activity, header checks removed, permission check removed) each made at least one test fail. One mutation initially survived; a missing test (`typ` check) was added. CI workflow `auth-contract.yml` runs the same suite on both versions with PostgreSQL 17.11 and Valkey 9.2.2 containers: **72 passed on each version, normal and DeprecationWarning-as-error, on PR #3 (commit c4acd25)**.
