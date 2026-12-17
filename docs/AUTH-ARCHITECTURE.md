# Authentication architecture and identity/session contract (ADR-37)
Status: **direction approved by Sathvik (17 Dec 2026); design details below are PROPOSED** until reviewed. T00.2 stays open until then. Nothing here is implemented yet; it is verified by the auth-contract spike (planned, replaces `tests/spikes/django-compat` auth tests) and built in T01/T04–T06.

This is the single authoritative contract for identity, tokens and sessions. If another document disagrees, this one wins for authentication; open a decision instead of working around it.

## 1. Who owns what
| Concern | Owner | Not allowed |
|---|---|---|
| Login, credential verification (through the ERP verifier), token issuance, refresh rotation and reuse detection, per-device sessions, revocation, 15-minute idle logout, global invalidation, auth rate limiting, auth audit | **Auth service (FastAPI)** | Django issuing or refreshing tokens; a second issuer anywhere |
| User directory (identity projection of ERP users), tenant membership, active/deleted state, credential epoch, RBAC, object-level permissions, tenant isolation (RLS), admin, business validation, transactions, business audit | **Django + DRF** | Auth service deciding permissions or writing Django tables |
| Passwords | **Desktop ERP only** (SECURITY.md) | Storing, logging or replicating passwords or hashes in the cloud |
| Hot session state (idle timer, revoked flag) | Auth service writes; Django reads | Django writing session keys except the throttled activity touch (§6) |

Rules that follow from the table:
- **One user directory** (Django). The auth service stores only `user_id` references, never a copy of the user profile.
- **One issuer** (auth service). Django **verifies** tokens with the public key; it never signs.
- **No cross-service Python imports** and no cross-service table writes. Services talk through versioned HTTP contracts (`/internal/v1/...`) authenticated with service credentials, and through Valkey keys documented in §6.

### Service placement (decision D9, recommendation)
The auth service is a **separate FastAPI deployable `services/auth`** (own `pyproject.toml`, `poetry.lock`, virtual environment, tests, database schema `auth` and DB role), not a module inside `services/ai-sync`. Reason: AI outages, quota exhaustion or heavy AI load must never stop sign-in. A separate process with its own resource limits gives that isolation on the same VM at almost no cost. Alternative B (a module in `ai-sync` with a separate process pool) is cheaper to scaffold but couples release and dependency upgrades of auth to AI.

## 2. Tokens
| Token | Format | Lifetime | Verified by | Stored |
|---|---|---|---|---|
| Access token | JWT, **EdDSA (Ed25519)**, header `typ: at+jwt`, `kid` | **5 minutes** (D11) | Django (public key), auth service | Client memory / OS secure storage |
| Refresh token | **Opaque** 256-bit random string, not a JWT | Rolling with session; absolute cap to be approved | Auth service only | Only its SHA-256 hash in `auth.refresh_token` |

Access-token claims (all required; Django rejects a token missing any):
`iss` = `isolutions-auth` (environment-specific value in config) · `aud` = `isolutions-core` (Django) or `isolutions-ai` (AI service), one audience per token · `sub` = cloud user UUID · `tid` = tenant UUID · `sid` = device session UUID · `cep` = credential epoch · `pep` = permission epoch (hint only) · `iat`, `nbf`, `exp`, `jti`.

No roles or permissions are put in the token. Django evaluates permissions live from its own tables, so a permission change takes effect on the next request without waiting for the token to expire.

Why opaque refresh tokens: only the auth service ever reads them, so a signature adds nothing; an opaque token can be revoked by deleting one row, and a stolen copy is useless to Django.

### Signing keys and rotation
- The private key lives only in the auth service's secret store (environment/secret manager, never the repo or DB). Django holds only public keys.
- Django loads the public keys from the auth service's internal JWKS endpoint (`GET /internal/v1/jwks`), caches them, and accepts only `alg = EdDSA` and known `kid` values (prevents algorithm-confusion attacks).
- **Planned rotation:** publish the new key in JWKS → wait at least JWKS cache time + 5 minutes → start signing with it → remove the old key after the last access token signed with it has expired (≥ 5 minutes + leeway). No user is logged out.
- **Emergency rotation (key leak):** remove the leaked `kid` immediately. Every access token signed with it fails at Django; clients refresh (refresh tokens are opaque and unaffected) and get tokens under the new key. Users stay signed in unless their session is also revoked.
- Clock leeway: 30 seconds on `exp`/`nbf`.

## 3. Login flow
```
Client ──POST /api/v1/auth/login {username, password, device}──▶ Auth service
  1. rate-limit check (Valkey): per username+IP, per IP, per tenant ──▶ 429 AUTH_RATE_LIMITED
  2. ERP verifier via connector relay (bounded timeout, circuit breaker; mock in dev)
        unavailable ──▶ 503 AUTH_VERIFIER_UNAVAILABLE
        wrong credentials ──▶ 401 AUTH_INVALID_CREDENTIALS
  3. POST /internal/v1/identity/resolve {erp_user_ref, site} ──▶ Django
        unknown / inactive / deleted / no membership ──▶ 401 AUTH_INVALID_CREDENTIALS (same response as wrong password)
        returns {user_id, tenant_id, credential_epoch, permission_epoch}
  4. create device session (Postgres auth.device_session) + Valkey sess key (TTL 900 s)
  5. issue access JWT + opaque refresh (new refresh family); write auth audit event
Client ◀── {access, refresh, expires_in}
```
Step 3 returns the same 401 for "no such user" and "wrong password", so nobody can learn which usernames exist (account enumeration). The audit log records the real reason for administrators.

## 4. Refresh, rotation, reuse and concurrent refresh
- Every refresh issues a new refresh token and marks the old one used (rotation).
- **Reuse detection:** presenting an already-used refresh token outside the grace window revokes the whole refresh family and the device session (a stolen token was probably used), returns 401 `AUTH_SESSION_ENDED`, and writes a security audit event.
- **Concurrent refresh:** a phone that resumes from background often sends two refresh calls at once with the same token. Within a **10-second grace window**, if the successor token has not been used yet, the auth service returns the same successor pair instead of treating it as theft. The token row is locked (`SELECT … FOR UPDATE`) so only one successor is ever created. Clients also run a single-flight refresh (one refresh in flight at a time).
- Refresh is **not user activity**: it checks that the Valkey session key still exists but never extends it (SECURITY.md: background refresh is not activity).
- Refresh re-checks with Django that the user is still active and the credential epoch matches; deleted or inactive users get 401, never 500.

## 5. Django verification of every request
DRF authentication class in `services/core` (sketch; the real code comes in T04):
```python
class AuthServiceJWTAuthentication(BaseAuthentication):
    def authenticate(self, request):
        raw = bearer_token(request)                  # None -> anonymous -> 401 by permission class
        if raw is None:
            return None
        try:
            claims = jwt.decode(
                raw, key=public_key_for(raw),          # by kid from cached JWKS; unknown kid -> error
                algorithms=["EdDSA"], audience="isolutions-core", issuer=settings.AUTH_ISSUER,
                leeway=30, options={"require": REQUIRED_CLAIMS, "strict_aud": True},
            )
        except jwt.PyJWTError:
            raise AuthError("AUTH_TOKEN_INVALID")      # one generic 401, details only in logs
        session = session_store.check(claims["sid"], claims["sub"], claims["cep"])  # §6, fails closed
        user = identity.active_user(claims["sub"], claims["tid"])                   # Django's own tables
        if user is None or user.credential_epoch != claims["cep"]:
            raise AuthError("AUTH_SESSION_ENDED")
        session_store.touch_if_due(claims["sid"])      # throttled activity write (§6)
        return user, claims
```
Two independent checks close the revocation gap: the session store (auth-owned state) and Django's own `credential_epoch` (Django-owned state). If the auth service's revoke-all call is delayed, Django still rejects old tokens because the epoch already changed.

**Direct Django access:** every Django endpoint except health checks requires this authentication class (deny by default). Calls without a token, with a forged/expired/wrong-audience/wrong-issuer/`alg=none`/HS256 token, or with a token for another tenant are rejected with 401 (or 403 for an authenticated user lacking permission).

## 6. Session state, the 15-minute idle rule and activity-write optimization
- Valkey key `auth:sess:{sid}` → `{uid, tid, cep}` with **TTL 900 s**. Key expiry *is* the idle logout. Revocation deletes the key (and marks the durable row).
- The session Valkey instance uses `maxmemory-policy noeviction` and AOF persistence, so sessions are never evicted to make room for cache entries. It is **separate from the cache instance** (cache may evict).
- **Activity touch (throttled):** Django resets the TTL to 900 s only if the remaining TTL is below 840 s, so at most one write per session per minute instead of one per request. Effect: logout can happen up to 60 s *earlier* than exactly 15 minutes after the last request, never later, so the 15-minute rule is not weakened.
- Endpoints marked as background (polling, prefetch) do not touch.
- The auth service copies `last_seen` to Postgres in batches (every ~5 minutes) for the device list and audit; no per-request database write.

**Outage behaviour (decision D10, recommendation):** if Valkey is unreachable, Django asks the auth service's introspection endpoint (`POST /internal/v1/sessions/introspect`, which reads Postgres), behind a circuit breaker and a 30-second in-process cache. If both are unavailable, protected endpoints return **503 `AUTH_UNAVAILABLE`**. They never fall back to "signature only", because that would ignore revocations.

## 7. Global invalidation and Desktop ERP identity
| Event | Source | Path | Result |
|---|---|---|---|
| Current-device logout | User | Auth service | That session's key and refresh family revoked |
| Logout all devices | User/admin | Auth service | All sessions of the user revoked |
| Password changed in the ERP (only the ERP can change passwords) | Desktop ERP | Connector detects the change (Change Tracking on the user record) and sends a `user.credential_changed` event with **no password or hash** → ingestion → Django `identity` update (bumps `credential_epoch`) → outbox → auth service `revoke-all` | All sessions end; Django rejects old tokens at once via the epoch |
| User deactivated / deleted (ERP or admin) | ERP or Django admin | Same path; Django sets inactive/soft-deleted and bumps the epoch | Same |
| Permission or workspace change | Django | Django bumps `permission_epoch`; live event tells clients to refresh affected screens (F04) | Next request is authorized against new permissions; no logout needed |

Outbox delivery is idempotent (event ID), retried with exponential backoff and jitter. Revocation is never promised to be instant for a disconnected device (SECURITY.md).

Desktop ERP applications calling cloud APIs as a **user** use the same login and tokens (`aud=isolutions-core`). The **connector** (machine) uses a separate site credential and a token with `aud=isolutions-sync`, never a user token.

## 8. API error contract (all services)
Media type `application/problem+json` (RFC 9457) with stable extension fields:
```json
{
  "type": "https://errors.isolutions.example/auth/session-ended",
  "title": "Session ended",
  "status": 401,
  "code": "AUTH_SESSION_ENDED",
  "detail": "Your session has ended. Please sign in again.",
  "request_id": "01JF4ZQ8M3V6R2T9K0YH7B5C1D",
  "retryable": false
}
```
The server sends the `X-Request-ID` header on every response and puts the same ID in its logs. `detail` is a safe English fallback. **Clients show their own translated, actionable message chosen by `code`** (never the raw response), and show `request_id` in a "copy support code" control. Stack traces, SQL, internal hostnames and the real reason for an auth failure never appear in responses.

| Status | Code (examples) | Client message (fallback) | Client action |
|---|---|---|---|
| 401 | `AUTH_INVALID_CREDENTIALS` | Username or password is incorrect. | Stay on sign-in |
| 401 | `AUTH_SESSION_ENDED`, `AUTH_SESSION_EXPIRED`, `AUTH_TOKEN_INVALID` | Your session has ended. Please sign in again. | Clear tokens, go to sign-in |
| 403 | `PERMISSION_DENIED`, `WORKSPACE_ACCESS_REMOVED` | You don't have access to this. Contact your administrator. | Close affected tab (F04) |
| 429 | `AUTH_RATE_LIMITED`, `RATE_LIMITED` | Too many attempts. Try again in N minutes. | Disable button until `Retry-After` |
| 503 | `AUTH_VERIFIER_UNAVAILABLE`, `AUTH_UNAVAILABLE`, `SERVICE_UNAVAILABLE`, `AI_UNAVAILABLE` | Sign-in (or this feature) is temporarily unavailable. Try again shortly. | Retry with backoff; deterministic features stay usable |
| 500 | `INTERNAL_ERROR` | Something went wrong on our side. Please try again. Support code: … | Offer retry and support code |

Inactive, deleted and unknown users all get `AUTH_INVALID_CREDENTIALS` at login and `AUTH_SESSION_ENDED` afterwards (no enumeration). A deleted or inactive user must never produce HTTP 500: unexpected exceptions in the auth path are converted to 401/503, and only genuine faults elsewhere produce 500.

## 9. Resilience patterns used by auth
- Rate limiting: Valkey counters (sliding window) per username+IP, per IP and per tenant; progressive delay; 429 with `Retry-After`.
- ERP verifier and Django internal calls: timeout, retry only idempotent reads, exponential backoff with full jitter, circuit breaker (open after repeated failures, half-open probe).
- Structured JSON logs with `request_id`, `tenant_id`, `user_id`, `sid` and event; never passwords, tokens or token hashes.
- AI isolation: AI work runs in `services/ai-sync` with its own queue, bounded concurrency (semaphore per tenant and global), its own CPU/memory limits and timeouts. Auth, reporting and every deterministic feature have no runtime dependency on AI; AI failures return `AI_UNAVAILABLE` only for AI features.

## 10. Acceptance tests (carried into T01/T04–T06/T13/T32)
See [TASKS.md](TASKS.md) "Auth architecture acceptance" rows. The PR #3 regression cases (deleted user → 401 not 500; inactive user cannot refresh) are carried over as auth-contract tests.

## 11. Open decisions and risks
| ID | Item | Recommendation |
|---|---|---|
| D9 | Auth placement | Separate `services/auth` |
| D10 | Valkey outage | Introspection fallback, else 503; never signature-only |
| D11 | Access-token lifetime | 5 minutes |
| D12 | How login identifies the tenant (company code field vs globally unique username) | Ask Mama; does not block the spike (mock verifier) |
| R6 | Two services in the login path: auth outage = no new logins, Django outage = no identity resolve | Health checks, separate restarts, runbook; measured in T32 |
| R7 | Session Valkey becomes critical | noeviction + AOF, introspection fallback, alert on memory |
| R8 | Refresh grace window could replay a stolen token for ≤10 s | Only returns the *same* successor; family revoked on any later reuse |
| R9 | Single VM pilot: one host failure stops everything (no HA claim) | As already documented in NFR-SLO |
