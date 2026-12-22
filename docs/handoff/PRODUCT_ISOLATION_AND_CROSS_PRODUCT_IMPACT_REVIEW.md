# Product Isolation and Cross-Product Impact Review

- **Date:** 22 Dec 2026. **Reviewer:** Claude. **Method:** the Pack's eight architecture review questions (doc 01 §7) applied to each growth candidate that could ship, checked against the existing owner decisions and the code in this repository.
- **Verdict:** the four-product architecture is preserved. No candidate needs a new shared service, a new database, a fifth application or a shared operational data store. Two candidates need new *tables inside existing services*; none touches another product's code.

## 1. Ownership and boundary per candidate

| ID | Journey owner | Data owner | New write authority? | New shared service? | Independent release? | Offline / service-down behaviour | Verdict |
|---|---|---|---|---|---|---|---|
| GP-01 Report sharing | Mobile (and each ERP app for its own users) | Core (report snapshots, audit); central communication platform sends | No. Sending is separate from any posting | No. Uses OD-19 platform | Yes. Mobile ships without Desktop | Share disabled when offline; reports keep working | **Compatible** |
| GP-02 Invitations | Product that invites | Core user directory (ADR-37) | Adds invitation records in core | No | Yes | Needs network; fails closed | **Compatible**, needs GD-01 |
| GP-03 Job-work handoff | Not decided | Not decided | Would be the first cross-company data flow | Possibly | Unknown | Unknown | **Blocked** until GD-03; highest isolation risk |
| GP-04 to GP-06 AI | Each product | Shared AI gateway and one wallet (OD-12/13) | No new wallet | No | Yes | Falls back to deterministic features | **Compatible** (already designed) |
| GP-07 Onboarding | Each product | Core context and entitlements | No | No | Yes | Needs network | **Compatible**, needs GD-01 |
| GP-12 Feedback | Each product | A feedback table in core | New table only | No | Yes | Queue locally, send later; no ERP content | **Compatible** |
| GP-13 As-of time | Mobile | Server watermark | No | No | Yes | Shows saved time offline | **Implemented** |

## 2. Rules that every implementation PR must show

1. **No product reaches another product's database.** Shared access is through versioned, authenticated APIs only.
2. **Entitlement is not permission.** A signed-in user with the product entitlement still needs the specific permission for the record. The server decides; the client never sends tenant, role or balance as truth (already enforced in Mobile and core).
3. **Sharing is a separate action from posting.** A failed send must never roll back or duplicate a transaction.
4. **Cross-company means deny by default** (GP-C8). No feature may widen a recipient's access to records because of an invitation or a link.
5. **Product failure containment.** AI, communication and feedback failures must not stop core report or ERP use. Mobile already degrades this way (balance card error is isolated from reports).
6. **No operational data in analytics or feedback payloads** (names, amounts, documents).
7. **Mobile stays a companion.** It talks to core only through APIs and never to a database.

## 3. Impact on other products if Mobile ships these

| Product | Impact | Action |
|---|---|---|
| Desktop ERP | None for GP-01 and GP-12. GP-02 and GP-03 need the same server APIs later. | None now. Not touched. |
| Web ERP | Shares the same core APIs. A change to a shared contract must be versioned. | Contract changes only through reviewed PRs. |
| Standalone Website | None. Public pages must not call authenticated APIs. | None. |
| Shared platform | Communication platform needs a send API (OD-19) and a wallet read (done). | Backend PRs outside Mobile scope. |

## 4. Gaps found while checking

- **Repository arrangement:** the Pack says each product keeps its own repository. The approved decision (OD-18) is transitional co-location. Isolation therefore rests on code boundaries and tests, not on repository separation. Recorded as GD-07.
- **Local paths in the Developer Pack checkout:** unchanged since CR-03; still an owner docs task (OG-11).
- **Desktop and Website code are not in this repository.** Their isolation could not be code-verified here.
