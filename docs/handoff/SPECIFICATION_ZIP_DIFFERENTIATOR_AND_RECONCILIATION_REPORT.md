# Specification ZIP Differentiator and Reconciliation Report

- **Date:** 22 Dec 2026. **Author:** Claude (Principal Engineer / reviewer). **Status:** analysis only; nothing in here approves a feature.
- **Compared:** the new *Growth & Product Virality Engineering Pack v1* ("the Pack") against the original v3.6 archives, the `_UPDATED` v3.6 archives, the post-v3.6 owner decisions ([POST_V3_6_OWNER_DECISIONS_AND_CHANGE_REGISTER.md](./POST_V3_6_OWNER_DECISIONS_AND_CHANGE_REGISTER.md)) and the actual repository.
- **Labels:** EXISTING · CLARIFIED · EXPANDED · NEW · DUPLICATE · CONFLICT · PROPOSED · OWNER DECISION REQUIRED · IMPLEMENTED · NOT IMPLEMENTED · BLOCKED.

## 1. What was actually inspected

| Source (file names only; all in the owner's Downloads folder) | How it was inspected | Result |
|---|---|---|
| `ISOLUTIONSAI_Growth_and_Product_Virality_Engineering_Pack_v1.zip` and its extracted folder | Full listing (21 entries); read `README_START_HERE`, `PACK_CONTENTS_AND_SOURCE_PROVENANCE`, docs `00`–`09` in full | 10 new strategy documents (docs 00–09) plus a `source_context` folder |
| Pack `source_context` (3 files: Complete v3.6 UPDATED zip, Shared AI spec, AI commercial model) | SHA-256 against the Downloads copies | **Byte-identical** to the Downloads originals. Nothing new inside. |
| Pack `source_context` (3 `OWNER_*_CONTEXT.txt` files) | Listed only | Historical role prompts; not re-read, not authoritative (the Pack itself says so). |
| `…COMPLETE_ECOSYSTEM_SPECIFICATION_PARALLEL_ENGINEERING_v3_6.zip` (original) | Extracted; 320 files | Contains the four product packs and the shared pack, all labelled v3.5 inside |
| `…COMPLETE_ECOSYSTEM…_v3_6_UPDATED.zip` | Extracted; 345 files; file-by-file diff against the original | UPDATED adds 25 files only: `ISOLUTIONSAI_V3_6_SUPPLEMENT/` (manifest, `COMMERCIAL/` AI credits and revenue model, 23 visual-reference files). **No existing file changed.** |
| `…Mobile_App…_v3_6_UPDATED.zip` | File list only | 69-file Mobile pack |
| Desktop, Web ERP, Website, Shared, Starter-prompt archives (original and `_UPDATED`) | **Not opened.** Presence, size and name only. Desktop `_UPDATED (1).zip` is byte-identical to `_UPDATED.zip` (same hash). | Gap: product-specific text in these was not compared. Keyword search covered only the Complete archive, which embeds all of them. |
| Shared AI spec and AI commercial model (`.md`, Downloads) | Targeted reads | Already folded into the repo's decision register (OD-12, OD-19, OD-20) |
| Repository (`isolutions-textile-erp`, branch `agent/antigravity-implementation`) | Keyword search of `services/`, `apps/`, `packages/` | Evidence in §3 |
| All seven original v3.6 archive names the owner listed | Checked | All seven exist. None is missing. |

**Version trap noted:** the "v3.6" archives contain folders named `…_v3_5`. A higher archive version number does not mean newer content. The only real v3.6 delta over the original is the Supplement folder.

## 2. What the Pack is

An **owner-directed strategy addendum**, not a requirements pack. It says so itself: every feature in it stays a proposal until approved. It adds a framing (product-led word of mouth), a 12-item candidate catalogue, communication-trust rules, SEO/ASO notes, metrics, a roadmap and a one-agent local-model setup. It contains no schemas, no APIs, no acceptance tests and no code.

## 3. Differentiator table

Evidence key: **Spec** = keyword search of the v3.6 Complete archive (original and `_UPDATED` give identical counts). **Repo** = non-test source files in `services/`, `apps/`, `packages/`.

| # | Pack item (doc / section) | v3.6 or later baseline | Repo evidence | Label | Notes and action |
|---|---|---|---|---|---|
| 1 | Four products plus Shared Platform; Web Reporting inside Web ERP; platform is not a fifth app (01, README) | Same text in v3.6 shared pack; OD-01 / OD-11 | — | **DUPLICATE** | Keep one source of truth: the existing shared pack and OD-01/OD-11. |
| 2 | Each product keeps its own repository (README, 01) | v3.6 says one repo per app. Owner decision OD-18: transitional co-location in `isolutions-textile-erp`, Web ERP separate. | Mobile, auth, core, ai-sync, web all live in one repo today | **CONFLICT (soft)** | Authoritative: OD-18. Product isolation is enforced by code boundaries, entitlements and no shared operational DB until repos split. Do not read the Pack as an instruction to split repos now. |
| 3 | Shared identity, entitlement and wallet do not mean shared data or permissions (01) | Shared identity spec; OD-13/OD-14; five-check AI order | Auth service is the sole token issuer; Django owns permissions and tenancy | **EXISTING / CLARIFIED** | Pack states the rule more plainly. Add the "entitlement is not permission" line to the control docs; no new work. |
| 4 | Cross-company sharing is deny-by-default with consent, expiry, revocation, audit (01 §4, 04 §3) | Revocation exists for sessions (12 spec files). No cross-company sharing requirement exists. | No sharing, grants or links in code | **NEW (PROPOSED)** | Principle accepted as a design constraint for any future feature. No feature may be built from it alone. |
| 5 | Safe report sharing, PG-01 (03) | F09 manual share and T16 "communication settings and share" (approved: manual or central mode, approval before send, audit). OD-19: central WhatsApp Cloud API plus Email, separate from AI credits. T15 exports: export rights equal view rights. | Contract has a communication settings and send-record shape (`whatsapp_enabled`, `email_enabled`, channel enum `whatsapp/email/print`); no sender implemented; Mobile has no share UI | **EXPANDED** (F09 + T16 + T15 + OD-19) | The Pack adds "expiring links, scoped recipient access". That is **NEW** and **OWNER DECISION REQUIRED**. The internal, approval-before-send part is already approved and is built on T15/T16. |
| 6 | Authorized team invitations, PG-02 (03) | User directory is Django-owned (ADR-37); invitations appear only in guided-learning handoffs | None | **NEW — NOT IMPLEMENTED** | Needs a role model and who may invite whom. **OWNER DECISION REQUIRED.** Backend task, not Mobile. |
| 7 | Textile job/work status handoff, PG-03 (03) | No text anywhere in the v3.6 archive (0 hits for job-work) | None | **NEW — PROPOSED** | Pack itself marks it "exact workflow and data scope approval" needed. **BLOCKED** on a validated textile use case from Mama. |
| 8 | AI CAPTURE reviewed draft, PG-04 (03) | OD-20 (ASK, EXPLAIN, CAPTURE), T20–T23, shared AI spec, human review rule | M4 balance only (`51960b6`); AI task screens blocked | **DUPLICATE** | Already tracked as T20–T23 and Mobile decision 8. |
| 9 | AI EXPLAIN with source evidence, PG-05 | Shared AI spec explainability rule; T22 | Same | **DUPLICATE** | As above. |
| 10 | AI ASK task assistant, PG-06 (needs "approved task mapping") | OD-20 | Contract task kinds `speak_to_erp`, `bi_assistant`, `export` do not map to ASK/EXPLAIN/CAPTURE | **DUPLICATE / BLOCKED** | The Pack repeats our own blocker (mapping). Resolved only by the owner's decision 8. |
| 11 | Branch / team onboarding, PG-07 | Context hierarchy (company, branch, outlet, FY) exists and is approved | Context selection implemented in Mobile and core | **PARTIAL (IMPLEMENTED context; onboarding flow NOT IMPLEMENTED)** | The access model exists. An onboarding flow is **NEW** and needs the same invitation decision as #6. |
| 12 | Customer-approved case studies, PG-08; shareable public explainer, PG-10 | Website scope; SEO appears in 39 spec files (Website) | None in this repo | **EXPANDED (Website)** | Website product, outside Mobile. **DEFER.** Written customer consent is a business process, not engineering. |
| 13 | Referral introduction workflow, PG-09; referral rewards | 0 hits for referral in the spec. Pack itself says commercial approval required. | None | **NEW — OWNER DECISION REQUIRED** | **DEFER.** Never build rewards or discounts without owner commercial approval. |
| 14 | Partner handoff / portal, PG-11 | No portal in any v3.6 text | None | **NEW — research only** | **REJECT for now.** It breaks tenant isolation by design; the Pack itself says "research". Revisit only with a validated counterparty workflow and a threat model. |
| 15 | Customer feedback-to-roadmap loop, PG-12 | "feedback" appears in 10 spec files, but as guided-learning and review feedback, not a product feature | Only haptic "feedback" in Mobile | **NEW** | Small and safe as an in-app "send feedback" with no ERP data. Needs a backend endpoint and a privacy note. **Category B** (see baseline). |
| 16 | Communication categories (internal, supplier, advocacy, platform, public) (04 §2) | OD-19 communication platform; public-visitor separation in shared AI spec | — | **CLARIFIED** | Useful vocabulary. Adopt as labels. |
| 17 | WhatsApp and email boundaries (04 §4) | OD-19; shared AI spec separates public visitor budget from customer wallet | Contract has channel settings only | **DUPLICATE** | No new requirement. |
| 18 | Secure sharing workflow, eight steps (04 §5) | F09 and T16 approval-before-send and audit | — | **EXPANDED** | Steps 5 to 7 (recipient verification, revoke) go beyond F09. Adopt as the design target when sharing is approved. |
| 19 | SEO, ASO, distribution (05) | Website SEO exists (39 spec files). ASO (0 hits) is new wording for store listings. | — | **EXISTING (SEO) / NEW (ASO)** | Optional and future, per the owner. **DEFER.** |
| 20 | Measurement and experiments (06) | No product analytics requirement in v3.6 | No analytics code | **NEW — PROPOSED** | Any event collection needs a privacy decision. Mobile has a redacted diagnostics buffer only. **DEFER** product analytics; keep NFR evidence. |
| 21 | Phase A to E roadmap and release gates (07) | `docs/QUALITY-GATES.md`, `RELEASE-CHECKLIST.md`, STAGES/TASKS | — | **DUPLICATE** | The gate list is a subset of existing gates. Phase B (sharing) maps onto T15/T16. |
| 22 | One local Llama 3B only; no OpenCode, Kiro, Codex or 9Router as extra writers (08 §1, §6) | — | — | **CONFLICT** with the 22 Dec owner directive (OpenCode, cmux, 9Router, Kiro, free-tier cloud models, BYOK) | **Latest owner instruction wins.** The Pack says it is superseded by newer owner direction. See [MULTI_MODEL_ENGINEERING_OPERATING_POLICY.md](./MULTI_MODEL_ENGINEERING_OPERATING_POLICY.md). |
| 23 | Llama 3.2 3B Q4_K_M as the initial model (08 §3) | — | — | **PROPOSED; superseded as the recommendation** | A code-trained model of the same size fits better. See the policy file. |
| 24 | "Claude is the final reviewer; owner accepts" (08 §8, 09) | Shared control file, workflow states | — | **EXISTING** | No change. |
| 25 | Claude "defines requirements, threat models, APIs" for approved features (09) | — | — | **EXISTING role** | Done per feature after approval, not in advance. |

## 4. Answers to the ten questions

1. **Already existed in v3.6:** product isolation, shared platform, shared identity, AI (ASK/EXPLAIN/CAPTURE), the 15 free credits, WhatsApp/email as a central channel, approval-before-send, export rights, Website SEO, quality gates.
2. **New requirements:** cross-company sharing with expiry and revocation, invitations, job-work handoff, referral workflow, partner portal, feedback loop, product analytics, ASO. All are proposals.
3. **Expanded or clarified:** secure sharing workflow, communication categories, "entitlement is not permission", the isolation matrix.
4. **Genuinely new:** items 4, 6, 7, 13, 14, 15, 20 in the table.
5. **Duplicated:** items 1, 8, 9, 10, 17, 21.
6. **Conflicts:** item 2 (repository arrangement, resolved by OD-18) and item 22 (multi-model scope, resolved by the 22 Dec owner directive). No conflict with any approved security or tenancy rule.
7. **Proposed, not approved:** every PG item that is not already F09, T15, T16, OD-19 or OD-20.
8. **Needs more technical design:** sharing grants (data model, expiry, revoke, audit), invitation roles, feedback endpoint.
9. **Implementable without owner clarification:** see [GROWTH_AND_PRODUCT_VIRALITY_REQUIREMENTS_BASELINE.md](./GROWTH_AND_PRODUCT_VIRALITY_REQUIREMENTS_BASELINE.md) §3 (Category A and B).
10. **Defer or reject:** referral rewards, partner portal, case-study tooling, lead-gen, SEO/ASO work, product analytics (defer); partner portal (reject for now).

## 5. Headline

The Pack adds **no new Mobile engineering that is ready to build today**. Its real value is the design rules for future sharing and the explicit "do not build" list. The Mobile work already in the queue (finish report screens, accessibility, AI after decision 8, T15/T16 sharing) is the same work the Pack's own roadmap asks for first.
