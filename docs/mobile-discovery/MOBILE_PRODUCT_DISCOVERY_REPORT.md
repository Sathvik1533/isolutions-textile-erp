# Mobile Product Discovery Report

> Discovery pack file (prompt 1, §3–§7). Recommendations are **Proposed**; nothing here is approved scope. Labels: see [README](README.md).

## 1. Product objective (as understood)
One ERP ecosystem, shared business logic on the server, and a platform-optimized experience per device. Desktop handles heavy entry, accounting and administration. Web gives browser-based ERP and analytics. **Mobile is a fast, secure companion for seeing, deciding and sharing**: reports, documents and alerts, and later approvals and capture at the point of work. It is not a reduced copy of the desktop.

## 2. Answers to the 15 discovery questions (prompt 1 §4)

| # | Question | Answer (Proposed unless marked) |
|---|---|---|
| 1 | What should mobile do? | Dynamic reports (search, summary, drill), dashboard, printable PDFs (view/share/print), context switching across company/branch/outlet/FY, live permissions. Later: notifications, approvals, scanning and AI capture if approved |
| 2 | What should it not do? | ERP transaction entry, master maintenance, accounting vouchers, GST preparation, admin/control panel, report design, bulk operations, offline financial or stock writes |
| 3 | Desktop functions to reuse | Report definitions, summary formulas, permission model, master data, document layouts (via PDF), terminology. **UI layouts are not reused** |
| 4 | Simplify for mobile | Grids → card lists; filters → manifest-driven forms with quick ranges; print → PDF + OS print; exports → share sheet |
| 5 | Mobile-exclusive | Scan-to-lookup, camera capture, push alerts, share-to-WhatsApp, voice input (if AI approved), processor-visit and collection flows |
| 6 | Possible on both iOS and Android | All V1 features (reports, PDF, share, OS print, push, camera, scanning) at OS level; device verification pending |
| 7 | Platform-specific native work | Bluetooth printing (iOS BLE/MFi limits), PDF viewing on Android, push setup (APNs/FCM), universal/app links, biometric prompts |
| 8 | OS or hardware restrictions | Background execution, Bluetooth Classic on iOS, notification permission (Android 13+, iOS), scoped storage, camera quality on low-end phones |
| 9 | Online-only | Login, context, new Search, approvals, scanning lookups, AI |
| 10 | Offline-capable | Read cached results and downloaded PDFs (time-boxed), report library, preference changes, Smart Entry drafts (staging only) |
| 11 | Connection to backend | REST `/api/v1` through the FastAPI auth service (tokens) and Django (business APIs); never direct DB access (**Selected**) |
| 12 | Cross-device sync role | Consumer of the cloud read model; owner of user preferences and staging drafts; receiver of permission/revocation signals |
| 13 | Mobile reporting | Server data API + native UI for interactive; server or desktop-rendered PDF for printable (see the Reporting doc) |
| 14 | Extra backend capabilities | Manifest/run/output APIs, signed downloads, freshness status, device registry, push, org resolver, attachments, client-version gate (API-03…API-18) |
| 15 | Changes to Desktop PRD/architecture | Canonical record ids, document PDF export at posting (R3), approval states, label format, PageId definition, sync telemetry. See the Cross-Document Impact file |

## 3. Module-by-module discovery (prompt 1 §6)

| Module | Business purpose | Key roles | Mobile scenarios | Required screens | Actions | Information | Entry complexity | Backend dependencies | Security | Offline | iOS / Android | UX limits | Value | Class |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Masters | Reference data | Accountant, owner, sales | Look up a party or quality in the field | Lookup sheet, master card | Search, view, call/share | Name, codes, contact, GSTIN, balances | High (desktop) | Master sync, search API | Mask contacts and bank data | Read if approved | Both | Long forms | Medium | C |
| Inventory | Stock visibility | Owner, godown staff, supervisor | "Do we have 2,000 m of quality X in red?" | Stock report, piece drill | Filter, drill, share | Qty, metres, lots, pieces | Low (read) | Report engine, stock read model | Context-scoped | Read (short lease) | Both | Wide grids → cards | **High** | A / C |
| Purchases | Inward and supplier tracking | Purchase manager, owner | Check an inward, supplier outstanding | Inward register, bill PDF | View, share; approve later | Bills, inward metres, rates | High (entry) | Reports, PDF | Rates sensitive | Read | Both | — | High | C (D later) |
| Sales | Billing and dispatch | Sales, owner | Show an invoice to a customer; dispatch status | Sales register, invoice PDF | View, share, print | Bills, dispatches, outstanding | High (entry) | Reports, PDF | Price masking | Read | Both | — | **High** | A / C |
| Process / job work | Track material at processors | Supervisor, owner | At a dyeing unit: issued vs received | Pending-at-processor report | Filter by processor, drill | Metres, lots, ageing | Low (read) | Reports | — | Read | Both | — | **High** | A |
| Accounts | Money position | Owner, accountant | Outstanding before a party meeting | Outstanding, ledger PDF | View, share | Balances, ageing | High (entry) | Reports, PDF | **Sensitive**: permissions + masking | Read (short lease) | Both | Ledgers are long | **High** | C |
| Returns | Return tracking | Accountant | Check a return | Register | View | Returns | High | Reports | — | Read | Both | — | Low | C |
| Misc entries | Adjustments | Accountant | Rarely on mobile | — | View via reports | — | High | Reports | Audit | — | — | — | Low | F |
| Dashboard | At-a-glance health | Owner, managers | Morning check | Home | Tap KPI → report | KPIs, freshness | None | Summaries API, freshness | Context-scoped | Read snapshot | Both | 1 chart per card | **High** | A |
| Reports | All information | All roles | Everything above | Library, report, results, drill, document | Search, drill, export, share, print | Per manifest | Low | Report engine (#63) | Per report permission | Read cached | Both | Grid → cards | **Highest** | A |
| Administrator | Users, roles, settings | Admin | Get an alert; see devices | Devices list (own) | Revoke own device | Sessions | High | Auth, audit | Critical | Online | Both | — | Medium | F (C/E on mobile) |
| Settings | App behaviour | All | Theme, language, notifications | More | Toggle | — | Low | Preferences API | — | Offline-write (prefs) | Both | — | Medium | B |

## 4. Mobile-specific feature exploration (prompt 1 §7)

| Feature | User problem | Business value | Proposed workflow | Backend support | iOS | Android | Offline | Security | Complexity | Dependencies | POC? |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Barcode/QR scanning | Typing piece/lot codes is slow and error-prone | Faster lookups, fewer mistakes | Scan → canonical id → piece/stock card | Lookup by label id | Yes | Yes | No | Context check per lookup | Medium | Label format from desktop (MD-06) | **Yes** |
| Stock lookup | "Is it in stock?" away from the desk | Faster sales answers | Report with saved filters | Report engine | Yes | Yes | Short lease | Context-scoped | Low | Report APIs | No |
| Inventory verification | Stock mismatches | Accurate stock | Scan → count → submit for desktop approval | Write contract + approvals | Yes | Yes | Offline draft | Write integrity | High | ERP write contract (not V1) | Yes |
| Goods receipt confirmation | GRN delays at the gate | Faster inward | Open inward → confirm qty → approve | Approval command | Yes | Yes | No | Approval re-check | High | MD-02, MD-17 | Yes |
| Purchase approvals | Owner away delays purchases | Speed + control | Push → approval card → approve/reject + note | Approval states in ERP | Yes | Yes | No | Strong auth, audit | High | MD-02 | Yes |
| Sales order monitoring | Customers ask for status | Service | Status report | Reports | Yes | Yes | Read | — | Low | Reports | No |
| Invoice viewing | Need to show or send an invoice | Faster collection | Invoice → PDF → share | Output API | Yes | Yes | Read PDF | Audit shares | Medium | Reporting POC | Yes |
| Payment status / outstanding | Collection follow-up | Cash flow | Party card → outstanding → ledger PDF | Reports | Yes | Yes | Short lease | Masking | Low | Reports | No |
| Production progress | Material at processors is invisible | Less delay and loss | Processor report + ageing | Reports | Yes | Yes | Read | — | Low | Reports | No |
| Quality inspection capture | Defects not recorded with proof | Claims, quality | Photo + defect form → staging | Attachments, new entity | Yes | Yes | Offline draft | Storage, PII in photos | High | R2, new schema | Yes |
| Photo/document attachments | Paper proof gets lost | Traceability | Attach to a record | Object storage | Yes | Yes | Offline draft | Signed URLs, scanning | Medium | **R2 purchase** (#48) | Yes |
| Notifications | Owner misses events | Faster response | Push → deep link | Push service, device registry | APNs | FCM | n.a. | No data in payload | Medium | MD-07 | Yes |
| Manager approvals (inbox) | Approvals scattered across calls and paper | One place to decide | Inbox tab → approval card → decision with reason | Generic approval command API + ERP approval states | Yes | Yes | No | Re-check permission, version, freshness; audit | High | MD-02, MD-17, MD-07 | Yes |
| Quick master lookup | Need party phone/GSTIN | Convenience | Search in filters and lookup | Search API | Yes | Yes | If approved | Masking | Low | — | No |
| Mobile dashboards | Owner wants a summary | Daily habit | Home KPIs | Summaries + freshness | Yes | Yes | Snapshot | Context | Medium | F11 | No |
| Branch / outlet monitoring | Multi-branch owners | Control | Context switch + compare | Reports | Yes | Yes | Read | Context grants | Low | — | No |
| PDF report access | Printable documents on the go | Owner-approved requirement | Output job → viewer | Output API | Yes | Yes | Read | Signed URLs | Medium | Reporting POC | **Yes** |
| Mobile printing | Print at a client site | Convenience | OS print; BT printer later | PDF | AirPrint | Android Print | File | — | Low (OS) / High (BT) | Printer models (MD-13) | BT: Yes |

**Recommendation based on value, not feature count:** V1 mobile should do reports, dashboard and PDF documents excellently. Everything else waits for an owner decision and its prerequisite (write contract, label format, storage purchase, AI approval).
