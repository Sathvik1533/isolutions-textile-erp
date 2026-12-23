# Mobile Feature Suitability Matrix

> Discovery pack file. Classification is **Proposed**; none of it is an approved requirement. V1 boundaries already **Selected**: reporting is read-only; no direct ERP writes; Smart Entry stages data and exports Excel only (DECISIONS #04, #63; CLAUDE.md).
> Categories: **A** Mobile-first · **B** Mobile-supported, simplified · **C** Read-only on mobile · **D** Approval-only · **E** Notification-only · **F** Desktop/Web-first · **G** Not recommended for mobile · **H** Requires proof of concept.
> iOS / Android: "Yes" means the OS supports it; it is not device-verified.

| # | Feature / workflow | Category | iOS | Android | Offline class | V1 fit | Reasoning |
|---|---|---|---|---|---|---|---|
| 1 | Login, org setup, context switch | A | Yes | Yes | Online-only | **In V1** (built) | Entry point; already implemented |
| 2 | Business dashboard (KPI cards, freshness) | A | Yes | Yes | Offline-read (last snapshot) | In V1 (Home) | Owners check business away from the desk |
| 3 | Report library, favourites, recents | A | Yes | Yes | Offline-read | **In V1** (F03, F07) | Core product |
| 4 | Interactive report: filters → Search → summary → list → drill | A | Yes | Yes | Online-only (Search); offline-read of past results | **In V1** (F05, F11) | Core product; must be mobile-optimized |
| 5 | Printable report as PDF: view, download, share | A | Yes | Yes | Offline-read after download | **In V1** (owner-approved §23, F06) | Show or send an invoice on the spot |
| 6 | Print from phone (OS printing of PDF) | B + H | Yes (AirPrint) | Yes | Online or offline file | V1 "Premium" (PRD) | Only on tested printer models |
| 7 | Bluetooth thermal / label printing | H | BLE only (MFi for classic) | Yes | Offline-capable | Post-V1 unless approved | Printer-specific; needs a POC |
| 8 | Excel export | B | Yes | Yes | Offline-read after download | In V1 (F06) | Opened in another app; small screen |
| 9 | Stock lookup (search by item/quality/lot) | A | Yes | Yes | Online-only | In V1 as a report | It is a filtered stock report |
| 10 | Barcode / QR scan to look up piece, roll or lot | A + H | Yes | Yes | Online-only | Post-V1 candidate (MD-06) | Needs the label format and canonical ids |
| 11 | Inventory verification (cycle count) | B + H | Yes | Yes | Offline-write needing approval | **Not V1** (writes) | Stock writes are out of V1; needs an ERP write contract |
| 12 | Goods receipt confirmation (GRN against Grey/Finish Purchase Inward) | D / B | Yes | Yes | Online-only | **Not V1** (MD-02) | It is an ERP write; could become an approval command later |
| 13 | Purchase approvals | D | Yes | Yes | Online-only | **Not V1** (MD-02, MD-17) | Valuable, but the Desktop ERP must have an approval state first |
| 14 | Sales order / dispatch status monitoring | C | Yes | Yes | Offline-read | In V1 as reports (Dispatch, Sales Detail) | Read-only status |
| 15 | Invoice viewing (Grey/Finish/Piece Sales Bill) | C + A | Yes | Yes | Offline-read after download | In V1 | PDF + detail view |
| 16 | Payment status / outstanding balances | C | Yes | Yes | Offline-read (short lease) | In V1 if the report exists in the catalogue | High owner value; sensitive, needs masking rules |
| 17 | Party ledger statement | C | Yes | Yes | Offline-read after download | In V1 as report + PDF | Share with the party |
| 18 | GST reports | C (view/PDF) / F (prepare, file) | Yes | Yes | Online | View in V1; preparation desktop-first | Large tabular data, statutory accuracy |
| 19 | Production progress (dyeing, job work) | C | Yes | Yes | Offline-read | In V1 as reports (Issue/Rec Dyeing, Job) | Monitoring work at outside processors |
| 20 | Quality inspection capture with photos | B + H | Yes | Yes | Offline-write needing approval | Post-V1 (needs storage, R2) | Valuable on the shop floor; new data entity |
| 21 | Photo/document attachments | B + H | Yes | Yes | Offline-write needing approval | Post-V1 | Needs object storage (R2 purchase, #48) |
| 22 | Smart Entry (voice/photo/manual → staged entry → approval → Excel) | A (if AI approved) | Yes | Yes | Offline draft, online approval | PRD AI-03; **scope conflict MD-01** | See AI requirements file |
| 23 | Notifications (report ready, sync failed, permission changed) | E | Yes (APNs) | Yes (FCM) | n.a. | Post-V1 candidate (MD-07) | Requires a push provider and device registry |
| 24 | Manager approvals inbox | D | Yes | Yes | Online-only | Post-V1 (MD-02) | Only after an ERP approval contract exists |
| 25 | Quick master lookup (party, item, quality, design) | C | Yes | Yes | Offline-read only if approved | In V1 as lookups inside filters | Useful in the field |
| 26 | Branch / outlet monitoring | C | Yes | Yes | Offline-read | In V1 (context switch + dashboard) | Multi-branch owners |
| 27 | Master creation and editing | F | — | — | — | Not on mobile | Many fields, validation, rare |
| 28 | Accounting vouchers, journal entries | F | — | — | — | Not on mobile | Error-prone on small screens; ledger integrity |
| 29 | Sales / purchase bill entry | F (G in V1) | — | — | — | Not on mobile in V1 | ERP write; complex grids |
| 30 | Returns entry | F | — | — | — | Not on mobile | ERP write |
| 31 | Miscellaneous entries / stock adjustment | F | — | — | — | Not on mobile | ERP write, audit-sensitive |
| 32 | Control panel / ERP configuration | F | — | — | — | Desktop only | Complex administration |
| 33 | User and permission administration | F (view: C) | — | — | — | Web-first; mobile read-only | Security-critical changes need a large screen and audit |
| 34 | Report designer / layout design | G | — | — | — | Not on mobile | Pixel layout work |
| 35 | Bulk import/export, year-end closing | G | — | — | — | Not on mobile | Heavy, long-running, risky |
| 36 | Communication settings, WhatsApp/email central mode (F09/F10) | F (admin) / B (send) | Yes | Yes | Online | Send in V1 per F09; settings web-first | Admin on web; manual send on mobile |
| 37 | AI-01 Speak to ERP / AI-02 BI assistant | A (if approved) | Yes | Yes | Online-only | PRD F12; **MD-01** | See AI requirements file |
| 38 | Biometric app lock | B | Yes | Yes | n.a. | Owner decision MD-08 | Convenience + security |
