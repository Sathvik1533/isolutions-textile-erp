# Executive Summary — ISOLUTIONSAI_ERP Mobile Discovery

> 20 Dec 2026 · Read-only discovery of the repository at `main` `1b43199` · Nothing implemented, no branch kept, no CI/CD run · Full index: [README.md](README.md)

## The short version
- **The mobile app today is a secure, well-tested shell, not yet an ERP app.** Sign-in, sessions, company/branch/outlet/FY context, live permission revoke and sign-out are real and tested: 207/207 local tests pass, typecheck is clean, and lint has 0 errors. Reports and AI are placeholders. Organization setup uses mock data. There is no offline mode, no PDF, no scanning and no notifications yet.
- **The backend is Django + FastAPI on PostgreSQL 17, not .NET.** .NET appears only in the planned connector next to the Desktop ERP's SQL Server. The six core documents must state this one way (MD-10).
- **The mobile product should be a reporting and documents companion first.** That means dynamic interactive reports, a dashboard, and printable PDFs to view, share and print. Approvals, scanning, photos and AI come later, each behind an owner decision and a prerequisite.
- **Reporting technology is unselected.** Evidence found: Crystal Reports for Visual Studio does not support .NET Core/.NET 10 (community and Microsoft Q&A answers). No candidate has a native React Native viewer. Recommended: a POC on one Sales Invoice comparing a desktop-rendered PDF synced to cloud, server-side PDF in the Python stack, and DevExpress as a fallback.
- **AI scope conflicts between the documents.** The PRD includes three AI experiences for M6. The 20 Dec prompt says AI is not approved. Everything discussed is captured in [MOBILE_AI_FEATURES_REQUIREMENTS.md](MOBILE_AI_FEATURES_REQUIREMENTS.md). Decision MD-01 settles it.

## Final assessment (audit prompt §20)

| # | Question | Answer |
|---|---|---|
| 1 | Genuinely implemented? | Login, token storage and rotation, single-flight refresh, logout and logout-all, context selection with server validation and revoke re-check, no-access handling, problem+json errors, HTTPS enforcement, platform adapter, design tokens, 4-tab shell. Android device-tested on one phone (DG1) |
| 2 | UI-only or mock? | Organization setup (mock resolver), Reports tab, AI Studio tab, Home (profile only, no KPIs) |
| 3 | Missing? | Report client, outputs (PDF/Excel/print/share), local DB and cache, connectivity handling, push, scanning, camera, device identity, crash reporting, E2E tests, iOS and staging build profiles, iOS device evidence |
| 4 | Must change before backend integration? | Real org resolver; report APIs merged to `main`; remote-state layer (TanStack Query); request cancellation; device identity at login; client version gate |
| 5 | Must be designed before cross-platform sync? | Canonical RecordId format, posted/revised/cancelled/draft semantics, rounding and tax rules, PageId meaning, device identity, freshness/status contract, conflict rule for cloud-owned data |
| 6 | Reusable across iOS and Android? | Essentially all app code (one TypeScript codebase); OS differences already isolated in `platform.ts` |
| 7 | Needs native platform-specific work? | Bluetooth printing, PDF viewing on Android, push setup (APNs/FCM), universal/app links, biometric prompts, possibly an encrypted SQLite build |
| 8 | Common across Desktop, Mobile, Web? | Identity and sessions, permissions and context, report definitions and summary formulas, canonical ids, API contracts, design tokens and terminology, PDF documents, audit |
| 9 | Deserve mobile-first? | Dashboard, report library and interactive reports, document PDFs (view/share), processor and party visit flows, later scanning and capture |
| 10 | Remain Desktop/Web-first? | All ERP entries, masters, accounting vouchers, GST preparation, admin, control panel, report design, bulk and year-end work |
| 11 | Simplify for mobile? | Grids → cards with a column chooser, filters → manifest forms with quick ranges, printing → PDF + OS print, exports → share sheet, admin → read-only views |
| 12 | Need a proof of concept? | Reporting technology (Sales Invoice), large-PDF viewing, scanning, Bluetooth printing, encrypted cache, WebView embedding of vendor viewers, AI extraction |
| 13 | Top 10 next actions (priority order) | See below |

## Top 10 next actions (Proposed; each needs owner approval)
1. Answer **MD-01** (AI scope) and **MD-10** (backend statement) so the core documents can be consistent.
2. Merge the report-engine APIs (T08–T11) to `main` after review.
3. Replace the mock organization resolver with the backend resolver (API-15).
4. Build the manifest-driven interactive report client (library → Search → summary → cards → drill).
5. Run the **Sales Invoice reporting POC** (no purchase without approval) and decide MD-04/MD-05.
6. Add the output path: PDF view, download, share and OS print, with audit and retention.
7. Ask the Desktop ERP developer for: approval states, label format, PageId meaning, PDF export at posting, module/screen list (MD-17, MD-20, MD-06).
8. Decide the offline policy (MD-03) and run the encrypted-cache POC.
9. Add device identity at login + a signed-in devices screen (MD-12).
10. Release plumbing: staging and iOS profiles, crash reporting (after privacy review), Maestro E2E on release builds.

## What was verified vs not
**Verified:** code facts with file references; one local run of mobile tests, typecheck and lint; backend endpoint list; vendor claims only where a source is cited (and marked ⚠️ when the source is a vendor or community post).
**Not verified:** open PRs, CI, any build, any device behaviour beyond the M2 close-out record, any iOS behaviour, desktop ERP behaviour, vendor pricing.
