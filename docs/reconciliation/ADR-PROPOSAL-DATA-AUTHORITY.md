# ADR (proposed): one authoritative transaction source per company per deployment

- **Date:** 21 Dec 2026
- **Status:** **Architectural direction approved** (Sathvik, 21 Dec 2026). This ADR text is completed for review. **Implementation and migration are not authorized**: no synchronization or accounting-authority change happens until a separate authorization. On acceptance it moves to `docs/adr/NNNN-data-authority-per-company.md` with a row in `docs/DECISIONS.md`.
- **Deciders:** Sathvik (owner); the Desktop ERP developer for the Desktop-side contract.
- **Related:**
  - OD-05 / C-04 (approved direction);
  - DECISIONS #01, #04, #61, #63, #66;
  - `docs/DESKTOP-SYNC.md`, `reference/DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md`;
  - spec: `Desktop_ERP_…/core/HLD.md` §4 and `Web_ERP_…/core/HLD.md` §4;
  - NFR N09, N10, N16.

## Context

- **Desktop ERP** keeps its books in SQL Server on the customer's site and must work offline (Desktop PRD: "not dependent on cloud for local transactions").
- **Web ERP** keeps its books in the cloud (Web PRD: "PostgreSQL cloud authority… Not dependent on Desktop").
- **Mobile** never owns business records (#04: no ERP business writes in V1).

The owner approved one rule: a company's books have exactly one writer per deployment.

The danger it prevents: if the same invoice could be created both on the Desktop and in the Web ERP, two offline edits would produce two different ledgers. In accounting, "merge both" is not a safe answer: stock valuation, GST returns and posted vouchers would disagree, and no automatic rule can say which one is true.

## Options

1. **One authority per company per deployment (chosen).**
   - Simple, auditable, and the same as how the Desktop and Web HLDs already describe ownership.
   - Cost: a company cannot be edited in both Desktop and Web ERP at the same time. Moving between them is a planned cutover, not a toggle.
2. **Multi-master with merge (CRDT or last-writer-wins).** Rejected.
   - Merging accounting documents breaks posting invariants: double stock issue, voucher numbering, closed periods.
   - It is hard to test and impossible to explain to an auditor.
3. **Split authority by module (e.g. inventory in the cloud, accounts on the Desktop).** Rejected for V1.
   - Cross-module rules (a stock issue posts a ledger entry) would then cross two databases and the network.

## Decision

### 1. Authority modes (recorded per company in the platform registry)

| Mode | Business-record writer | Cloud holds | Who may write in the cloud |
|---|---|---|---|
| `desktop_local` | Desktop SQL Server | Nothing for that company | — |
| `desktop_connected` | Desktop SQL Server (still primary) | Read projections for reports and Mobile, plus cloud-owned app data (preferences, favourites, drafts, AI credits) | Only cloud-owned app data; **never** business records (#04) |
| `cloud` (pure Web ERP) | Cloud PostgreSQL | The books | Web ERP, through its own APIs |

- `company.authority` and `company.authority_epoch` live in the control plane (tenant registry, #62).
- **Every write API checks the mode.** A Web ERP write for a company whose authority is `desktop_*` is refused with `409 AUTHORITY_ELSEWHERE`. The same rule applies in reverse, through the connector.

### 2. Same customer, both products

- One customer may run **company A on the Desktop and company B on the Web ERP**.
- One company never has two writers.
- Reports can combine A and B read-only (A from projections, B from the cloud), and every figure is labelled with its freshness.

### 3. Changing a company's mode (cutover), owner-approved per event

1. Freeze writes at the current authority (the Desktop shows "migration in progress").
2. Run a final sync and verify it: document counts, ledger totals per account and period, stock quantities and values, a checksum per batch.
3. Record the new `authority` and increment `authority_epoch`, with an audit entry naming who approved it.
4. Unfreeze at the new authority. Writes still arriving from the old authority, tagged with the previous epoch, are rejected and parked for review. They are never applied.

Rollback is the same procedure in reverse. Cutover is a tested runbook, not a button.

### 4. Synchronization (only in `desktop_connected`)

- **Direction:** business records flow Desktop → cloud only. Cloud-owned data flows cloud → Desktop only as **control-class commands** (e.g. "report favourites changed"). No business commands in V1.
- **Outbox (Desktop side):** the business transaction and its outbox event are written in the **same** SQL Server transaction (`docs/DESKTOP-SYNC.md`). There are no half-documents.
- **Inbox (cloud side):** each event is applied once.
  - The `event_id` is stored in a processed-events table, the same pattern as Core's `identity.ProcessedEvent`.
  - A replayed event is acknowledged and skipped.
- **Global identifiers:**
  - `company_id` (UUID from the platform registry);
  - `site_id` (the Desktop installation);
  - `source_epoch` (increments when the Desktop database is restored from backup);
  - `entity_id` (stable per record);
  - `event_id` (UUID per change).
- **Ordering and versioning:**
  - a sequence number per site;
  - a version per entity.
  - The cloud applies an entity change only if its version is higher than the stored one, so late or out-of-order events cannot overwrite newer state.
  - A gap in the site sequence pauses that site's stream and raises an alert.
- **Conflicts:** none for business records, because there is one writer by construction. For cloud-owned app data: optimistic versioning (`409` on a stale version), resolved by the user.
- **Offline:** the Desktop keeps working and its outbox grows. On reconnect it sends in order, with bounded exponential backoff and jitter. After N failures the event goes to a dead-letter queue with an alert. Retries are never infinite.
- **Restore from backup:** a new `source_epoch` triggers a fresh snapshot and a watermark. Projections are rebuilt, never patched.

### 5. Reconciliation and audit

- **Nightly reconciliation per company:**
  - counts and totals per document type and period: Desktop vs projection in connected mode; ledger vs sub-ledgers in cloud mode;
  - a mismatch raises an alert and blocks the "data is current" badge.
- **Audit:** every event records source site, epoch, actor, time and checksum. Every authority change and cutover is audited.

### 6. Financial periods and posting

- **Closed periods are enforced by the authority.** In connected mode the cloud never re-opens a Desktop period.
- **Back-dated documents** that arrive by sync are applied, because the Desktop accepted them, and they are flagged in reconciliation.
- **Duplicate prevention:** a unique `(company_id, document type, document number, financial year)` in the cloud projection, plus inbox deduplication by `event_id`.

### 7. Transaction ownership (summary)

| Record type | `desktop_local` | `desktop_connected` | `cloud` |
|---|---|---|---|
| Vouchers, invoices, stock movements, postings, masters | Desktop writes | Desktop writes; cloud reads projections | Web ERP writes |
| Report snapshots, preferences, favourites, AI and Smart Entry drafts, export jobs | — | Cloud writes (cloud-owned app data) | Cloud writes |
| AI credits, entitlements, identity, sessions | Shared platform | Shared platform | Shared platform |
| Communication delivery records (OD-19) | Shared platform (if the Desktop is connected) | Shared platform | Shared platform |

Communication and AI records never change accounting records. Resending an invoice never creates a document or a posting.

### 8. Backup, rollback and recovery

| Concern | Requirement | Owner and evidence |
|---|---|---|
| Desktop books (`desktop_*`) | Backups of the site's SQL Server are owned by the customer site and the Desktop ERP product (Desktop spec `supporting/SQL_SERVER_INSTALLATION_BACKUP_RECOVERY.md` is still a template). The cloud is **not** a backup of the Desktop books. | Desktop ERP developer; to be defined in the Desktop pack |
| Cloud projections | Rebuildable from the source by a fresh snapshot with a new watermark (`reference/V1-ARCHITECTURE-LOCK-PACK-17DEC.md:181`); never patched by hand | Platform |
| Cloud-owned app data and `cloud` books | PostgreSQL point-in-time recovery. Targets from NFR N10: RPO ≤ 5 minutes and RTO ≤ 4 hours for a database incident (`docs/NFR-SLO.md:14`). Monthly restore drill (`docs/OBSERVABILITY-RECOVERY.md:27`) | Platform. Targets, **not** measured yet |
| Desktop restored from an older backup | A new `source_epoch` means the cloud discards projections and re-snapshots. Events from the old epoch are parked, never applied | Connector + cloud inbox |
| Cutover rollback | Allowed only inside the cutover window and before the new authority accepts its first business write. After that, going back is a new cutover in the other direction. A full verified backup of **both** sides is required before step 1 of any cutover | Runbook (to be written; not authorized yet) |
| Partial cutover failure | If verification (counts, totals, checksums) fails, authority does **not** move; the old authority is unfrozen; the incident is recorded | Runbook |
| Recovery drills | Cutover and restore drills run on synthetic data (#55) before any real customer cutover | Platform + Desktop ERP developer |

## Consequences

- **Easier:** correct books; simple audits; Desktop offline work is untouched; Mobile stays read-and-draft only.
- **Harder:**
  - a customer cannot edit one company in both products at once;
  - moving a company between products needs a runbook and a quiet window.
- **Follow-up tasks (each needs its own approval):**
  - `company.authority` in the registry;
  - the authority check on write APIs (only when Web ERP exists);
  - the cutover runbook and its drill;
  - the reconciliation job.
- **How we would know it was wrong:** customers repeatedly need concurrent Desktop and Web editing of one company. Then revisit with option 3 for a narrow module, under a new ADR.

## Tests required (before any of this is implemented)

- A write to a company whose authority is elsewhere → 409, and nothing written.
- A replayed event → applied once.
- Out-of-order events → final state equals in-order state.
- A sequence gap → the stream pauses and an alert fires.
- A stale-epoch event after cutover → parked, not applied.
- Restore with a new epoch → full rebuild; totals equal the source.
- A back-dated sync into a closed period → flagged.
- A reconciliation mismatch → badge blocked.
- All of the above run on synthetic fixtures (#55): no real data.
