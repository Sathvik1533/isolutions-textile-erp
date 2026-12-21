# Shared Ecosystem Platform and one-account identity: architecture proposal

- **Status:** PROPOSED (documentation only). No migration, code or contract change is made by this document.
- **Decisions it answers:** OD-01 (central platform, approved direction) and OD-02 (one account across devices and products), in [OWNER-DECISIONS-AND-CONFLICT-MATRIX.md](OWNER-DECISIONS-AND-CONFLICT-MATRIX.md).
- **Constraints kept:**
  - Modular monolith, with no new microservice, Redis, queue, vector database or LangGraph.
  - FastAPI auth stays the only token issuer (ADR-37).
  - Database-per-tenant (#61, #62).
  - "A shared account does not mean a shared operational database."

## 1. What we are designing, in one paragraph

A customer business (a **tenant**) can buy any mix of the four products: Desktop ERP, Mobile App, Web ERP (which includes Web Reporting) and the public Website. A **person** should sign in once and see every product and company they are allowed to use, on any device, and their AI credits should be one pool across those products. The platform below provides five separate capabilities.
- **A. Identity:** who you are.
- **B. Sessions:** which devices are signed in.
- **C. Entitlements:** which products and features your business has paid for.
- **D. Business authorization:** what you may do inside a company's ERP data.
- **E. AI wallet:** how many AI credits your business has left.

Keeping these five apart is the main design rule. Most real security bugs in multi-product systems come from mixing them, for example treating "has a Web ERP subscription" as "may see the sales ledger".

## 2. What exists today, and the reuse decision per component

| Capability | What exists (evidence) | Decision | Why |
|---|---|---|---|
| A. Identity issuer | `services/auth`, the sole JWT issuer, RS256 with JWKS (`/internal/v1/jwks`), ADR-37 | **Reuse** | Already separate, tested, and the only issuer. Extracting it again would change nothing. |
| A. Identity directory | Core `IdentityUser`, `Membership`, `Tenant` with `credential_epoch` and `permission_epoch` (`services/core/core/identity/models.py`); control plane approved in #62(a) | **Reuse, then adapt** | Adapt by adding a person account above tenant users (section 4). |
| B. Device sessions | `auth.device_session` (sid, user, tenant, epoch, device label, last activity, revoked), `auth.refresh_token` (hashed, single-use), rotation with reuse detection, `logout`, `logout-all`, internal `revoke-all`; 15-minute idle and 12-hour absolute (`docs/AUTH-ARCHITECTURE.md:29–88`) | **Reuse, then extend** | Missing: "list my devices", "sign out one device", new-device notice, optional device cap (section 6). |
| C. Product entitlements | **Nothing.** No table, API or check. | **Build (small)** in the control plane | A new module in Core, not a new service (section 5). |
| D. Business authorization | Core `Grant`, `Membership`, `require_permission`, server-derived tenant and context, row-level security inside each tenant database (#61) | **Reuse unchanged** | Already deny-by-default and tested. |
| E. AI wallet and ledger | `core.billing` (PR #77, unmerged): append-only `CreditEntry`, `Reservation`, per-tenant advisory lock, reserve, commit, release and expiry, `GET /api/v1/billing/wallet` | **Reuse; keying and location are decisions (Q-W1, Q-W2)** | The model fits OD-04 (one free grant of 15, reserve 1 per task). It is keyed by tenant, which is correct only while one customer account owns exactly one tenant. |
| AI gateway | `services/ai-sync` FastAPI app exists; T20 is not started | **Adapt later** | Define a product-agnostic contract now (section 7); build each V1 AI feature after its own authorization (OD-16, OD-20). |
| Subscription and payments | Not built (T19 slice 2 is blocked on prices) | **Later** | Needs approved plans and prices. |
| Usage and revenue monitoring | Request IDs and JSON logs exist; dashboards do not (T32) | **Later** | Needs real usage. Build after the first paid tenant. |

**Recommendation on "is the Mobile backend the platform?"** Not as a declaration. The platform is a set of **contracts** (section 7) hosted today by three existing deployables: `auth` (A, B), `core` (C, D, E) and `ai-sync` (gateway). Each product backend calls those contracts over HTTPS with a token and never reads the platform's tables. If Web ERP later needs the platform to scale or deploy separately, the Core modules for C and E can be moved behind the same URLs without changing any client. This is "extract when needed", not "extract now".

### Q-P1: where the wallet lives (resolved for V1 by OD-13 and OD-14: tenant database, behind the API)

The owner rule (OD-04) puts the free 15 at the **central customer account**, shared across all products. The T19 ledger tables are in each **tenant database** today (`TENANT_APPS = ("orgctx", "billing")`). That is the same thing only if one customer account owns exactly one tenant (Q-W2). In V1 it does: one customer business = one tenant, and its several companies are org-context levels inside it.

- **Option 1 (recommended for V1, with the Q-W2 invariant):** keep them there.
  - This works because the tenant database belongs to the platform, not to Web ERP's or Desktop's operational data.
  - It is isolated per tenant with row-level security.
- **Option 2:** move the wallet to the control-plane database.
  - This is simpler for cross-tenant revenue reporting.
  - But one database then holds every tenant's money records, and the blast radius is larger.

Under both options, products reach the wallet only through the API. If a customer account may ever own two tenants, Option 2 becomes **required**, keyed by customer account, before that is allowed. Decide before Web ERP calls the wallet.

## 3. High-level design

```mermaid
flowchart LR
  subgraph Clients
    M[Mobile app]
    W[Web ERP browser]
    D[Desktop ERP + connector]
    S[Public Website]
  end
  subgraph Platform["Shared Ecosystem Platform (contracts)"]
    AUTH["auth service<br/>A identity issuer, B sessions"]
    CP["core control plane<br/>A directory, C entitlements"]
    BIZ["core tenant APIs<br/>D authorization, E wallet"]
    GW["ai-sync<br/>AI gateway (V1, contract first)"]
  end
  subgraph ProductData["Product operational data (separate)"]
    TDB[(Platform tenant DB<br/>reports, prefs, wallet)]
    WEBDB[(Web ERP cloud DB<br/>future)]
    SQL[(Desktop SQL Server<br/>on customer site)]
  end
  M --> AUTH
  W --> AUTH
  D -- signed connector assertion --> AUTH
  M --> BIZ
  W --> CP
  M --> CP
  BIZ --> TDB
  GW --> BIZ
  W -. future .-> WEBDB
  D --- SQL
  S -. lead forms only, no ERP access .-> CP
```

**Trust boundaries:**
- Clients are untrusted.
- Every platform call carries a short-lived access token, and the receiving service validates the issuer, the audience, the session and the epoch.
- Service-to-service calls use the existing service credential (`core/service_auth.py`).
- The Website never gets an ERP token (Identity spec §5: "Website lead accounts must not automatically gain ERP access").

**Failure isolation:**
- If `ai-sync` is down, ERP and reports keep working. AI shows "unavailable"; no credit is held, because a reservation is taken only after the gateway accepts the task.
- If `auth` is down, existing access tokens work until they expire (at most 10 minutes), new logins fail closed, and Desktop local work is unaffected.
- If Core is down, Mobile and Web ERP are down too (they share it in V1). Desktop local is unaffected. This is the single-VM pilot limit already recorded: no HA claim.

## 4. A. Central identity: adding a person account

**Today:**
- A login is (tenant, ERP user reference) (#62).
- The device first identifies the organisation, then the user types the ERP username and password (#65).
- One person working for two companies has two unrelated logins.

**Proposed model (additive; the current login keeps working):**

| Entity | Meaning | Key |
|---|---|---|
| `CustomerAccount` | The commercial customer: holds the free 15 credits, the wallet, subscriptions and entitlements. Admins are persons. In V1 it maps to exactly one tenant (Q-W2). | UUID; verified business identifiers (R-01 in the credits document) |
| `Person` | One human. Owns the "one login" experience. Has **no wallet of its own**; that would mean 15 free credits per login, which the owner rule forbids. | UUID; verified email and optional Google subject (#53) |
| `TenantUser` (today's `IdentityUser`) | That human's identity inside one customer business, mapped to the ERP user | (tenant, ERP user reference) |
| `PersonLink` | Proof that a person controls a tenant user | person, tenant user, `linked_at`, method, `linked_by` |
| `Membership`, `Grant` | Unchanged; what the tenant user may do | — |

**Rules:**
1. **Linking needs proof of both sides.** The person must be signed in, and must also pass the tenant login (or an admin must approve). Never link by matching a name or email alone (Identity §7). Every link and unlink is audited and the person is notified.
2. **Tokens stay tenant-scoped.** After a person signs in, they pick a company (or it is auto-selected when there is only one). The auth service then issues a token for that tenant user (`tid`, `sub` = tenant user). Switching company means a new token. One token never carries two tenants, so a cross-tenant bug needs two mistakes, not one.
3. **The person token is not an ERP token.** It may only list linked companies and entitled products, and request a tenant token. It cannot read ERP data.
4. **Phase it.** V1 Mobile keeps today's login. The person layer is needed when the same customer uses a second product (Web ERP), or when Google sign-in (#53) arrives, whichever is first.

## 5. C. Product entitlements and D. business authorization

**Entitlement module (control plane, new):**
- `Entitlement(tenant, product, feature, status, valid_from, valid_until, source_event)`.
  - Products: `mobile`, `web_erp`, `web_reporting` (a module of Web ERP, not a product), `desktop_cloud_connect`, `ai`.
  - Status: `active`, `grace` or `expired`.
- A `tenant.entitlement_epoch` integer increases on every change.

**How a request is checked (both must pass, in this order):**
1. **Entitlement:** does this tenant have an active entitlement for this product and feature? The check is server-side and cached for at most 60 seconds, keyed by `entitlement_epoch`. Failure returns `403 ENTITLEMENT_REQUIRED`, with no data.
2. **Authorization:** does this user have the permission for this company, branch, outlet and financial year (existing `require_permission`)? Failure returns `403` with the existing problem codes.

**AI tasks add three steps** (owner rule "Global AI Credits"): identity → product entitlement → feature entitlement → global wallet balance → usage limits and authorization. Each step is checked independently, and a failure at any step stops the task before a credit is held or a provider is called.

**Rules:**
- Entitlements are **not** put inside the JWT. A token lives up to 10 minutes; an expired subscription must stop working sooner than a token change would allow, and token size stays small. The epoch check gives near-instant effect without a database read on every request.
- Expiry never deletes data. An expired Mobile entitlement blocks the Mobile API; the customer's ERP data and saved reports stay intact. This matches the Commercial spec: "Do not delete prior results or customer data."

## 6. B. Multi-device sessions and security

| Threat | Control (existing ✓ / proposed ➕) |
|---|---|
| **Stolen access token** | ✓ 5–10 minute lifetime. ✓ Core checks session state and epochs on every request, so a revoked session stops at the next call, not at expiry. ✓ Single audience today. ➕ One audience per product (`isolutions-mobile`, `isolutions-web`, `isolutions-desktop-connector`), so a token stolen from one product cannot call another product's API. |
| **Stolen refresh token** | ✓ Stored hashed; single use; reuse revokes the whole device session and is audited (`docs/AUTH-ARCHITECTURE.md:67–68`). ✓ Mobile keeps it in the secure store. ➕ Web ERP: an httpOnly, Secure, SameSite=Strict cookie with CSRF protection; never in `localStorage`. |
| **Account sharing** | ➕ "Your devices" list showing name, last active and approximate place, so the owner sees an unknown device. ➕ A new-device sign-in notice to the person (in-app now; email when a mail channel is approved). ➕ An optional **concurrent-device cap per user**, set by plan (Q-I2). Blocking extra sessions is a commercial choice, so it is the owner's decision. |
| **Device revocation** | ✓ `logout` (this device), `logout-all`, internal `revoke-all` on password change, deactivation or role change (epochs). ➕ `DELETE /api/v1/auth/sessions/{sid}` to sign out one other device. |
| **Session expiry** | ✓ 15-minute idle on every platform (#09). ✓ 12-hour absolute lifetime. Desktop local sessions follow the Desktop's own rules. |
| **Cross-tenant access** | ✓ The tenant is derived on the server from the token, never from the client. ✓ Each tenant has its own database (#61), with forced row-level security inside it. ✓ Cross-tenant denial tests. ➕ Person tokens cannot read tenant data (section 4, rule 3). |
| **Linking takeover** | ➕ Proof of both sides, audit, and a notice to the person (section 4, rule 1). |

### 6.1 Real-world scenarios

"Exists" means it is implemented and tested in the auth service or Core today; it does not mean accepted for production.

| Scenario | Behaviour | Status |
|---|---|---|
| Signed in on Desktop and Mobile at once | Allowed; each device has its own session (reference contract line 253). Desktop-local sessions are the Desktop's own. A connected Desktop reaches the cloud through the connector's signed assertion. | Mobile: exists. Desktop connector: NOT STARTED |
| New device | Normal login creates a new session; ➕ new-device notice; ➕ visible in "Your devices" | Login exists; notice and list NOT STARTED |
| Password change | `credential_epoch` increments; every session of that user is revoked at its next request or refresh | Exists (epochs, `revoke-all`) |
| Lost device | Sign it out from another device (➕ `DELETE /auth/sessions/{sid}`); its refresh fails; at most one access-token lifetime remains, and Core's session check usually stops it on the next call | Revoke-all exists; single-device revoke NOT STARTED |
| Access token expires during a running AI task | The task continues server-side under a task-scoped credential; reading the result needs a fresh token (credits doc §3) | Design only |
| Refresh token stolen or replayed | Single-use; a reuse revokes the whole device session and is audited | Exists |
| Account suspended or deleted | Suspend: the user's state check fails, so all sessions stop and data is kept. Delete: soft-delete the identity; keep the ledger and audit (legal retention); anonymise personal fields after the retention period | Suspend exists through user state; delete NOT STARTED |
| Customer buys another product | The entitlement row is added and `entitlement_epoch` increments; the new product works at the next request, with no re-login | NOT STARTED |
| Several companies or branches | One tenant holds them; the user picks company, branch, outlet and financial year (existing `orgctx`); permissions are per level | Exists |
| Employee leaves | The admin deactivates the membership; the permission epoch increments and sessions for that tenant stop. The person's own login (if a person account exists) stays, without that company. The customer account and wallet are untouched, and past usage stays attributed | Membership deactivation exists; person layer NOT STARTED |
| Trying another tenant's data through a shared account | Impossible by construction: the token carries one `tid`; Core routes to that tenant's database; RLS is forced; a person token cannot read data | Exists (except the person token) |
| Accidental duplicate central accounts | Detected by verified identifiers and flagged to an admin; never auto-merged | NOT STARTED |
| Link or merge accounts | Proof of both sides plus admin approval; audited; paid credits summed; free credits not doubled (credits doc R-03) | NOT STARTED |

**MFA and recovery (recommendations):**
- MFA is optional in V1 for normal users and **required** for customer-account admins once billing goes live, using TOTP or passkeys.
- Recovery uses a verified email or phone plus an admin reset. Every recovery revokes all sessions.
- Rate limiting stays as today (`LoginRateLimiter`), per IP and per user.

## 7. API contracts (proposed; added to `packages/contracts` only when each slice is approved)

All errors use the existing problem+json format. All responses carry `Cache-Control: no-store`.

| Method and path | Owner | Auth | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET /api/v1/auth/sessions` | auth | access token | — | `200 {sessions:[{sid, device_label, created_at, last_activity_at, current}]}` (own sessions only) | 401 |
| `DELETE /api/v1/auth/sessions/{sid}` | auth | access token | — | `204` (only a session of the same user) | 401, 404 (also for another user's sid, so other users' sessions cannot be probed) |
| `POST /api/v1/auth/logout-all` | auth | refresh token | existing | `204` | existing |
| `GET /api/v1/account/entitlements` | core control plane | access token | — | `200 {tenant_id, entitlement_epoch, products:[{product, features[], status, valid_until}]}` | 401, 503 |
| `GET /api/v1/billing/wallet` | core | access token | existing (#77) | `200 {credits, reserved, available}` | 401, 503 |
| `POST /api/v1/ai/tasks` | ai-sync (contract only, OD-16; no implementation) | access token, header `Idempotency-Key` | `{action, input_ref}` | `202 {task_id, status}`; a repeated key returns the same task | 401, 403 `ENTITLEMENT_REQUIRED`, 402 `CREDITS_EXHAUSTED` (upgrade/top-up link), 429 |
| `GET /api/v1/ai/tasks/{task_id}` | ai-sync (contract only, OD-16) | access token | — | `200 {status, result?, charged}` | 401, 404 |
| `POST /internal/v1/billing/reservations` (reserve, commit, release) | core | service credential | `{tenant_id, task_id, credits:1}` | `200` | 409 conflict, 402 insufficient |

The person-account endpoints (`/api/v1/person/login`, `/api/v1/person/companies`, `/api/v1/person/token-exchange`) are deliberately left unspecified until rule 4 in section 4 triggers them.

## 8. Sequences

**Login on a new device, with an entitlement check:**

```mermaid
sequenceDiagram
  participant C as Client (Mobile)
  participant A as auth
  participant K as core
  C->>A: POST /auth/login {org, username, password, device_label}
  A->>K: verify credential, user state and epochs
  K-->>A: ok (tenant user, epochs)
  A->>A: create device_session + hashed refresh token
  A-->>C: access (aud=isolutions-mobile, tid, sid, cep) + refresh
  C->>K: GET /account/entitlements
  K-->>C: products: mobile active, ai active
  C->>K: GET /reports (Bearer access)
  K->>K: entitlement(mobile) then require_permission(report)
  K-->>C: 200 reports
```

**Signing out a stolen device from another device:**

```mermaid
sequenceDiagram
  participant P as Phone (owner)
  participant A as auth
  participant K as core
  participant T as Thief's device
  P->>A: GET /auth/sessions
  A-->>P: [phone (current), "unknown Android"]
  P->>A: DELETE /auth/sessions/{sid}
  A->>A: revoke session, audit, clear cache mirror
  T->>K: GET /reports (old access token)
  K->>A: session introspect (or cache)
  A-->>K: revoked
  K-->>T: 401 session revoked
  T->>A: POST /auth/refresh
  A-->>T: 401
```

**One AI task charged exactly once:**

```mermaid
sequenceDiagram
  participant C as Client
  participant G as ai-sync gateway
  participant K as core billing
  C->>G: POST /ai/tasks (Idempotency-Key k)
  G->>K: entitlement(ai) + reserve(task=k, credits=1)
  K-->>G: held (or 402 CREDITS_EXHAUSTED, before any provider call)
  G->>G: run model calls, retries and tools (any number)
  alt usable result
    G->>K: commit(task=k) in the same transaction that stores the result
    G-->>C: result, charged=1
  else failed or cancelled
    G->>K: release(task=k)
    G-->>C: failed, charged=0
  end
  C->>G: POST /ai/tasks (same key k, network retry)
  G-->>C: same task, no new charge
```

## 9. How this evolves without microservices

**Repository arrangement (OD-18):**
- The platform code is co-located in this repository **temporarily**.
- Before Web ERP starts, a separate proposal compares keeping it here with a dedicated Shared Platform repository, covering migration risk, CI/CD, ownership, dependencies and deployment.
- Nothing moves without approval.

1. **Now:** contracts only. Today's three deployables host them.
2. **When Web ERP starts:** add audiences per product, plus entitlements and the session list API. The Web ERP backend calls the platform over HTTPS.
3. **Only if load or release cadence demands it:** move the C and E modules of Core into their own deployable behind the same URLs. Moving them is easy because no product reads platform tables directly.

## 10. Tests required before any slice of this is called done

- Cross-tenant denial: a token for tenant A cannot read tenant B, including through the entitlement and wallet APIs.
- Audience: a Mobile token is rejected by the Web ERP API, and the reverse.
- Device revocation takes effect on the next request, not at token expiry.
- Refresh replay revokes the session (existing test kept).
- Entitlement expiry blocks the product API within 60 seconds and deletes no data.
- Linking: no link without proof of both sides. Attempts are audited and rate-limited.
- Another user's `sid` returns 404 on DELETE.
- Concurrent reservations never overspend (existing T19 race test kept).

## 11. Questions for the owner

- **Q-P1:** wallet location (section 2). Recommendation: the tenant database, behind the API.
- **Q-I1:** answered by the owner: the free 15 belong to the central customer account. Still open: Q-W1, whether employees share the pool or get allocations (see AI-CREDITS-RECONCILIATION.md §5).
- **Q-I2:** limit how many devices one user can be signed in on at the same time? Recommendation: no cap in V1, but show the device list and a new-device notice. Revisit per plan.
- **Q-I3:** when should the person account start: with Web ERP or with Google sign-in, whichever comes first? Recommendation: yes, whichever is first.
