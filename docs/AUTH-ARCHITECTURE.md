# Authentication architecture and identity/session contract (ADR-37)
Status (17 Dec 2026) — Sathvik approved D9–D11, D13, D14 and the R8/R10 corrections. D12 awaits Mama. [Spike evidence](#12-evidence) applies to T00.2 only. Production implementation belongs to T01/T04–T06.

This is the single authoritative contract for identity, tokens and sessions. If another document disagrees, this one wins for authentication; open a decision instead of working around it.

## 1. Who owns what
| Concern | Owner | Not allowed |
|---|---|---|
| Login and credential verification (through the ERP verifier), token issuance, refresh rotation and reuse detection, per-device sessions, revocation, 15-minute idle logout, global invalidation, auth rate limiting, auth audit | **`services/auth`** (FastAPI) | Django issuing or refreshing tokens; any second issuer |
| User directory (identity projection of ERP users), tenant membership, active/deleted state, credential and permission epochs, RBAC, object permissions, tenant isolation (RLS), admin, business validation, transactions, business audit | **`services/core`** (Django + DRF) | Auth service deciding permissions or writing Django tables |
| AI workflows and cross-platform synchronization | **`services/ai-sync`** (FastAPI) | Being in the login or reporting path |
| Passwords | **Desktop ERP only** | Storing, logging or replicating passwords or hashes in the cloud |
| Authoritative session state | **PostgreSQL schema `auth`** (written only by `services/auth`) | Anyone else writing it |
| Session mirror | **Valkey** (D10: optimization, not authority) | Granting or denying access from a cache entry |

Rules: **one user directory** (Django), **one issuer** (auth), **no cross-service Python imports**, no cross-service table writes. Services talk through versioned HTTP contracts (`/internal/v1/...`) with a service credential.

### Deployment (D9, approved)
Three separate containers in Docker Compose on the single planned Azure VM, each with its own Poetry project, lockfile, CI checks and **resource limits** (CPU/memory caps per container, separate worker processes, separate Celery queues for AI and exports). No extra infrastructure and no budget increase without approval.

**Limits of shared infrastructure (be honest):** all three share one VM's CPU, RAM, disk and network, one PostgreSQL server and one host. Container limits stop an AI or export spike from starving the auth process, but they do not protect against a VM, disk or PostgreSQL outage. A heavy export can still raise database latency for everyone; bounded concurrency (per-tenant and global semaphores, queue priorities, statement timeouts) limits that, and T32 load tests measure it. No high-availability claim (NFR-SLO).

## 2. Tokens
| Token | Format | Lifetime | Verified by | Stored |
|---|---|---|---|---|
| Access | JWT, **EdDSA (Ed25519)**, header `typ: at+jwt`, `kid` | **5 minutes** (D11, approved) | Django (public key) | Client memory / OS secure storage |
| Refresh | **Opaque** 256-bit random string | Rotated on every use; bounded by the 15-minute idle rule and the absolute session lifetime | Auth service only | SHA-256 hash in `auth.refresh_token` |

Access-token claims (all required): `iss`, `aud` (one audience: `isolutions-core`), `sub` (user UUID), `tid` (tenant UUID), `sid` (device session UUID), `cep` (credential epoch), `pep` (permission epoch, a hint only), `iat`, `nbf`, `exp`, `jti`. No roles or permissions are in the token; Django evaluates them live.

### Approved lifetimes (D13)
| Value | Approved | Why |
|---|---|---|
| Access | 300 seconds | Hard expiration |
| Inactivity logout | 15 minutes (mandatory) | PRD / SECURITY.md |
| Absolute session lifetime | **12 hours** after login | One working day; a stolen device session cannot live forever even with constant activity |
| Refresh token | Single use; successor issued on each refresh | Rotation + reuse detection |
| Concurrent-refresh grace | None | Clients share one in-flight request per session |
| JWKS cache in Django | 60 seconds; unknown-`kid` refetch at most once per 30 seconds | Emergency key removal takes effect within 60 s; no fetch storms |
| Clock leeway | 30 seconds | Only for iat/nbf, never extends expiration |

### Signing algorithm and keys (D14, approved)
Only FastAPI signs with Ed25519. Django pins EdDSA in the header and decoder. Require an unambiguous public signing key with a unique nonempty `kid`, `kty=OKP`, `crv=Ed25519`, `use=sig` and `alg=EdDSA`. Reject malformed sets and private material. Any future algorithm requires a reviewed verifier allowlist, key type checks, new key IDs and overlap tests before activation. Token headers cannot expand the policy.

- Fetch public keys from `GET /internal/v1/jwks`. Serialize updates. If a required refresh fails, return 503. Never extend an expired cache during an outage.
- **Planned rotation:** publish the new key → wait for the JWKS cache (60 s) → start signing with it → retire the old key after its last token expired (5 min plus operational clock margin). Nobody is logged out (tested).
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
5   write authsvc.device_session + authsvc.refresh_token (PostgreSQL), then Valkey cache (best effort)
6 Client ◀── {access, refresh, expires_in: 300}
```
After login the PRD workflow continues unchanged in Django: company → branch → outlet → financial year, showing only authorized options, dependent selection, and auto-selection when exactly one option exists. Django validates the selected context on every request; client-supplied tenant or company identifiers are never trusted. How the login screen identifies the tenant (D12) waits for Mama.

## 4. Refresh rotation and client recovery (R8)
1. Auth looks up the token hash. For an unused token, check live identity through Django before locking. A known replay can be revoked even if Django is offline.
2. Lock the device session, verify durable limits and atomically mark the token used only if `used_at IS NULL`. On success store the hash of a fresh random successor in the same transaction. Refresh never extends activity.
3. Reuse revokes the entire device session and commits a `refresh_reuse_detected` audit event before 401. Concurrent duplicates yield one 200 and one 401. Even the winner's credentials stop working after that commit. Other devices keep their own sessions.

**Client contract for T04.** Share one in-flight refresh per device session across all callers. A late caller with an older access token uses the updated pair. Before sending, durably mark the old refresh credential spent. Disable HTTP retries. Atomically save the replacement before releasing waiters. Discard late results after logout or session change. Resume only safe requests once, never blindly repeat a write.

**Lost response, interrupted storage or restart mid-rotation.** Treat the outcome as unknown. Clear credentials and protected content, cancel waiting work and require a fresh online sign-in. Do not resubmit the old token or log either token. Local clearing cannot guarantee server revocation. A stranded session remains subject to server expiry or explicit revocation.

## 5. Django verification of every protected request
1. Verify token type, signing key, signature, issuer, exact audience, required claims and times. Reject expired tokens and lifetimes over 300 seconds.
2. Send `POST /internal/v1/sessions/introspect` with service credentials, request ID and `{sid, uid, tid, cep, touch}`. Auth checks the PostgreSQL session, owner, tenant, credential epoch, revocation, absolute age and idle time. Require an active response matching owner, tenant and epoch.
3. Django checks the live user, credential epoch and membership, then the requested permission. Tenant comes from the verified token. A permission denial is 403.

## 6. Sessions and outages (D10, R10)
- Every check following committed revocation returns 401 for that session when Auth can verify it. Unavailable Auth or PostgreSQL, an open circuit, invalid service credential or malformed response means 503 `AUTH_UNAVAILABLE`. No protected data is returned. Introspection uses a 0.5 s HTTP timeout and no automatic retry.
- Auth records foreground activity in PostgreSQL at most once per minute under the session lock. Polling and refresh cannot extend idle time. Throttling may shorten the effective 15-minute window by up to one minute. The 12-hour cap never slides.
- Valkey holds a best-effort mirror and rate limits. Missing or stale keys never decide session status. Failed deletion queues `auth.pending_cache_invalidation` for cleanup. Replay is manual in the spike and has no bearing on access. Login uses a bounded local limiter during Valkey outages.

## 7. Global invalidation and Desktop ERP identity
| Event | Path | Result |
|---|---|---|
| Logout (this device) | Auth service | Session revoked (tested) |
| Logout all devices | Auth service | All sessions revoked (tested) |
| ERP password change (only the ERP changes passwords) | Connector detects the change and sends `credential_changed` with **no password or hash** → sync ingestion → Django `POST /internal/v1/identity/events` (idempotent by event ID) bumps `credential_epoch` → outbox → auth `revoke-all` (retried with backoff) | Old tokens rejected at once by Django's epoch; refresh refused; later delivery revokes sessions (tested, including auth service down) |
| User deactivated / deleted | Same path, plus `is_active=false` or soft delete | Login refused with the generic message (tested) |
| Permission or workspace change | PostgreSQL triggers bump `permission_epoch` on any grant change (that user) or organization-structure change (every member of that tenant), whatever wrote it (T06.1, migration `orgctx/0003`); responses carry `X-Permission-Epoch`; clients re-check `GET /api/v1/context` and refresh affected screens (F04, DG1 D6) | Next request uses new permissions with the same token (tested) |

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
| D10 | PostgreSQL check every time, Valkey mirror only, 503 if unknown | **Approved** |
| D11 | 5-minute access tokens | **Approved** |
| D12 | How login identifies the tenant. Usernames are NOT globally unique (#62): identity is (tenant, ERP user reference). **Sathvik's preference (#65): identify the organization at initial setup (workspace code, invitation link or QR, remembered on the device), then the existing username and password login.** Any option needs generic errors, rate limits keyed by tenant, username and source, and the token `tid` as routing input | **Recommended, Mama's final confirmation pending**; does not change the T04 mock, built as an isolated replaceable module in T05 |
| D13 | 12 h absolute, 15 min idle, 5 min access, 60 s JWKS, zero grace | Approved |
| D14 | Ed25519 with strict EdDSA validation and controlled algorithm migration | Approved |
| R6 | Two services in the login path | Health checks, restart policies, runbook (T32) |
| R7 | Introspection load on every request | Breaker + timeouts; measure in T32 |
| R8 | Reuse during parallel refresh | Corrected in spike. Single-flight required in T04 |
| R9 | Single VM: no HA | As in NFR-SLO |
| R10 | Stale cache after revoke | Corrected in spike. Measure dependency latency under load in T32 |
| R11 | Spike runs both services in one process; real network, containers and limits not yet exercised | T01 Compose + T32 load tests |

## 12. Evidence
Six permanent regression cases failed on the original implementation at `baa8681` (Django 6.1.4). They cover stale logout before replay, Auth outage with a warm cache, absolute and idle expiry with live cache entries, immediate second-client reuse and a simultaneous refresh race. See `test_resilience.py` and `test_sessions.py` under [the spike](../tests/spikes/auth-contract/). The client tests use a synthetic client. Real mobile storage and restart tests remain T04.

### Protected stock report latency (17 Dec 2026)
Local macOS, Python 3.13.16, PostgreSQL 17.11 and Valkey 9.2.2. Using the same synthetic clerk and warm session, discard 20 requests then time 200 sequential `env.api(access)` calls with `perf_counter`. All returned 200. Times in ms, inclusive p95.

| Django | Before median / p95 | After median / p95 | Median increase |
|---|---|---|---|
| 6.1.4 | 4.48 / 11.29 | 9.58 / 10.92 | 5.10 |
| 5.2.20 | 3.66 / 6.44 | 9.50 / 10.56 | 5.84 |

One run per configuration using in-process HTTP transports and a new Auth database connection per check. Tail variation in this sample does not establish an improvement. Measure network, lock contention and bounded pooling on target infrastructure before release. Preserve authoritative checks under load. [Current matrix](PROGRESS.md) covers both Django versions.

### Historical baseline
Mutation check: five deliberate breakages (no epoch check, no reuse revoke, polling counted as activity, header checks removed, permission check removed) each made at least one test fail. One mutation initially survived; a missing test (`typ` check) was added. CI workflow `auth-contract.yml` runs the same suite on both versions with PostgreSQL 17.11 and Valkey 9.2.2 containers: **72 passed on each version, normal and DeprecationWarning-as-error, on PR #3 (commit c4acd25)**.
