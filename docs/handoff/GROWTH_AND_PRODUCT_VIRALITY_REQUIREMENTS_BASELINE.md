# Growth and Product Virality Requirements Baseline

- **Date:** 22 Dec 2026. **Source of truth for status:** this file plus [SPECIFICATION_ZIP_DIFFERENTIATOR_AND_RECONCILIATION_REPORT.md](./SPECIFICATION_ZIP_DIFFERENTIATOR_AND_RECONCILIATION_REPORT.md). It does not replace [AUTHORITATIVE_REQUIREMENTS_BASELINE.md](./AUTHORITATIVE_REQUIREMENTS_BASELINE.md); growth items get `GP-` IDs here and are cross-referenced there only when approved.
- **Rule:** a growth feature is `PROPOSED` until the owner approves it in writing. This file never promotes one.
- **Owner direction (approved, 22 Dec 2026):** growth comes from customer value and word of mouth among existing customers. Lead generation, outbound campaigns, referral rewards and online acquisition are not engineering work now.

## 1. Approved constraints (these bind every growth feature)

| ID | Constraint | Source |
|---|---|---|
| GP-C1 | Four independent products; the shared platform is not a fifth app; Web Reporting is a Web ERP module | OD-01, OD-11 |
| GP-C2 | Shared sign-in, entitlement and wallet never mean shared operational data or equal permissions; server checks permission per product | OD-01, shared AI spec |
| GP-C3 | One shared company wallet, 15 one-time free completed tasks, no per-app wallet | OD-04, OD-12, OD-13 |
| GP-C4 | AI output is a draft; human review; nothing posts silently | OD-20, PRD |
| GP-C5 | WhatsApp and email go through the central communication platform, separate from AI credits; approval before send | OD-19, F09 |
| GP-C6 | Export rights equal view rights; visible columns only | OD-06 to OD-08 |
| GP-C7 | No purchase, provider activation or production credential without owner approval | Project rules |
| GP-C8 | Cross-company sharing is deny by default; needs purpose, sender authority, verified recipient, minimal payload, expiry, revocation, audit | Pack 01 and 04 (adopted as a design constraint only) |

## 2. Candidate register (every item is PROPOSED unless noted)

| ID | Pack ID | Candidate | Product | Maps to existing | Status | Category |
|---|---|---|---|---|---|---|
| GP-01 | PG-01 | Internal report sharing with approval before send (manual and central mode) | Mobile first | F09, T16, T15, OD-19 | **Approved scope exists** (F09, T16). Expiring links: PROPOSED | A for the approved part; C for links |
| GP-02 | PG-02 | Authorized team invitations | All ERP apps | Django user directory (ADR-37) | PROPOSED, NOT IMPLEMENTED | C (role model) |
| GP-03 | PG-03 | Textile job-work status handoff across companies | ERP apps | none | PROPOSED, BLOCKED | C |
| GP-04 | PG-04 | AI CAPTURE reviewed draft | Mobile, Desktop, Web | T23, OD-20 | Approved direction; task mapping blocked | C (decision 8) |
| GP-05 | PG-05 | AI EXPLAIN with source evidence | All | T22 | Approved direction; blocked | C |
| GP-06 | PG-06 | AI ASK task assistant | All | T21, OD-20 | Approved direction; blocked | C |
| GP-07 | PG-07 | Branch / team onboarding | ERP apps | Context hierarchy | Context IMPLEMENTED; onboarding NOT IMPLEMENTED | C (shares GP-02) |
| GP-08 | PG-08 | Customer-approved case studies | Website | none | PROPOSED | Defer |
| GP-09 | PG-09 | Referral introduction workflow and rewards | Website, platform | none | PROPOSED | Defer (commercial) |
| GP-10 | PG-10 | Shareable public explainer | Website | Website SEO | PROPOSED | Defer |
| GP-11 | PG-11 | Partner handoff / portal | Web ERP, Mobile | none | PROPOSED | Reject for now |
| GP-12 | PG-12 | In-app customer feedback | All | none | PROPOSED | B (Mobile client + backend endpoint) |
| GP-13 | — | Customer-facing "as of" time and source on shared outputs | Mobile | Reports already carry server UTC "as of"; offline copy shows `staleAsOfUtc` (`c987943`) | **IMPLEMENTED** for reports; NOT for exports | A |

## 3. Decision categories applied to what can move now

**Category A — implement directly (clear, compatible, no owner decision).** All inside `apps/mobile/`:

| Task | What | Why safe |
|---|---|---|
| MOB-A1 | Layout checks for 320 dp width and 200% text on the screens that exist (login, org setup, context, reports tab, report screen, AI tab, More) | Test-only plus small layout fixes; no contract, no dependency, no data |
| MOB-A2 | Report screen state audit: loading, empty, error, offline, stale each reachable and covered by a test | Existing components and mock transport |
| MOB-A3 | F09 share *view model*: a pure function that decides which share options a user sees from channel settings and permissions (no network, no send) | Contract already has the settings shape; the logic is fail-closed and testable |

**Category B — engineering judgement (documented, proceed).**

| Task | Choice made | Rationale |
|---|---|---|
| MOB-B1 | In-app feedback (GP-12): build only the Mobile form and a typed client against a *proposed* endpoint behind a flag, sending no ERP data | Smallest reversible slice; backend endpoint stays a separate task |
| MOB-B2 | Keep "as of" on every shared or exported output (GP-13) | Honest data age is a trust feature at near zero cost |

**Category C — genuine owner decision, listed in [OPEN_GROWTH_AND_ARCHITECTURE_DECISIONS.md](./OPEN_GROWTH_AND_ARCHITECTURE_DECISIONS.md).** Invitations, expiring links, job-work handoff, AI task mapping, retention, who may be a counterparty.

**Category D — architectural conflict:** repository arrangement (OD-18 wins) and the one-Llama limit (superseded by the 22 Dec directive). Documented in the reconciliation report.

## 4. Explicit non-goals (rejected or deferred, do not build)

Lead-generation forms, CRM automation, cold outreach, paid advertising, referral rewards or discounts, a partner portal, public links to private ERP records, contact-book upload, unsolicited WhatsApp or email, product analytics that carry ERP content, fabricated testimonials or metrics.

## 5. Acceptance gates for any growth feature that becomes approved

Written requirement with owner status and persona; threat model; API contract with version; negative authorization tests (another tenant, another user, expired grant, revoked grant, wrong product entitlement); audit events; offline and failure behaviour; accessibility; independent Claude review; owner acceptance. A model's own report never counts as verification.
