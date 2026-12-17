# AI revenue architecture
Approved direction: one tenant/business shared credit wallet across all platforms; free trial → subscription → optional top-up, no hidden limits or unlimited AI. Proposed pilot prices/weights below, not final commercial pricing. Normal ERP workflows remain independent of AI entitlement.
| Plan | Proposed price | Credits |
|---|---:|---:|
| Trial one-time/business | 0 | 20 |
| Starter/month | INR 499 | 150 |
| Professional/month | INR 999 | 350 |
| Business/month | INR 1999 | 750 |
| Top-up | INR 249 | 100 |
Suggested credit weights: report search/filter/explain/reminder 1; voice question/voice entry/comparison 2; single-page scan 3; complex pages separately priced up front. Manual search/drill, data entry and standard exports 0. Shared credits, per-user limits owner-configured; visible remaining credits/renewal and pre-task charge. Free trial targets ~10–12 mixed tasks, no guarantee. Clear warning near limit, upgrade or manual path; no access loss to existing records.
## Ledger
Django entitlement authority + PG append-only credit ledger, subscription, payment event, wallet reservations and job state. Transactionally reserve advertised credits before AI call using unique tenant/task idempotency ID; commit on successful usable task; release on failed/cancelled/unusable task according to defined policy; reconcile abandoned reservations and provider bill, never double charge. Redis only cache/rate coordination, not ledger truth. Provider may charge failed/retried calls even if client credits released; account internally. Verified signed payment webhooks and dedup, no granting on UI payment success alone. Subscription cycle/top-up expiry/refund/tax/invoice policy pending business approval; app store billing compliance before launch. Keep provider model API keys backend-only.
## Cost guard
Target INR 0.50 average processing per credit (hypothesis); starter full use 75, pro 175, business 375. Hard per-tenant and global INR spend caps, audio/page/token/agent-loop limits, model router, fallback budget. Free 20 credits estimated INR 10 each at target, actual variable. Core subscription INR 399/month was illustrative only; can bundle with AMC. Revenue forecast not profit; support, fees, taxes, licensing and external services excluded. At 20 clients review pricing/storage/capacity, not auto-purchase. Measure real task cost and profitability before locking plans.


## Mobile release payment gate
No in-app upgrade link/checkout until current Apple/Google policies and B2B distribution/payment model reviewed. Store receipt/webhook verification through server adapter; ledger remains tenant-level; reconcile renewals/refunds/chargebacks and failed reservations, preserve core ERP. Publish actual tax/renewal/limits and privacy disclosures. NFR N08/N15/N17, APP-STORE-RELEASE and TEST-STRATEGY. Prices remain pilot assumptions.
