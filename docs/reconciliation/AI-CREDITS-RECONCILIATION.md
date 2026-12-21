# AI credits: authoritative policy, task lifecycle and wallet design

- **Status:** PROPOSED (documentation only).
  - **Owner-approved (Sathvik, 21 Dec 2026):** the rule in §1; wallet ownership Q-W1 (W-3); one customer account = one tenant for V1 (Q-W2); partial results Q-L4 (conditional, §4).
  - **Still open:** Q-L1, Q-L2, Q-L3, Q-L5, Q-L6 and R-01 to R-12. This document recommends but does not decide them.
  - **No implementation is authorized** by this document: the credit ledger, the gateway and credit consumption all need separate authorization.
- **Supersedes, once approved in the decisions PR:**
  - `docs/DECISIONS.md` #08: "20 trial" and weighted plans;
  - `docs/BILLING.md` lines 5, 10 and 14: 20-credit trial, 1/2/3 weights, "~10–12 mixed tasks";
  - the v3.6 wording "15 completed eligible tasks";
  - the earlier recommendation in this folder that the allowance be "per tenant".
- **Not changed:** no AI feature is built yet. AI is V1 (OD-20); this is the policy the wallet must enforce for every V1 AI feature.

## 1. The rule (owner-approved, authoritative)

1. **15 AI credits in total, one time only, per eligible central customer account.**
   - The 15 are shared across Desktop ERP, Mobile App, Web ERP and the Standalone Website, and across every device and login.
   - They are not 15 per application, per device, per installation, per login or per repository. They never renew automatically.
2. **One eligible, successfully completed user task = one credit,** whatever happens inside it: model calls, agent steps, tool calls, retries or provider changes.
3. **Failed tasks, and tasks cancelled before success, cost nothing.** A duplicate request never charges twice.
4. **At zero:** new eligible AI work is blocked **before any provider call**, unless the account has a paid entitlement or purchased credits. Earlier results and all non-AI ERP functions stay available, under normal permissions and retention.
5. **One authoritative balance on the server.** No application keeps a counter that can grant credits.
6. **A credit is a commercial unit.** It is not a token count, a request or a rupee value.

**Example (one account):**

| Step | Product | Completed tasks | Global remaining |
|---|---|---:|---:|
| 1 | Desktop ERP (connected mode) | 2 | 13 |
| 2 | Mobile App | 6 | 7 |
| 3 | Web ERP | 5 | 2 |
| 4 | Standalone Website (signed-in customer, only if approved, §8) | 2 | 0 |
| 5 | Any product, any device | blocked: "Free AI credits used. Upgrade or buy credits." | 0 |

If all 15 were spent on Desktop, Mobile shows 0 at the next balance read (the server is the only source).

## 2. Separate the five things that are often mixed up

| # | Concept | Answers | Owner component | Example |
|---|---|---|---|---|
| 1 | Product entitlement | May this business use Web ERP at all? | Entitlement module (control plane) | `web_erp: active` |
| 2 | AI feature entitlement | May it use "AI report analyst"? | Entitlement module | `ai.report_analyst: active` |
| 3 | Credit balance | Is there a credit left to pay for this task? | Wallet and ledger | `available: 2` |
| 4 | Provider cost and internal usage | What did it cost us? | Usage meter (internal only) | 3 model calls, 4,100 tokens, ₹0.41 |
| 5 | Billing and payment records | What did the customer buy and pay? | Subscription and payment records (T19 slice 2) | Top-up invoice |

**Mandatory check order before any AI task** (owner rule "Global AI Credits", 21 Dec 2026, in `AGENTS.md`), each checked independently on the server:
1. Central customer identity (valid session, active account).
2. Product entitlement (the product the request came from).
3. Feature entitlement (the AI feature).
4. Available global wallet balance (reserve 1 credit under the wallet lock).
5. Usage limits and authorization rules (per-user and per-account caps, RBAC permission for the data the task reads).

Only then does the task run, and item 4 of the table above (provider cost) is recorded. The customer never sees provider cost. Billing records (item 5 of the table) only ever **add** credits, through grants; they never spend them.

Shared credits never unlock a product or feature that was not bought: a customer with credits but no Mobile entitlement is refused at step 2, before the wallet is touched.

## 3. Task lifecycle and settlement rules

**States:**
- `CREATED` → `RESERVED` → `RUNNING` → `SUCCEEDED` (credit **committed**);
- or → `FAILED`, `CANCELLED` or `EXPIRED` (credit **released**).

`DUPLICATE` is not a state. A repeated `Idempotency-Key` returns the original task.

**Safety rule that makes everything else simple: commit before deliver.**
- The charge is written in the **same database transaction** that stores the result and marks the task `SUCCEEDED`.
- There is never a delivered result without a charge, and never a charge without a stored result.

| Case | What happens | Credits | Recommendation status |
|---|---|---:|---|
| Success | Usable result stored, task `SUCCEEDED`, reservation committed in the same transaction | 1 | Approved rule |
| Failure (provider error, tool error, output fails validation after retries) | Task `FAILED`, reservation released, provider cost recorded as *failed-task cost* | 0 | Approved rule |
| User cancels **before** the result is committed | Gateway stops at the next checkpoint; released | 0 | Approved rule |
| User cancels **after** the result is committed | Result already exists and is shown in task history | 1 | Recommended (Q-L1) |
| Provider timeout | Internal retry or fallback within the task's budget. If it still fails: `FAILED`, released | 0 | Approved rule |
| Internal retries and extra model calls | Part of the same task; no extra credit. Bounded by a **per-task cost cap** (max calls, tokens, seconds). Over the cap: `FAILED`, released, cost logged | 0 extra | Recommended (cap values: Q-L2) |
| Provider switching (fallback model) | Same task, same single credit; each provider's cost recorded separately | 1 if success | Recommended |
| Duplicate request (same idempotency key, e.g. network retry, double tap) | Returns the existing task; no new reservation (already enforced by T19: same task id returns the existing hold) | 0 extra | Approved rule |
| Same question asked again on purpose (new key) | A new task. Charged again if it completes | 1 | Recommended; the UI shows the earlier answer first to avoid waste |
| App disconnects during execution | The task is server-owned and continues | — | Recommended (Q-L3) |
| Task completes after the client disconnected | Committed and stored; appears in task history with an in-app notice on next open | 1 | Recommended (Q-L3) |
| Access token expires while the task runs | Authorization was checked at submission; execution continues under a task-scoped service credential. Reading the result later needs a fresh token | 1 if success | Recommended |
| Session revoked, user deactivated, or permission removed mid-task | Cancelled at the next checkpoint and released. A removed user must not receive new data | 0 | Recommended (security first) |
| Worker crash or stuck task | Hold expires (15 minutes, T19 `release_expired`). Nothing was committed, so nothing was delivered | 0 | Implemented in #77 (IMPLEMENTED — TESTED, not merged) |
| Partial completion | See §4 | — | Conditionally approved (Q-L4) |

**Last-credit race (two devices, one credit left):**
- Every reserve for the same wallet takes the same database lock (`pg_advisory_xact_lock` per wallet in `core/billing/ledger.py`).
- Under that lock it checks `available = credits − reserved ≥ 1`. The first request holds the credit; the second gets `402 CREDITS_EXHAUSTED` before any provider call.
- #77 contains a deterministic two-thread test of exactly this (`tests/test_billing.py`, barrier race). Status: IMPLEMENTED — TESTED, in an unmerged PR.

### 3.1 The six open settlement questions, one by one

Q-L4 is decided (below). It does **not** decide the other five.

| ID | Question | Owner position so far | Recommendation | Status |
|---|---|---|---|---|
| Q-L1 | User cancels **after** the result is committed | Owner rule covers only "cancelled **before** successful completion: no charge" | Charge 1 credit: the result exists and stays in task history | Open |
| Q-L2 | Per-task cost cap values (max model calls, tokens, seconds) | Not addressed | Set per action type from measured cost during the gateway contract work (T20, contract only); no numbers invented now | Open |
| Q-L3 | Client disconnects; the task finishes afterwards | Not addressed | Task continues server-side; charged 1 only if the result is usable; shown in task history with an in-app notice | Open |
| Q-L4 | Partial results | **Conditionally approved** (§4) | — | Decided (conditional) |
| Q-L5 | Honest abstention ("cannot answer from your data") | Owner rule: "incomplete or unusable results: no charge" | Classify abstention as **not usable**, so 0 credits. Needs the owner to confirm that classification | Open (likely covered) |
| Q-L6 | A very heavy action counting as N tasks | Owner rule: one completed task = one credit "irrespective of the application"; silent on size | Do **not** introduce N-task pricing in V1; control heavy actions with per-task caps (Q-L2). Revisit only with measured cost and an explicit owner decision | Open |

## 4. Partial completion (owner decision Q-L4: conditionally approved, 21 Dec 2026)

**Owner decision:**
- Charge one credit only when the task produces a completed, **objectively usable** result.
- Failed, cancelled-before-success, incomplete or unusable results cost nothing. Duplicates never double-charge.
- A partial but usable result is charged **only** where a documented, objective usability criterion exists for that task type.
- **No partial-result settlement may be implemented** until those criteria are documented and reviewed.

**Consequence:** until a task type has a reviewed criterion, the safe implementation is "partial = not charged". The options below are kept as the history of the analysis. The approved rule matches P-A, restricted to task types with a reviewed criterion.

Each future AI task type needs one documented acceptance row, in this form:

| Task type | Usable when (objective, testable) | Not usable when | Test |
|---|---|---|---|
| *(example only, not approved)* Invoice draft extraction | Schema validation passes and required fields (party, date, total) are present | Validation fails or a required field is missing | Golden-file tests |

No real task type is listed yet, because the V1 AI feature list is still being selected (OD-20, AI V1 strategy draft).

### Options considered

"Partial" means the task produced *something*, but not everything asked. Examples: 8 of 10 invoice fields extracted; a report explanation that covers two of three periods.

| Option | Rule | For | Against |
|---|---|---|---|
| **P-A (recommended)** | Each action type has a written **"usable" test** (e.g. invoice draft passes schema validation and the user can edit it; an explanation cites verified numbers). Usable → 1 credit. Not usable → 0, and the partial output is shown as "incomplete, not charged". | Predictable, testable, matches "completed task" | Each action needs its usable test written and approved |
| P-B | Charge only if the user accepts the partial result ("Use this result") | User feels in control | An extra tap; a user can view value and decline |
| P-C | Never charge partial results | Most generous | Abuse: users can stop just before completion |
| P-D | Charge whenever any output is shown | Simplest | Unfair; conflicts with "completed task" |

**Related rule, Q-L5: an honest "I can't answer that from your data" (abstention).** Recommendation: **0 credits** in V1, because it builds trust. Review it once real usage shows the cost.

## 5. Wallet ownership: individual, company or allocated (owner decision Q-W1)

**Owner decision (Q-W1, 21 Dec 2026): W-3 approved.**
- One authoritative shared AI-credit wallet per eligible central customer/company account.
- All employees of that account share it. Each employee signs in with their own identity; usage is attributed to them and charged to the company wallet.
- Employees never receive their own 15 credits.
- Future per-employee limits and admin controls are allowed.
- Wallet ownership, employee attribution and product/feature attribution are recorded **separately**.

The comparison below is kept as the analysis behind that decision.

Terms:
- **Central customer account:** the commercial account that signs up, holds the free grant and buys credits.
- **Person:** a human who logs in.
- **Company:** an ERP company. In this repository a tenant holds one or more companies, branches, outlets and financial years (`core/orgctx`).

| Question | W-1 Individual person wallet | W-2 Company/tenant wallet | W-3 Customer-account wallet, optional allocations (**recommended**) |
|---|---|---|---|
| Who gets the free 15? | Every person | Every company | The customer account, once |
| Many employees | Each has their own balance; the owner cannot pool | All share; no per-person control | All share the pool; the admin *may* set per-employee or per-company caps |
| Many companies under one owner | Credits follow the person, not the business | 15 free per company, which **breaks the global rule** unless one account = one tenant | One pool across all companies; usage attributed per company |
| Employee leaves | Their credits leave with them, or are stranded | No effect | No effect; their past usage stays attributed in the ledger |
| Account linking or merge | Merging persons merges wallets (complex) | Not affected | Merge = combine paid balances; the free grant is **not** doubled (§6) |
| Ownership transfer | n/a | Wallet moves with the company | The account (and its wallet) changes owner by an audited admin process |
| Subscription change | Per person: messy | Per company | Per account: one bill |
| Billing and audit | Many small wallets | One per company | One wallet; each charge records product, feature, company, user and device |
| Abuse of the free tier | Highest (create users) | High (create companies) | Lowest (one grant per verified account) |

**Chosen: W-3 (approved), with allocations off in V1.**
- In V1 W-3 behaves as one shared pool for the whole customer.
- Per-employee daily limits and per-company caps can be switched on later by the admin without a data migration, because every ledger entry already carries the attribution fields.

**What this means for the code already written (#77, unmerged):**
- T19 keys the wallet by **tenant** and stores it in the tenant database.
- That is identical to W-3 **if and only if one customer account owns exactly one tenant**, which is true in V1: one customer business = one tenant, and its several companies are org-context levels inside it.
- **Recommendation (Q-W2):** record "one customer account ↔ one tenant" as an explicit V1 invariant.
- If a customer may ever own two tenants, the wallet must move to the control-plane database, keyed by customer account, before that is allowed. The API (`/api/v1/billing/wallet`) does not change, only where the rows live.
- **Gap in #77:** ledger entries carry `user_id` on reservations, but there are no `product`, `feature`, `company` or `device` attribution fields. Add them when the gateway is built; that is additive.

### 5.1 Can PR #77's tenant wallet stand for the customer-account wallet? (Q-W2 verification)

The evidence is PR #77 at head `9514a7f`, file `services/core/core/billing/models.py`.

| Check | Evidence | Result |
|---|---|---|
| One wallet per customer account | `CreditEntry.tenant` and `Reservation.tenant` key everything by tenant. Each tenant has its own database (#61). Under the approved V1 rule, one customer account = one tenant | **Yes**, for V1 |
| All employees share it | Every reserve and charge for a tenant uses the same per-tenant lock and balance; no per-user balance exists | **Yes** |
| Free 15 granted once | `UniqueConstraint(tenant, kind, reference)` named `credit_entry_once`. A second `trial` grant with the same reference is refused, and replaying it with a different amount raises an error (tested) | **Yes, inside one tenant.** See risk 1 |
| Employee attribution | `Reservation.user_id` (required); the charge's `reference` = task id, so who spent a credit is found by joining charge → reservation | **Partly**: present but indirect. Recommend `user_id` on the charge row too |
| Product and feature attribution | No such columns | **Missing**; mandatory under the owner rule. An additive migration when the gateway is implemented |
| Company inside the tenant (orgctx company) | No column | **Missing**; add with product and feature |

**Risks and future migration:**
1. **Free grant bound to the tenant, not the account.** If a customer's tenant were deleted and re-created, the new tenant could receive another 15. Fix: decide eligibility in the control plane (registry: one free grant per customer account, recorded there), and have the tenant ledger only receive that grant. Needed before self-signup exists.
2. **Future multi-tenant ownership** (one customer account owning two tenants) breaks "one wallet = one tenant". Migration path:
   - create an account-level ledger in the control plane;
   - move each tenant's balance as one opening `adjustment` entry with a reference to the old ledger;
   - keep old entries read-only for audit;
   - switch the wallet API to the account key.

   The API stays the same for clients. This must happen **before** multi-tenant accounts are allowed. It is not V1 scope (OD-14).
3. **No implementation now:** these are documented changes; the credit ledger is not to be modified without authorization.

## 6. Other rules needed (recommended defaults; each is an owner decision)

| ID | Topic | Recommended default |
|---|---|---|
| R-01 | Eligibility for the free 15 | One grant per verified customer account (verified email or phone, plus a business identifier such as GSTIN where available). The grant is created by the server with the idempotent reference `free:<account>`. T19's `grant` already refuses a second grant with the same reference. The grant is created **only** when the customer account becomes eligible, never by buying, installing or entitling another product, registering a device, or first use of another product (owner rule, 21 Dec 2026). |
| R-02 | Duplicate accounts | Detected by verified identifiers; flagged for an admin. Never auto-merged (Identity spec §7). |
| R-03 | Account merge | Paid credits are summed with an audit entry. **Free credits are not doubled:** the merged account keeps at most the unused part of one free grant. Consumption history is kept for both. |
| R-04 | Multiple company associations | One pool (W-3); charges attributed per company. |
| R-05 | Paid credit ownership | Owned by the customer account, never by an employee. |
| R-06 | Subscription cancellation | Purchased top-up credits remain usable until they expire. The plan's included monthly allowance stops at the period end. Data stays. |
| R-07 | Expiry and carry-forward | Free: no expiry (one-time). Plan allowance: expires at period end, no carry-forward. Top-ups: 12 months. Spend order: soonest-expiring first. Legal and tax review is required. |
| R-08 | Refunds and disputes | Refund only unused purchased credits. A disputed payment freezes the credits it bought. Every reversal is an `adjustment` ledger entry; nothing is deleted. |
| R-09 | Enterprise commitments | A committed monthly grant (`plan` kind) plus agreed overage. Priced per contract. |
| R-10 | Credit transfers | Not allowed between customer accounts in V1. |
| R-11 | Employee restrictions | Admin can disable AI for a user (an AI permission in RBAC). Per-user daily limits come later (W-3 allocations). |
| R-12 | Action classes | Every eligible action costs exactly 1 credit in V1 (owner rule). If a future action is much more expensive (e.g. a 30-page document), the owner may approve it as "N tasks", shown to the user **before** it starts (Q-L6). The existing weights in BILLING.md are retired. |

## 7. Wallet and ledger design (what exists and what is missing)

| Requirement | #77 today (IMPLEMENTED — TESTED, PR open, not merged) | Missing |
|---|---|---|
| Global balance | `{credits, reserved, available}` per tenant | Account-level keying (only needed if account ≠ tenant, §5) |
| Idempotency | `grant` by reference; `reserve` by task id; the charge reference is the task id | Gateway `Idempotency-Key` → task id mapping (T20) |
| Atomic, concurrency-safe | Advisory lock per wallet; 23 tests; 23/23 mutations caught | — |
| Reservation and settlement | reserve, commit, release, `release_expired` (15 min) | Commit-with-result in one transaction (T20) |
| Audit history | Append-only `CreditEntry`; UPDATE, DELETE and TRUNCATE revoked; RLS forced | Who granted (admin id) on adjustments |
| Reconciliation | — | Nightly job: ledger sum = cached balance; reservations older than the TTL = 0; provider bill vs usage |
| Abuse prevention | Server-only balance; caps `MAX_RESERVATION`, `MAX_GRANT` | Eligibility checks (R-01), per-user rate limit |
| Usage limits | — | Per-account monthly cap, per-user daily cap, global INR cap (N15) |
| Tenant isolation | Database-per-tenant + RLS | — |
| Product and feature attribution | — | Columns on charges (§5); **mandatory** under the owner rule: every charge records the originating product and feature |
| Free bucket separate from paid | `kind` = trial, plan or top_up on grants | Bucket-aware spend order (R-07) |

## 8. Standalone Website visitors

- **Default: no AI on the Website.** Public AI is not approved (Commercial §7: "a proposal, not an approved launch requirement").
- **Anonymous visitors never touch a customer wallet.** If public AI is approved later, it runs on a separate **visitor budget** owned by ISOLUTIONSAI:
  - per-IP and per-device rate limits, where lawful;
  - a daily and monthly global spend cap in INR, which disables the feature when reached;
  - bot checks;
  - short answers only;
  - clear limits shown to the visitor;
  - usage dashboards.
- A **signed-in customer** on the Website may spend their wallet only if the owner approves a Website AI feature, and only through the same gateway and rules as the other products.

## 9. Revenue and provider-cost monitoring

Customer consumption (credits) and provider consumption (money) are recorded separately and joined by task id.

| Metric | Source |
|---|---|
| Credits granted, by bucket (free, plan, top-up, promo, enterprise) | Ledger grants |
| Credits consumed, by product, feature, company and user | Ledger charges + attribution |
| Completed, failed and cancelled tasks | Task table |
| Provider cost per task, per customer, per tenant, per feature | Usage meter (model, tokens, seconds, price version) |
| **Failed-task cost** (absorbed by us) | Usage meter, tasks not committed |
| Revenue: subscriptions, top-ups, enterprise, usage | Payment and subscription records (T19 slice 2) |
| Contribution margin per credit = revenue per credit − provider cost per completed task − failed-task cost share | Derived |
| Free-to-paid conversion | Accounts with free grant exhausted → first purchase |
| Refunds and disputes | Adjustment entries |
| Provider concentration (share of cost per provider) and fallback cost | Usage meter |

Prices are **not** set here. The ₹2,500 AI and ₹5,000 Mobile + Web Reporting figures, and BILLING.md's ₹499/999/1,999/249, remain unapproved proposals. Dashboards come after real usage (T32 and later), not before.

## 10. Tests the wallet must pass (most exist in #77; the rest belong to T20)

- Two devices, one credit left: exactly one task runs (exists).
- A duplicate idempotency key never charges twice (exists at ledger level; gateway level in T20).
- Grant replay with the same reference does not double the free 15 (exists).
- Commit and result storage are atomic: crash injection between them leaves neither.
- An expired hold is released and its task is not deliverable (exists).
- A revoked session mid-task gives 0 charge and no result.
- Cross-tenant: tenant A cannot read or spend tenant B's wallet (exists through RLS tests).
- Zero balance: the provider adapter is **never called** (spy asserts zero calls).

## 11. Open owner decisions (summary)

**Decided:** Q-W1 (W-3), Q-W2 (V1: one account = one tenant), Q-L4 (conditional).

**Open:**
- Q-L1 (cancel after result);
- Q-L2 (cap values);
- Q-L3 (continue after disconnect);
- Q-L5 (abstention as unusable);
- Q-L6 (no N-task pricing in V1, recommended);
- per-task-type usability criteria (needed before any partial settlement);
- R-01 to R-12 defaults.
