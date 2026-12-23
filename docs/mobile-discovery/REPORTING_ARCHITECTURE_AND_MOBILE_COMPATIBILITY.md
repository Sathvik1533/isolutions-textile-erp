# Reporting Architecture and Mobile Compatibility

> Discovery pack file (prompt §11, §22, §23). Read-only. **No reporting technology is selected**; nothing was purchased, installed or prototyped. Labels: see [README](README.md).

## 1. Captured business requirements (owner-approved, preserved unchanged)

| | Desktop | Web | Mobile |
|---|---|---|---|
| **Printable reports** | Required: full printable experience | Required: browser preview, print, export | Required: PDF-oriented experience (view, preview, download, share; print where supported) |
| **Interactive reports** | Required | Required | Required: optimized for small screens and touch |

Examples of printable documents: sales invoices, purchase invoices, challans, ledgers, GST reports, barcode and label documents, other business reports. **These requirements do not demand identical user interfaces across platforms.** Common reporting functionality is separate from platform-specific presentation.

Related approved product rules (Selected): PRD F05 (manual Search, dynamic grids, drill), F06 (professional Excel/PDF/Print, authorized columns, paper defaults), F11 (deterministic summaries and charts), DECISIONS #06 and #63 (metadata-driven dynamic report engine; no new screen or release per report; no unrestricted SQL), DOMAIN-REPORTING (outputs, audit, nested piece aggregation).

## 2. Existing implementation

| Item | State | Evidence |
|---|---|---|
| Mobile report UI | Placeholder only | `apps/mobile/app/(tabs)/reports.tsx:113-123` |
| Mobile PDF view / download / share / print | **None**: no expo-print, expo-sharing, expo-file-system or PDF viewer dependency | apps/mobile/package.json |
| Report engine APIs (search, paging, groups, favourites) | Not on `main`; reported in open PRs T08–T11 (not inspected) | session notes |
| PDF / Excel generation service | None | — |
| Desktop printing | Unknown; the Desktop ERP is not in this repo | — |

## 3. Mobile readiness (§22.1, §22.2)

| Capability | Readiness | What is needed |
|---|---|---|
| PDF viewing / preview | Missing | Viewer component or OS viewer (POC) |
| PDF download | Missing | File download to the sandbox, checksum, retention |
| PDF sharing | Missing | Share sheet + audit event |
| Printing | Missing | OS print of the PDF (AirPrint / Android Print); Bluetooth printers via POC only |
| Report parameter handling | Missing on mobile; context selection exists | Manifest-driven filter form |
| Secure report access | Backend permission model exists (epochs, context) | Output endpoint must re-check permission and context; signed, short-lived URL |
| Large PDF handling | Missing | Server pagination of output, streaming download, memory tests on low-end Android |
| Offline previously downloaded reports | Missing | Sandboxed cache with retention and wipe on logout (OFF-07) |
| Filters, sorting, search, grouping, summaries | Missing on mobile | From manifest; server-computed |
| Charts and KPIs | Missing | Small native chart set (bar, line) |
| Drill-down | Missing | Snapshot-scoped detail API + bottom sheet |
| Date ranges | Missing | Quick ranges + FY guard |
| Pagination / large datasets | Missing on main | Cursor pages, virtualized list (FlatList → FlashList after benchmark) |

## 4. Proposed architecture (not selected)

### 4.1 Central Reporting Service (inside Django, per DECISIONS #32 "Django owns reporting")

```
                 ┌──────────────── Central Reporting Service (Django) ────────────────┐
 Report          │ report definitions & manifests (versioned) · parameter validation  │
 definitions ───►│ authorized execution (tenant + company/branch/outlet/FY + epochs)  │
 (metadata)      │ shared business calculations (deterministic, Decimal)              │
                 │ snapshot store · audit log · output jobs (PDF / Excel)            │
                 └───────┬──────────────────────────┬────────────────────────────────┘
          interactive JSON (summary, pages, drill)  │ printable output (PDF/Excel job → signed URL)
        ┌───────────┬──────────┴───────┐           ├──────────────┬──────────────┐
      Mobile      Web ERP       Web Reporting     Mobile         Web          Desktop (online)
   native cards   React grid    dashboards       viewer/share   preview/print  print/save
```

### 4.2 Rendering location by report type (do not use one mechanism for everything)

| Report type | Interactive rendering | Printable rendering | Reason |
|---|---|---|---|
| Transaction documents (sales/purchase invoice, challan) | Detail view on the client | **Server-side PDF**, or the **Desktop-rendered PDF synced to cloud** (option R3) | The legal/official layout must be identical everywhere; GST fields must match the ERP exactly |
| Ledgers, statements | Client list with running balance | Server-side PDF | Long, paginated, shared with parties |
| GST reports | Client summary + drill | Server-side PDF / Excel | Statutory accuracy; prepared on desktop |
| Operational reports (stock, dispatch, dyeing, job work) | **Client-native** from JSON | Server-side PDF on demand | Interactive use dominates |
| Dashboards / KPIs | Client-native | Not needed (screenshot/PDF optional) | Monitoring |
| Barcode / label documents | n.a. | Desktop-first; mobile only after the printer POC | Printer-specific languages (ZPL/TSPL/ESC-POS) |

**Hybrid recommendation:** interactive = server data API + native rendering on each client (already chosen in #63); printable = one server-side PDF per report definition version, consumed by all clients. The Desktop keeps its own local printing for offline operation. Parity between desktop and cloud output is proven with golden-PDF and golden-total tests (T10/T18).

## 5. Technology evaluation (§22.3)

Legend: ✅ verified from the cited source · ⚠️ vendor or community claim, not independently verified · ❓ not checked.

| Criterion | SAP Crystal Reports (for Visual Studio) | DevExpress Reporting | Bold Reports | Power BI Embedded | In-house: Django + server-side PDF (e.g. WeasyPrint / headless Chromium / ReportLab) | R3: Desktop-rendered PDF synced to cloud |
|---|---|---|---|---|---|---|
| WPF / .NET 10 integration | ⚠️ **No .NET Core / .NET 5+ support**; runtime tied to .NET Framework 4.x per SAP community and Microsoft Q&A answers; workaround is a separate .NET Framework process ([SAP](https://pages.community.sap.com/topics/crystal-reports/visual-studio), [MS Q&A](https://learn.microsoft.com/en-us/answers/a/481664)) | ⚠️ WPF reporting supported, including bundles ([DevExpress docs](https://docs.devexpress.com/XtraReports/404612/wpf-reporting/wpf-ui-development-bundles-with-reports)) | ❓ WPF viewer not checked | ❓ Not a WPF reporting engine | Desktop uses its own engine (unchanged) | Uses whatever the desktop already prints with |
| Browser / Web ERP | ⚠️ Legacy ASP.NET viewer; not for modern React | ⚠️ Native React report viewer since v24.1 ([ComponentSource](https://www.componentsource.com/news/2024/07/08/deliver-high-performance-native-react-reports)) | ⚠️ React viewer; rendering happens on a Report Server or reporting web service ([Bold](https://help.boldreports.com/embedded-reporting/react-reporting/report-viewer/reportserver-report/)) | ✅ Embedding for web apps via SDK/REST ([Microsoft Learn](https://learn.microsoft.com/power-bi/developer/embedded/embedded-capacity)) | PDF in the browser viewer; interactive = own React UI | PDF in browser |
| React Native iOS / Android | **No native RN support found** | **No native RN viewer found**; use PDF export or a WebView (POC) | **No native RN viewer found**; WebView or PDF (POC) | **No native RN SDK found**; WebView embedding unconfirmed (POC) | Native RN UI + PDF viewer: fully under our control | PDF viewer only |
| PDF generation | ✅ (desktop) | ⚠️ Yes | ⚠️ Yes (server) | ⚠️ Paginated reports need capacity | ✅ Library-dependent; POC needed for Indic fonts and pagination | ✅ Exact desktop output |
| Interactive reporting | Limited | ⚠️ Viewer interactivity | ⚠️ Viewer interactivity | ✅ Strong (dashboards) | Own UI (already planned) | None (static) |
| Report designer | Desktop designer | ⚠️ Designer, royalty-free per vendor ([DevExpress](https://devexpress.com/reports)) | ⚠️ React designer | Power BI Desktop / Report Builder | HTML/CSS templates by developers; no end-user designer | Desktop's designer |
| Parameters, multi-company/branch authorization | Engine params; authorization is ours | Same | Same | Row-level security + our tokens; per-user licence limits | Native to our Django permission model ✅ | Desktop-side |
| Server-side generation | Windows-only runtime | Needs a **.NET (ASP.NET Core) service** in the cloud, which is a new stack next to Django | Needs **Bold Report Server** (self-hosted or cloud) | Microsoft capacity | Runs in the existing Python stack | Desktop + connector + object storage |
| Licensing / redistribution / SaaS rights | ❓ Not verified | ⚠️ Per-developer perpetual + 12-month subscription; "royalty-free distribution", but some files are non-redistributable ([DevExpress redistribution](https://docs.devexpress.com/XtraReports/15322/product-information/redistribution-and-deployment)) | ⚠️ Quote-based; per tenant count/deployment model, not per viewer; self-hosted embedded licence required ([Bold pricing](https://boldreports.com/pricing), [licensing FAQ](https://help.boldreports.com/embedded-reporting/licensing/faq/what-are-the-difference-in-bold-reports-licensing-models/)) | ✅ A/EM/P/F capacity SKUs; below F64 each viewer needs a Pro/PPU licence ([Microsoft Learn](https://learn.microsoft.com/power-bi/developer/embedded/embedded-capacity)) | Open-source licences to verify per library (❓) | No licence; needs object storage (**R2 purchase**, #48) |
| Cost vs ₹5,000/month pilot ceiling (#67) | Low runtime cost; migration risk | Licence per developer + extra .NET hosting | Server + licence quote | **Likely exceeds the pilot ceiling** (capacity + per-user licences) ❓ exact INR | Fits (existing VM) | Storage + egress (R2: zero egress per #48) |
| Fit with this architecture | Poor (.NET Framework only; not Python) | Medium (strong .NET; adds a second backend stack) | Medium (adds a server product) | Good for **web analytics later**; poor for invoices on mobile | **High** (same authorization, same data, one stack) | **High for official documents** (exact parity) |

**Not evaluated** (candidates for the POC shortlist if needed): Telerik Reporting, Stimulsoft, FastReport, Syncfusion PDF.

**Claude's recommendation (Proposed, not selected):**
1. Interactive reports on every client: our own report data API + native UI (already the plan).
2. Official transaction documents (invoices, challans): prefer **R3 Desktop-rendered PDF synced to cloud** if the Desktop ERP developer can export PDFs at posting time; otherwise server-side PDF from versioned templates with golden-PDF parity tests.
3. Ledgers, GST and operational PDFs: **server-side PDF in the Python stack**.
4. Keep DevExpress as the fallback if the POC shows Python PDF quality or pagination is not good enough; Power BI only as a later Web Reporting analytics option.
5. Crystal Reports: not recommended for a .NET 10 desktop (evidence above), unless the Desktop ERP already uses it and accepts a separate .NET Framework process.

## 6. Proof of concept (§22.5): Sales Invoice

| Step | WPF Desktop | Web | Android | iOS |
|---|---|---|---|---|
| Same Sales Invoice (synthetic data, GST fields, Indic text, 1 and 30 lines, 3 pages) | Print + PDF from the desktop engine | Preview, print, download | Open, zoom, share to WhatsApp, OS print | Same |
| Options compared | R3 desktop PDF vs server PDF (Python) vs DevExpress (trial licence; **purchase approval needed**) | | | |
| Measures | Visual parity (golden PDF diff), generation time p95, file size, memory on a 3–4 GB Android, permission re-check, signed-URL expiry, audit row, licence terms for SaaS redistribution | | | |
| Exit | Owner picks a technology → becomes **Selected** in DECISIONS | | | |

## 7. Open reporting decisions
MD-04 technology; MD-05 rendering location; MD-21 whether a mobile PDF is an official document or a copy; MD-13 mobile printer models; MD-15 PDF retention on devices.
