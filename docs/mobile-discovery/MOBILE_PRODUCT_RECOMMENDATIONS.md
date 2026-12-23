# Mobile Product Recommendations

> Discovery pack file (prompt 1 §17). Every row is **Proposed**, and its approval status is shown. "Docs" lists the affected core documents: PRD, TRD, AF (App Flow), DB (Design Brief), ERD (Schema/ERD), IP (Implementation Plan). Priority: P1 highest.

## Group A — Reuse (existing implementation worth preserving)

| Feature | Business problem | Role | Value | Workflow | Suitability | iOS | Android | Backend dep. | Offline dep. | Security | Complexity | Risks | Priority | Docs | Approval |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Username/password sign-in + secure session | Safe access from phones | All | Foundation | Login → token in SecureStore → single-flight refresh | A | Code-ready | Device-tested | Auth service | None | Strong (tested) | Done | Password reset missing | Keep | TRD | Implemented (M2) |
| Company/Branch/Outlet/FY context with live revoke | Correct data scope | All | Trust in numbers | Select → header → re-check on foreground | A | Code-ready | Device-tested | Core context API, epochs | None | Server-enforced | Done | — | Keep | PRD, AF | Implemented (M2) |
| Sign out / sign out all devices | Lost or shared phones | All | Security | More → sign out (all) | A | Code-ready | Device-tested | Auth service | None | Global revoke | Done | — | Keep | AF | Implemented |
| Platform adapter + design tokens | Consistent look, fewer OS bugs | — | Faster UI work | — | — | Yes | Yes | — | — | — | Done | — | Keep | DB | Selected (#57, #58) |

## Group B — Improve (existing functionality needing work)

| Feature | Business problem | Role | Value | Workflow | Suitability | iOS | Android | Backend dep. | Offline dep. | Security | Complexity | Risks | Priority | Docs | Approval |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Real organization setup | Real clients cannot onboard | New user | Go-live blocker | Workspace code → server resolver → login | A | Yes | Yes | API-15 | None | Rate limit, no enumeration | Low–Med | — | **P1** | TRD, ERD, AF | Captured (#65) |
| Home → KPI dashboard with freshness | Owner wants a quick picture | Owner, manager | Daily habit | Home cards → tap → report | A | Yes | Yes | Summaries, API-07 | Snapshot | Context-scoped | Medium | Stale data misread | P2 | PRD, DB, AF | Captured (F11) |
| Hide AI Studio until approved | Dead tab confuses users | All | Honest UI | — | — | Yes | Yes | — | — | — | Low | — | P1 | DB | OWNER (MD-01) |
| Device identity at login + device list | Unknown sessions | All, admin | Lost-phone control | More → Devices → revoke | B | Yes | Yes | API-08 | None | Device name privacy | Low–Med | — | P2 | TRD, ERD, AF | OWNER (MD-12) |
| Build profiles (staging, iOS) | No path to iOS or staging | Team | Release readiness | — | — | Yes | Yes | EAS | — | Signing secrets in EAS only | Low | — | P2 | IP | Proposed |

## Group C — Build later (new capabilities)

| Feature | Business problem | Role | Value | Workflow | Suitability | iOS | Android | Backend dep. | Offline dep. | Security | Complexity | Risks | Priority | Docs | Approval |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Manifest-driven interactive reports | Need information anywhere | All | **Core product** | Library → filters → Search → summary → cards → drill | A | Yes | Yes | T08–T11 APIs | Read cache | Per-report permission | High | Low-end performance | **P1** | All six | Captured (F03/F05, #63) |
| PDF documents: view, download, share, OS print | Show or send invoices and ledgers on the spot | Sales, owner, accountant | Owner-approved requirement | Report → Output → viewer → share/print | A | Yes | Yes | Output API, signed URLs | Downloaded PDFs | Audit, retention | Medium | Large PDFs, parity | **P1** | All six | Captured (§23); tech OWNER |
| Excel export | Analysis in Excel | Accountant | Convenience | Output → share | B | Yes | Yes | Output API | File | Audit | Low | — | P2 | PRD, TRD | Captured (F06) |
| Favourites, recents, grid preferences synced | Fast repeat use | All | Speed | Star a report → appears on Home | A | Yes | Yes | API-05 | Offline write (prefs) | User-scoped | Medium | — | P2 | PRD, ERD | Captured (F07) |
| Connectivity + offline read | Weak networks | Field staff | Reliability | Offline banner; cached results with as-of | A | Yes | Yes | — | expo-sqlite, encryption | Wipe rules | Medium | Lost-device exposure | P2 | TRD, ERD, AF, DB | OWNER (MD-03) |
| Push notifications | Missed events | Owner, managers | Faster action | Push → deep link → screen | E | Yes (APNs) | Yes (FCM) | API-09, device registry | — | No data in payload | Medium | Cost, privacy | P3 | All six | OWNER (MD-07) |
| WhatsApp/email send of outputs (F09) | Manual forwarding | Sales, accounts | Collection speed | Output → choose recipients → preview → send | B | Yes | Yes | F09 services, provider | — | Explicit action, audit | Medium | Provider cost | P3 | PRD, TRD | Captured (F09) |
| Approvals inbox | Decisions wait for the owner | Owner, managers | Control | Push → card → approve/reject | D | Yes | Yes | ERP approval contract | Online-only | Re-check permission/version | High | Integrity | P4 | All six | OWNER (MD-02) |

## Group D — Exclude from mobile (desktop/web-first)

| Feature | Why excluded | Where it lives | Approval |
|---|---|---|---|
| Sales/purchase bill entry, returns, misc entries | ERP writes; complex grids; V1 forbids direct ERP writes | Desktop | Selected (#04) |
| Accounting vouchers, reconciliation, GST preparation/filing | Statutory accuracy, large screens | Desktop | Proposed |
| Master creation/editing | Many fields, rare, validation-heavy | Desktop / Web | Proposed |
| User, role and permission administration | Security-critical | Web / Desktop | Proposed |
| Control panel and ERP configuration, report design | Complex configuration and layout work | Desktop | Proposed |
| Year-end, bulk import/export | Long-running and risky | Desktop | Proposed |
| Offline financial or stock transactions | Duplicates and integrity | — | NOT-REC |

## Group E — Requires proof of concept

| Feature | What must be proven | POC scope | Exit criterion | Approval |
|---|---|---|---|---|
| Reporting technology (Sales Invoice) | Parity, speed, memory, licence terms | WPF, Web, Android, iOS (see the Reporting doc §6) | Owner selects a tool | OWNER (MD-04) |
| Large PDF viewing on low-end Android | Memory and scroll at 200 pages | Viewer candidates on a 3–4 GB phone | No crash, acceptable open time | Proposed |
| Barcode / QR scanning | Real label read rate | Client labels, glare, curved fabric, wedge scanner | ≥ target read rate set with Mama | OWNER (MD-06) |
| Bluetooth / thermal printing | Printer compatibility | 1–2 models named by Mama | Prints correctly on both OSes, or OS-print only | OWNER (MD-13) |
| Encrypted local cache | expo-sqlite + encryption on SDK 58 | Android + iOS builds | Encryption verified, performance acceptable | Proposed |
| Power BI / Bold / DevExpress viewers in a WebView | Whether embedding works acceptably on phones | Only if MD-04 shortlists them | Usable UX within licence terms | Proposed |
| AI Smart Entry extraction | Accuracy on real slips and voice | Per AI-HARNESS evaluation gates | Domain-owner acceptance | OWNER (MD-01) |
