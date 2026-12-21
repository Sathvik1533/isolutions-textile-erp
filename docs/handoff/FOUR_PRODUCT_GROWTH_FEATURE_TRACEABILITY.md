# Four-Product Growth Feature Traceability

- **Date:** 22 Dec 2026. Verified against the repository on branch `agent/antigravity-implementation` (Mobile, auth, core, ai-sync, web). **Desktop ERP and Website code are not in this repository; their columns record specification status only and `UNVERIFIED` means no code was inspected.**
- Status words: `IMPLEMENTED`, `PARTIAL`, `NOT IMPLEMENTED`, `BLOCKED`, `UNVERIFIED`, `OUT OF SCOPE`.
- IDs match [GROWTH_AND_PRODUCT_VIRALITY_REQUIREMENTS_BASELINE.md](./GROWTH_AND_PRODUCT_VIRALITY_REQUIREMENTS_BASELINE.md).

| ID | Feature | Mobile | Web ERP | Desktop ERP | Website | Shared platform | Evidence for Mobile / shared |
|---|---|---|---|---|---|---|---|
| GP-01 | Report sharing with approval | `NOT IMPLEMENTED` (no share UI) | `UNVERIFIED` | `UNVERIFIED` | `OUT OF SCOPE` | Contract has channel settings (`whatsapp_enabled`, `email_enabled`) and send channel enum; no sender | `packages/contracts/openapi/v1.json` (settings and send shapes); grep of `apps/mobile` finds no share feature |
| GP-02 | Team invitations | `NOT IMPLEMENTED` | `UNVERIFIED` | `UNVERIFIED` | `OUT OF SCOPE` | `NOT IMPLEMENTED` (no invitation code in auth or core) | grep for invite in services and apps: no hits |
| GP-03 | Job-work handoff | `BLOCKED` (no workflow defined) | `BLOCKED` | `BLOCKED` | `OUT OF SCOPE` | none | no spec text, no code |
| GP-04 | AI CAPTURE | `BLOCKED` (decision 8) | `UNVERIFIED` | `UNVERIFIED` | `OUT OF SCOPE` | Contract has AI task submit and poll; no capture input | `51960b6` shows balance only |
| GP-05 | AI EXPLAIN | `BLOCKED` | `UNVERIFIED` | `UNVERIFIED` | `OUT OF SCOPE` | Task status has no result field | contract in PR #77 |
| GP-06 | AI ASK | `BLOCKED` | `UNVERIFIED` | `UNVERIFIED` | `OUT OF SCOPE` | Task kinds do not map | contract in PR #77 |
| GP-07 | Branch / team onboarding | `PARTIAL` (context selection done; no onboarding flow) | `UNVERIFIED` | `UNVERIFIED` | `OUT OF SCOPE` | Context hierarchy implemented in core | `apps/mobile/src/context/`, core `orgctx` |
| GP-08 | Case studies | `OUT OF SCOPE` | `OUT OF SCOPE` | `OUT OF SCOPE` | `UNVERIFIED` | none | — |
| GP-09 | Referral workflow | `OUT OF SCOPE` | `OUT OF SCOPE` | `OUT OF SCOPE` | `UNVERIFIED` | none | no spec text |
| GP-10 | Public explainer | `OUT OF SCOPE` | `OUT OF SCOPE` | `OUT OF SCOPE` | `UNVERIFIED` | none | — |
| GP-11 | Partner portal | `REJECTED for now` | `REJECTED for now` | `REJECTED for now` | `OUT OF SCOPE` | none | — |
| GP-12 | In-app feedback | `NOT IMPLEMENTED` | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` | no endpoint | grep: only haptic feedback |
| GP-13 | "As of" time on outputs | `IMPLEMENTED` for reports (`c987943`, `staleAsOfUtc`); `NOT IMPLEMENTED` for exports | `UNVERIFIED` | `UNVERIFIED` | `OUT OF SCOPE` | server sends watermark | `reportsScreens.test.tsx`, `resilienceIntegration.test.tsx` |

**Reading this table:** of 13 candidates, one is implemented for Mobile (GP-13, partly), one is partly there (GP-07), and none is a finished customer-visible growth feature. That is the honest baseline. Nothing here has run on a device or in CI.
