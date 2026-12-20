# Desktop-to-Mobile Feature Mapping

> Discovery pack file. **The Desktop ERP source is not available**, so the mapping uses the owner's module list, PRD.md "Domain" and DOMAIN-REPORTING. All mappings are **Proposed** and provisional until the Desktop ERP module and screen list arrives (MD-17, MD-20).
> Availability: **Full** · **Simplified** · **Read-only** · **Approval-only** · **Notification-only** · **Desktop/Web only** · **Deferred** (future release).
> V1 rule (Selected): mobile reads ERP data and stages app-owned data; **no ERP writes** (DECISIONS #04).

| Module | Desktop operations (typical) | Mobile availability | Mobile operations | Reuse from desktop / backend | Notes |
|---|---|---|---|---|---|
| **Masters** (party, item, quality, design, colour, unit, process house) | Create, edit, merge, deactivate | **Read-only** (lookup) | Search and view a master; use it as a filter value; call or WhatsApp a party from its card | Master data via sync (Change Tracking, #01) | Creation stays desktop. Party contact data is personal data: masking rules (SEC-10) |
| **Inventory** (stock, lots, pieces, opening, adjustment) | Stock entry, adjustment, transfers | **Read-only**; scanning **Deferred** | Stock by item/quality/lot/godown; piece drill with quality, design, colour, metres; scan-to-lookup later | Stock reports from the report engine | Cycle count / verification = Deferred (needs an ERP write contract) |
| **Purchases** (Grey Purchase Inward, Finish Purchase Inward, Opening Inward) | Bill/inward entry, GRN | **Read-only** + **Approval-only** (Deferred) | Inward registers, purchase bills (PDF), supplier outstanding; approval or GRN confirmation later | Reports + PDFs | Approvals only if the desktop has an approval state (MD-17) |
| **Sales** (Grey/Finish/Piece Sales Bill; dispatch details) | Order, bill, dispatch entry | **Read-only** | Sales registers, dispatch status, invoice PDF share, party outstanding | Reports + invoice PDF (R3 or server PDF) | Sales entry stays desktop in V1 |
| **Process / Job work** (Issue To Dyeing, Rec From Dyeing, Issue To Job, Rec From Job, Cut-pack) | Issue and receive entries | **Read-only** | Pending-at-processor reports, received vs issued metres, ageing | Reports | Strong mobile value for supervisors visiting dyeing/job units |
| **Accounts** (vouchers, ledgers, outstanding, GST) | Voucher entry, reconciliation, GST preparation | **Read-only** | Ledger statement PDF, outstanding, payment status, GST summary view | Reports + PDFs | Voucher entry, reconciliation and GST filing stay desktop |
| **Returns** | Sales and purchase returns entry | **Read-only** | Return registers | Reports | Entry desktop |
| **Miscellaneous entries** (stock adjustment, misc vouchers) | Entry | **Desktop/Web only** (view: Read-only) | View via reports | Reports | Audit-sensitive |
| **Dashboard** | Desktop dashboard | **Full (mobile-first)** | KPI cards, freshness, favourites, alerts | Report summaries (F11) | Mobile-first by nature |
| **Reports** | Full report system with grids, print, export | **Full (mobile-optimized)** | Library, filters, Search, summary, cards/grid, drill, PDF, Excel, share, print | Same report definitions and manifests (F03) | Core of mobile V1 |
| **Administrator** (users, roles, permissions, company setup, communication settings) | Full admin | **Desktop/Web only**; mobile **Read-only** for an admin's own view, **Notification-only** for alerts | See own permissions, signed-in devices; receive security alerts | Permission model, audit | Security-critical admin needs a large screen and full audit |
| **Settings** | ERP configuration, control panel | **Simplified** (app-level only) | Theme, language, notification preferences, default context, sign out / sign out all, sync status | — | ERP control-panel settings stay desktop |
| **AI (PRD F12)** | — | **Deferred** (MD-01) | AI-01/02/03 | See AI requirements file | Not part of the owner's 11-module list |

## Operations by availability (summary)

| Availability | Operations |
|---|---|
| Full | Dashboard, report library, interactive reports, PDF view/share, context switching |
| Simplified | Excel export, OS printing, app settings, column chooser |
| Read-only | Masters lookup, stock, purchases, sales, process/job work, accounts, returns, GST view |
| Approval-only (Deferred) | Purchase approval, GRN confirmation, Smart Entry staging approval (if AI approved) |
| Notification-only | Sync failure, permission change, report/output ready, security alerts |
| Desktop/Web only | All ERP entries, master maintenance, admin, control panel, report design, GST filing, year-end |
| Deferred | Scanning, Bluetooth printing, inventory verification, attachments, quality inspection, approvals inbox, AI |

## Mobile-specific workflows that improve operations (Proposed)
1. **Processor visit**: a supervisor at a dyeing or job unit opens "pending at this processor" and checks metres issued vs received, piece by piece.
2. **Party visit / collection call**: open the party card → outstanding → ledger PDF → share on WhatsApp → log the share.
3. **Owner morning check**: Home freshness + KPI cards → tap → filtered report.
4. **Godown lookup** (after the scanning POC): scan a piece label → piece detail with quality, design, colour, metres, lot and location.
