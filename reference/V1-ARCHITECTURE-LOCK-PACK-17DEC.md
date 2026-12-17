# iSolutions V1 Architecture Lock Pack

Written 17 Dec 2026 (IST). Second review. It corrects the first review (`V1-ARCHITECTURE-REVIEW-17DEC`) and answers the six outstanding items.

**Labels on every decision**
- **APPROVED**: Sathwik already chose it.
- **RECOMMENDED**: my proposal, needs approval.
- **VERIFIED**: checked against a named source in this session.
- **UNVERIFIED**: an assumption, or engineering knowledge I did not source-check this session. Prove it in the proof-of-concept (PoC).

Nothing here is measured. Nothing authorizes a purchase, live client data, or scope lock.

---

## 0. What I am changing from the first review, and what I could not do

1. **Capture strategy reversed for documents.** Review 1 said Change Tracking for everything. After comparing properly, documents go through a **transactional outbox**. Masters and permissions stay on Change Tracking. Reasons in section 1.
2. **Scope placement withdrawn.** Review 1 put F09 Sharing in V1.5 and F11 BI and F12 AI in V2. You did not approve that. **Those placements are withdrawn.** All of F03 to F12 and mobile printing stay in V1 (section 8). What I can do is flag the capacity risk and propose sequencing inside V1.
3. **I could not get an official Azure quotation.** The Azure Retail Prices API is blocked from my workspace (the network proxy returned HTTP 403 for `prices.azure.com`), and the web fetch tool returned a generic cached price list that ignored my filter. So **every Azure unit price in this pack is UNVERIFIED.** What I built instead: a formula-driven budget workbook where you paste real quotes, and the exact lookups (section 5.4). Two ways to unblock me: paste the results, or ask your Team admin to allow `prices.azure.com` under Organization settings, Capabilities.

---

## 1. Capture strategy: Change Tracking, outbox, or both

### 1.1 What each one really does

| Question | Change Tracking (CT) + .NET worker | Transactional outbox + .NET worker |
|---|---|---|
| What is recorded | Only the **primary key** of changed rows and the kind of change. The worker then reads current data. UNVERIFIED but well known | A full business event written by the ERP itself, in the **same transaction** as the business rows |
| Atomic publication of invoice header, lines, taxes, stock and ledger | Not natively. Changes are per row, so the worker must regroup them into a document and read them consistently | **Yes by construction.** The event and the business rows commit together or not at all |
| Deleted child row (a removed invoice line) | CT gives only the child's key. The row is gone, so its parent cannot be looked up. Works only if the child's primary key **contains the parent key** | The event names the document and carries the full new version, so a removed line simply is not in it |
| Parent-key identification | Needs composite child keys and a mapping per table | Not needed, the event is already per document |
| Intermediate states | Lost. Three edits between polls look like one change (net changes) | Kept, one event per posting |
| Business meaning (posted, cancelled, reversed) | Not available, only "row changed" | Explicit event type |
| Captures writes made outside the app (scripts, imports, DBA fixes) | **Yes, any write** | **No.** A write that skips the outbox is invisible. This is the main risk |
| Stock and ledger postings | Separate tables, replicated independently, so they can arrive out of step with the invoice | Carried **inside** the document event, so the cloud never sees an invoice without its postings |
| Schema changes | Adding columns is fine. Changing a primary key means disabling CT on that table. UNVERIFIED details | Event carries `schema_version`, so old and new events can coexist |
| Offline operation | Cloud offline: CT history is kept only for the retention period. Longer than that forces a rebuild | Events wait in the outbox until acknowledged, so there is **no expiry cliff** |
| Replay | From a saved version, within retention | From a saved sequence number, as far back as the outbox is kept |
| Reconciliation | Compare counts and sums | Same, plus a gap check on the event sequence |
| Source database impact | Small, but it adds work to every write on tracked tables | One extra insert per posting, plus payload size. Measure both |
| Desktop code change | Very little | Real work in the posting code |

**What it means:** CT answers "which rows changed?". An outbox answers "what business thing just happened?".
**The whole point:** a half-synced invoice is the worst failure in this product. Only a design where the invoice and its postings travel as one unit prevents it by construction. The saving in desktop code is not a reason to accept that risk, and the desktop is still being written, so the cost of adding it now is lowest.

### 1.2 Pitfall you must design for in the outbox (UNVERIFIED, test in PoC)

Identity numbers can commit **out of order**. A reader that remembers "I processed up to id 500" can skip id 498 if it commits later. Safe fix: give each outbox row a `rowversion` column and have the worker read only rows **below** `MIN_ACTIVE_ROWVERSION()`, which is SQL Server's lowest still-uncommitted version. Order by that value.

### 1.3 Recommendation per entity type (RECOMMENDED)

| Entity | Capture path | Why |
|---|---|---|
| **Masters**: party, item, fabric, shade or design, godown, tax and HSN rates, unit conversions, company, branch, outlet, financial-year calendar, print templates | **Change Tracking** | Current-state data, low volume, edited from many screens and scripts. CT catches any write. A missed master edit silently corrupts every report, so bypass-proof capture wins |
| **Users, roles, grants, active flag, credential version** | **Change Tracking**, polled every few seconds, plus a cloud-side deny list (section 4) | Must also catch admin script changes. Small tables, cheap to poll fast |
| **Posted documents**: sales and purchase invoices, challans in and out, orders, receipts and payment vouchers, debit and credit notes, journal vouchers, stock adjustments, opening balances | **Outbox, full-document snapshot event** | Atomic publication, child deletes solved, business meaning kept, offline safe |
| **Ledger and stock postings** | **Inside the document event.** Posted rows are immutable. Corrections are new reversal documents | The desktop calculates, the cloud only sums what the desktop posted. No recalculation in the cloud |
| **Cancellations and reversals** | Outbox event of type `cancelled` or `reversed`, carrying the reversal postings | Business meaning |
| **Drafts, unposted work** | **Not replicated** (RECOMMENDED, needs desktop developer agreement) | Removes half-finished data and most delete cases from the cloud |
| **Daily control totals** (counts and sums per company per day) | **Connector query**, not a capture path | Reconciliation, catches documents that bypassed the outbox |

**Final synchronization mechanism, in one paragraph:** the ERP writes every posted document and its postings in one SQL Server transaction together with an outbox event. A .NET worker beside SQL Server reads committed outbox events in rowversion order and masters and permissions through Change Tracking, then sends batches over outbound HTTPS. The cloud stores each batch durably, acknowledges it, and applies each document in one PostgreSQL transaction, keeping only the newest version. Nightly control totals catch anything that slipped past.

### 1.4 How the evaluated concerns are handled

- **Atomic publication:** one outbox event per document, one PostgreSQL transaction per document on arrival. A report sees the old document or the new one, never a mix.
- **Deleted child records:** document events replace the whole child set. Masters' children use composite keys that include the parent.
- **Stock and ledger:** travel inside the document. Cloud totals are sums of posted rows.
- **Schema changes:** additive only within a major version. Events carry `schema_version`. The worker reads only allowlisted columns. A new major version runs beside the old one.
- **Offline operation:** the desktop never waits for the cloud. Outbox grows, the worker drains on reconnect. Alert when the oldest unsent event passes 1 hour.
- **Replay:** the cloud keeps `last_applied_sequence` per site. A site can request resend from any sequence.
- **Duplicates and out of order:** apply only if the incoming `doc_version` is newer. Applying the same batch twice gives the same result.
- **Reconciliation:** nightly control totals per company, per day, per document type. A mismatch marks that day "reconciling", triggers resend of that day, and shows an as-of warning on affected reports.
- **Initial load:** record the starting point, copy a consistent snapshot in batches, then replay everything after it.
- **Source impact:** budgeted as at most 10% write regression (hypothesis). Measure with and without the worker on masked data.

### 1.5 Outbox shape the desktop developer must provide (illustrative T-SQL)

```sql
CREATE TABLE sync.Outbox (
  Seq          bigint IDENTITY(1,1) NOT NULL,
  RV           rowversion NOT NULL,                 -- ordering watermark
  TenantId     uniqueidentifier NOT NULL,
  EntityType   varchar(40)  NOT NULL,               -- 'SalesInvoice', ...
  DocKey       varchar(80)  NOT NULL,               -- type|company|FY|number
  DocVersion   int          NOT NULL,               -- +1 on every change
  EventType    varchar(20)  NOT NULL,               -- posted | revised | cancelled
  SchemaVer    smallint     NOT NULL,
  PayloadJson  nvarchar(max) NOT NULL,              -- header, lines, taxes, postings
  CreatedUtc   datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT PK_Outbox PRIMARY KEY (Seq)
);
-- worker read (safe watermark):
-- SELECT TOP (@n) * FROM sync.Outbox WHERE RV < MIN_ACTIVE_ROWVERSION() AND RV > @lastRV ORDER BY RV;
```

Rules: one posting service writes business rows, postings and the outbox row in **one transaction**. Direct SQL edits to posted data are forbidden and audited. Acknowledged events are deleted only after a retention window (start with 30 days).

### 1.6 Change Tracking rules the desktop developer must follow

Every tracked table has a primary key. Child tables use a **composite key that starts with the parent key**. Snapshot isolation enabled on the database. CT retention set to at least 14 days with automatic cleanup. No truncate or partition switching on tracked tables (behaviour UNVERIFIED, test). A `credential_version` integer on users (section 4). **VERIFIED:** Change Data Capture needs Standard or Enterprise edition, which is why it is not used. **UNVERIFIED:** CT works on all editions, confirm on Microsoft's editions page before promising it to clients.

### 1.7 Rejected options

- **CT for everything** (review 1): leaves the half-synced invoice problem to clever grouping code.
- **Outbox for everything:** masters edited by scripts would drift silently.
- **CDC:** edition requirement (VERIFIED), log reader load.
- **SymmetricDS:** triggers on business tables, Java at each site, harder rollback.

**Residual risk:** the outbox depends on discipline. The nightly control totals and a test that every posting code path writes an event are the controls.

---

## 2. Dynamic reporting and query compatibility

### 2.1 The two options compared

| | Reviewed dual-dialect SQL | Database-independent typed report definition plus our own query compiler |
|---|---|---|
| Expressiveness | Full. Aging, running balances, window functions, unit conversions all possible | Limited to what the definition language supports. Real textile reports will exceed it |
| Build effort | Low, but each report is written twice | High: we build and maintain a **compiler**, which is a translator by another name |
| Main risk | Two versions drift apart | The compiler gets a bug that affects every report, and pressure to add "raw SQL" escape hatches |
| Safety | Every query reviewed and tested before release | Safer against injection by design, riskier on semantics |
| Fits "no unreliable runtime translator" | Yes, nothing is translated at runtime | Only if the grammar is closed and small |

### 2.2 Recommendation (RECOMMENDED)

**Use both layers, but build only the cheap one in V1.**

1. **Report manifest (database-independent, shared by every client).** Describes the report in business terms: id, title, who may open it, typed filters, columns, sorting, grouping and totals, share and export options, print layout, and which engine definitions exist.
2. **Reviewed native query definitions per engine.** The PostgreSQL one runs in the cloud. The T-SQL one runs on the desktop or at the source. No runtime translation, ever.
3. **Parity gate in CI.** Both definitions run against the same golden fixture. Results must match on money, quantity, dates, null ordering, sorting and aggregates.
4. **Shared report execution API for web and mobile:** one endpoint, `run report <id>` with typed parameters. The desktop reads the same manifest to draw its filters and columns, then runs its own T-SQL.
5. **A typed declarative builder** (so business users create reports without SQL) is **not built in V1.** Build it only if, after 20 real reports, maintaining two definitions costs more than building the compiler (trigger, UNVERIFIED threshold: more than 20% of report defects come from dialect drift).

**What "dynamic" means honestly:** reports and filters are configuration-driven and appear everywhere without app releases. **No client or business user ever submits SQL.** Fully self-service report building by non-developers is a later capability and needs separate approval.

### 2.3 Configure once from a business perspective: the six steps

Illustration: "Fabric stock by godown".

1. **Business request.** The owner or Mama fills one form: title, who can see it (roles, companies, branches), filters wanted (date, godown, item group, shade), columns, totals, an example of expected numbers.
2. **Manifest.** A developer turns it into one manifest file.

```yaml
id: stock.fabric_by_godown
version: 3
title: {en: "Fabric stock by godown", hi: "गोदाम के अनुसार कपड़ा स्टॉक"}
permissions: {roles: [owner, store_manager], scope: [company, branch]}
parameters:
  - {name: as_of, type: date, required: true}
  - {name: godown_id, type: id_list, required: false}
  - {name: item_group_id, type: id_list, required: false}
columns:
  - {name: item_name, type: text}
  - {name: shade, type: text}
  - {name: qty_meters, type: decimal, scale: 3, total: sum}
  - {name: qty_taka, type: integer, total: sum}
sort: [{column: item_name, nulls: last}]
page: {mobile: 50, web: 100, keyset: [item_name, item_id]}
engines: {postgres: sql/stock_fabric_by_godown.pg.sql, mssql: sql/stock_fabric_by_godown.mssql.sql}
outputs: {excel: true, pdf: true, print: true, share: true}
```

3. **Two reviewed queries** (one per engine) written to the manifest's contract.
4. **Review and parity gate.** A second person approves. CI runs both on the golden fixture and compares.
5. **Publish.** The manifest is released to the report registry.
6. **Appears everywhere.** The report list API (filtered by the user's permissions) returns it. Web and mobile draw the screen from the manifest and call the shared execution API. The desktop reads the same manifest and runs its T-SQL. No app-store release is needed unless the manifest needs a new filter or column **type**.

**Who owns what:** the business owner owns meaning and acceptance, the desktop developer owns the T-SQL, our team owns the PostgreSQL query and manifest, one named reviewer owns the parity gate.

**Report classes that must not run from the cloud copy:** data not replicated, desktop-only calculations, anything needing same-second freshness. Those run on the desktop or source-side and are labeled.

---

## 3. Cloud capacity and the three PostgreSQL options

### 3.1 What decides it: the cloud database is mostly a rebuildable copy

The system of record is the client's SQL Server. If the cloud read model is lost, it can be **rebuilt** by resynchronizing from the source. What cannot be rebuilt is cloud-owned data: preferences, audit, sessions, report manifests, share links, deny lists, communication audit. That data is small and must be backed up properly. So the extra value of managed point-in-time restore is smaller than it first looks, but resync needs every client's connector online and takes hours at 10 million rows. UNVERIFIED, test the rebuild time.

### 3.2 Comparison (all costs UNVERIFIED, see 5.4)

| | Managed PostgreSQL (Option A) | Self-managed on 4 GiB VM | Self-managed on 8 GiB VM |
|---|---|---|---|
| Cost projected from your supplied numbers | ₹4,656 pre-tax, about ₹5,494 with 18% GST, **over** | Derived about ₹3,065 pre-tax, about ₹3,620 with GST, **fits** | ₹4,682 pre-tax, about ₹5,525 with GST, **over by about ₹525** |
| RAM available for the database cache | Managed B1ms has 2 GiB (UNVERIFIED) | About 1 GiB for PostgreSQL after the app stack | About 4 to 5 GiB for PostgreSQL and file cache |
| Backups and patching | Provided (UNVERIFIED details) | You build and test them | You build and test them |
| Who gets the 2 am call | Partly Azure | Sathwik | Sathwik |
| Performance risk | CPU credits plus small RAM | **High** at 1M to 10M row reports, memory squeezed | Lowest of the three |
| Risk to data | Lowest | Highest if restore is never drilled | Same as 4 GiB, mitigated by a restore drill |

### 3.3 Recommendation today (RECOMMENDED, conditional)

**Provisional pick: self-managed PostgreSQL on the 8 GiB VM, if the official quote including GST is at or below ₹5,000.** Reporting performance depends mostly on RAM for cache, and 8 GiB gives it. **Fallback for the pilot: self-managed on 4 GiB,** with hard limits (pilot caps below, large exports as background jobs, 10-million-row reports tested but not promised). **Reject managed PostgreSQL for V1** unless the quote surprises, because it is the most expensive per unit of RAM and keeps you over budget.

Levers to bring 8 GiB under ₹5,000, each needing a quote and your approval (UNVERIFIED): the Arm-based B2ps_v2 size, a 1-year reservation (a commitment, so it is a stakeholder decision), Central India versus South India (the unofficial tracker showed about a 2x price gap), trimming the non-VM items (monitoring, snapshots).

**Do not equate a low price with production readiness.** A VM that costs ₹3,600 and fails the 10M-row benchmark, or has an untested backup, is not ready. Readiness is the benchmarks and drills in section 9.

### 3.4 Realistic resource budget (starting values, UNVERIFIED)

| Component | 4 GiB VM | 8 GiB VM |
|---|---|---|
| Operating system and Docker | 0.5 GB | 0.5 GB |
| Nginx | 0.05 GB | 0.05 GB |
| Django plus DRF, 2 workers | 0.45 GB | 0.6 GB (3 workers) |
| FastAPI ingestion | 0.2 GB | 0.25 GB |
| Redis cache, evictable | 0.1 GB | 0.25 GB |
| Redis broker, no eviction (or Postgres job table only, section 11) | 0.1 GB | 0.1 GB |
| Celery, concurrency 2, prefetch 1 | 0.4 GB | 0.6 GB |
| PostgreSQL (shared buffers plus connections) | 1.0 GB | 2.0 GB |
| Free for page cache and export spikes | about 1.2 GB | about 3.4 GB |

Excel export is the main memory spike. Exports stream in chunks, row-capped, one or two at a time. Set Docker memory limits on every container so one runaway process cannot take the host.

**Burstable VM risk:** B-series machines run on CPU credits. When the credits run out, the VM is throttled to its baseline and everything slows at once. Alert on the credit metric. The baseline percentage for these sizes is UNVERIFIED.

### 3.5 Concurrency assumptions and capacity boundaries (HYPOTHESES to confirm with Mama's client list)

| Scenario | Tenants | Named users | Concurrent interactive | Concurrent exports | Sync batches |
|---|---|---|---|---|---|
| Low | 1 to 2 | up to 10 | 3 | 1 | 1 per tenant every 5 s |
| Expected pilot | 3 to 5 | up to 30 | 10 | 2 | same |
| 10x stress | 30 to 50 (test only) | 300 | 100 | 20 | same |

**Boundary to state to clients and partners:** the V1 pilot is built for the expected row, not the stress row. If the stress row is a business goal, that is a cost decision, not a tuning problem.

### 3.6 Benchmark plan (cheap tools)

1. **Synthetic data:** textile-shaped generator for 1M and 10M rows (parties, lots, challans, invoices, postings), masked, no real data.
2. **API load:** k6 or Locust scripts: ordinary report page, filtered report, export start, permission change under load.
3. **Database:** `pgbench` for baseline, `pg_stat_statements` and `auto_explain` to find slow queries, `EXPLAIN (ANALYZE, BUFFERS)` on every manifest query.
4. **Sync:** a replayer that sends 100k documents with duplicates and out-of-order batches. Measure lag p95 and p99.
5. **Source impact:** run a standard desktop posting script against SQL Server with and without the worker. Record the p95 difference.
6. **Resource watch:** CPU credits, memory per container, disk IOPS, connection counts.
7. **Pass and fail:** targets in section 9. A target missed twice at expected load means the next VM size, re-costed.

---

## 4. Authentication and permissions

### 4.1 Constraints

Reuse existing ERP usernames and passwords. **Do not replicate password hashes or anything equivalent.** Handle password changes, inactive accounts, company, branch and outlet scope, and live permission removal, including when the ERP is offline.

### 4.2 Options for password verification

| Option | Idea | Problem |
|---|---|---|
| Cloud stores credentials | Separate cloud passwords | Not "existing ERP password", and a new credential store to defend |
| Cloud forwards the plaintext password to the site | Cloud asks the connector to verify | The cloud sees plaintext passwords. Rejected |
| PAKE verifier (SRP or OPAQUE) replicated | Cloud stores a derived verifier | Still a password-derived secret in the cloud. Conflicts with the intent. Not for V1 |
| **Site-verified login with end-to-end encrypted relay (RECOMMENDED)** | The app encrypts the password to the **site connector's public key**. The cloud only relays ciphertext. The connector verifies against SQL Server with the desktop's own verification routine and returns a signed result. The cloud then issues its own session | New component to build and test, and **sign-in needs the office connector online** |

**Desktop contract addition:** a function `VerifyCredential(username, password)` returning `ok`, `user_id`, `active`, `credential_version`, with lockout after repeated failures done at the site. The cloud also throttles by IP and by user.

### 4.3 Sessions, revocation and the two timers

- **Access token:** 5 to 10 minutes. **Refresh token:** rotating, stored hashed in the cloud, bound to the device.
- The session stores the user's `credential_version` at issue time. The desktop increments `credential_version` on password change, admin reset, deactivation or role change that must force sign-in. It reaches the cloud through Change Tracking in seconds.
- **All-device logout after a desktop password change:** when the cloud sees a newer `credential_version`, it deletes all refresh tokens for that user. Every request also compares versions (cached 30 to 60 seconds), so every device fails at its next request, within sync lag plus cache time.
- **Inactive account:** the same path. `active = false` deletes tokens and denies new requests.

**Two different timers, which people confuse**

| | Inactivity logout | Authorization lease |
|---|---|---|
| Question it answers | "Is the person still at the device?" | "How long may the cloud trust its last permission snapshot from the source?" |
| Starting values (RECOMMENDED, tune with clients) | Web 15 min idle, mobile app lock after 5 min with biometric, absolute sessions 12 h web and 30 days mobile with rotation | Sync heartbeat fresher than 15 min = normal. Older = banner "permissions last confirmed at X" |
| When it expires | User signs in again | Behaviour depends on report sensitivity (next) |

### 4.4 When the ERP or office is offline (the trade-off to state to clients)

The cloud works from its last copy, so reports stay available but **permission freshness is frozen.** Two choices, and each hurts:
- **Fail closed:** safe, but reports vanish exactly when the office is down.
- **Allow stale permissions:** reports stay up, but a user revoked during the outage keeps access until it ends.

**Recommended:** configurable per tenant. Default: ordinary reports remain readable for up to 4 hours of source silence with a visible banner. **Sensitive classes** (cost prices, payroll-like data, full ledger) fail closed after 30 minutes. New sign-ins are unavailable while the connector is offline (4.2), and the app says so.
**Instant exception:** a tenant admin can **revoke or suspend a user directly in the cloud console.** A cloud-side deny list only ever removes access, so it is safe and works with the source offline. It syncs back to the desktop team as a notification, not as a write.
**Clearly disclosed to clients:** revocation made at the desktop cannot reach the cloud faster than the connection allows. It cannot be instant while disconnected.

### 4.5 Company, branch, outlet and live report permission

- Replicate a normalized **grant table**: user, tenant, company, branch, outlet, financial year, role, report access, deny flag, with a `permission_version`.
- Every PostgreSQL report query is **required** by the manifest to take the user's allowed scope as typed arrays. The query layer rejects any report that lacks scope parameters. Tenant isolation uses PostgreSQL row-level security with the tenant set per request.
- **Live removal while a report is open:** each page fetch, filter change and export re-checks permission. While a report is open, the app also sends a lightweight check every 60 seconds. On denial the app clears the data from memory, closes affected tabs, and disables outputs. Filter edits and errors keep previous results visible (per scope) only while permission still holds.
- **Exports and shares** re-check permission when the job runs and again at download or link open.

---

## 5. Cost: budget sheet, deployment stack, AI and communications

### 5.1 Deployment stack under ₹5,000 (RECOMMENDED), everything included

One Linux VM in an Indian Azure region, running Docker Compose:

| Layer | Component | Paid or free |
|---|---|---|
| Edge | Nginx, TLS certificates by Let's Encrypt, UFW firewall, rate limits | Free |
| Web | React and TypeScript build served by Nginx | Free |
| API | Django plus DRF | Free |
| Sync ingestion | FastAPI, kept tiny | Free |
| Jobs | Celery workers, durable job table in PostgreSQL, Redis | Free |
| Database | PostgreSQL on the same VM, row-level security, WAL archiving | Free software, disk is paid |
| Backups | Nightly base backup plus WAL to Azure Blob, encrypted | Paid, small |
| Monitoring | Azure basic VM metrics, node exporter, an external free uptime checker, error tracking on a free tier | Mostly free. Log ingestion is paid, keep it off |
| Secrets | Environment files with strict permissions, rotated | Free. A managed vault is optional and paid |
| Access | SSH only through a private network such as Tailscale, never open to the internet | Free |
| CI and release | GitHub Actions, signed connector installer | Free tier plus a code-signing certificate (outside Azure) |
| Mobile push | FCM and APNs | Free |
| Cloud line items to quote | VM compute, OS disk, data disk, snapshots, Blob storage and operations, public IP, outbound transfer, monitoring, GST | See 5.4 |

### 5.2 What the ₹5,000 includes and excludes

**Included:** the Azure line items above plus GST. **Excluded (separate budgets):** client SQL Server licences, client hosts, app store fees, developer labour, domain renewals already bought, code-signing certificate, **AI usage, WhatsApp, email and SMS.**

### 5.3 AI and communication costs (separate, not decided here)

- **AI (F12):** cost per action = model calls × tokens × price. Earlier rules still apply: at most 2 model calls per user action, AI spend under 10% of that tenant's revenue, a per-tenant monthly cap, and a kill switch. **Revenue model unknown** (one-time licence versus subscription). With a one-time licence, every AI action is a permanent cost with no matching income. Settle that before F12's usage budget is set.
- **Communications (F9, F10):** WhatsApp business messaging is priced per message category, and email and SMS by volume. Verify current India rates before committing. Because there are **no automatic external sends**, volume equals human taps, which is countable.
- **Needed from stakeholders:** a monthly usage budget number for AI and another for communications, and who pays (us or the client).

### 5.4 Budget sheet and how to get official numbers

`V1-BUDGET-SHEET.xlsx` is formula driven. Paste unit prices from the Azure Pricing Calculator (INR) into the yellow cells. It computes subtotal, GST (editable rate), total, and headroom against ₹5,000, for three options: managed PostgreSQL, self-managed 4 GiB, self-managed 8 GiB. A second tab holds your supplied subtotals and my unofficial reference numbers, clearly marked.

Public price lookups you can open in a browser (they return INR; replace the SKU to compare). VM prices are listed per hour, so multiply by about 730 for a month:
- `https://prices.azure.com/api/retail/prices?currencyCode=INR&$filter=armRegionName eq 'centralindia' and armSkuName eq 'Standard_B2als_v2' and priceType eq 'Consumption'`
- Same with `Standard_B2as_v2`, and with `Standard_B2ps_v2` (Arm, may be cheaper) and region `southindia` for comparison.
- Disks, Blob, public IP and PostgreSQL appear in the Azure Pricing Calculator, which also adds a quotation you can export.

---

## 6. Final architecture and connector responsibilities

```mermaid
flowchart LR
  subgraph SITE[Client site: on premises or client cloud]
    ERP[WPF desktop ERP: posting service] -->|one transaction| SQL[(SQL Server: authority)]
    SQL --- OB[sync.Outbox: documents]
    SQL --- CT[Change Tracking: masters, users, grants]
    OB --> CON[.NET worker: connector]
    CT --> CON
    VER[Credential verifier, in connector] --- SQL
  end
  CON -- outbound HTTPS, signed batches --> ING[FastAPI ingestion]
  subgraph VM[One Azure VM: single failure boundary]
    NG[Nginx and React web] --> DJ[Django DRF: auth, permissions, report API]
    ING --> PG[(PostgreSQL: read model + app data)]
    DJ --> PG
    DJ --> RC[(Redis cache)]
    CEL[Celery: exports, apply] --> PG
  end
  MOB[React Native: Android, iOS] --> NG
  WEB[Browser] --> NG
  PG -. encrypted WAL and base backups .-> BLOB[(Azure Blob)]
```

**Exact responsibilities**

| Component | Does | Does not |
|---|---|---|
| Desktop posting service | Writes document, postings and outbox event in one transaction; exposes `VerifyCredential`; increments `credential_version` | Call the cloud inside a transaction |
| Connector (.NET Worker Service, Microsoft.Data.SqlClient, Polly) | Reads outbox (rowversion watermark) and Change Tracking, batches, signs, sends over outbound HTTPS, retries with backoff and jitter, computes control totals, verifies credentials from an encrypted relay, runs native T-SQL for source-only reports | Write to business tables, open inbound ports, store passwords |
| FastAPI ingestion | Authenticates the site, validates schema and size, stores the batch durably, acknowledges, returns backpressure (429) when behind | Serve reports, apply business logic |
| Apply worker (Celery) | Applies each document in one transaction with version checks, updates freshness stamps, raises reconciliation alerts | Recalculate money |
| Django plus DRF | Sessions, permissions, report manifests, report execution, exports, sharing, preferences, audit | Accept SQL from clients |
| PostgreSQL | Read model, cloud-owned data, row-level security | Hold password hashes |
| Redis cache | Page and permission cache, versioned keys, eviction allowed | Be the only copy of anything |
| Nginx | TLS, static files, rate limits | Business logic |

Pin library and runtime versions only after a compatibility check with the desktop team's .NET version (UNVERIFIED today).

---

## 7. Mobile-first development sequence (RECOMMENDED)

1. **Contract freeze:** entity IDs, money and quantity scale, event envelope, manifest format, permission model, OpenAPI v1.
2. **Mocks and fixtures:** mock API from OpenAPI, textile synthetic data generator, contract tests in CI.
3. **Mobile and web against the mock** in parallel (React Native with Expo; React). Same API, same manifests.
4. **Backend:** Django, ingestion, apply worker, report registry, parity gate on 3 real reports.
5. **Desktop developer in parallel:** outbox table, posting service changes, CT enablement and key review, `VerifyCredential`, sample masked exports.
6. **Connector prototype** on a masked database. Measure source impact and lag.
7. **End-to-end and failure tests** at 1M, then 10M synthetic rows.
8. **Controlled pilot**, then rollout.

**Safe parallel work now:** steps 1 to 4 do not need the real desktop. **Not complete until** the real desktop build passes the tests in step 7. **Risk of delay on contract decisions:** every screen built on guessed fields is rework.

---

## 8. V1 scope lock candidate (approved features preserved)

**Rule I am applying:** nothing approved moves out of V1. "Balance" is achieved by defining **V1 depth** per feature, and by sequencing inside V1. Any cut or any release-date slip needs written stakeholder approval.

| Label | Feature | Status | V1 depth (RECOMMENDED, needs approval) | Sequence inside V1 |
|---|---|---|---|---|
| F03 | Dynamic reporting | In V1 | Manifest plus reviewed dual-dialect reports, shared API | Wave 1 |
| F04 | Live permission | In V1 | Grants, versions, lease, cloud deny list | Wave 1 |
| F05 | Filters, search, virtual grid, pagination, summaries, drill-down | In V1 | Manual Search, keyset paging, server totals, one drill level first | Wave 1 |
| F06 | Excel, PDF, print, **mobile printing** | In V1 | Background export, row cap, PDF and system print dialog on mobile; direct thermal printer support to be scoped | Wave 2 |
| F07 | Preferences, favourites, recents | In V1 | Cloud-owned, small | Wave 1 |
| F08 | Monitoring | In V1 | Uptime, errors, CPU credits, sync lag, outbox age | Wave 1 |
| F09 | Sharing | In V1 | Expiring read-only link or file, authorized recipients only, permission rechecked at open, audit | Wave 2 |
| F10 | Communication audit | In V1 | Log of every user-initiated share or send. No automatic sends | Wave 2 |
| F11 | BI | In V1 | **Definition required.** Proposed V1 depth: a dashboard built from the same manifests (cards, trends, top-N) | Wave 3 |
| F12 | AI | In V1 | **Definition required.** Proposed V1 depth: human-confirmed assists (explain a number, draft a reminder), cost-capped, killable | Wave 3 |

**Capacity warning (blocker, not a decision):** everything in V1 on a budget of ₹5,000 and a small team is a large scope. I cannot size it because the developer count, weeks, and F11 and F12 definitions are unknown. If the Wave 3 estimate does not fit the calendar, the choices are to extend the date, add people, or get written approval to reduce depth. I will not silently defer anything.

### 8.1 Word-of-mouth features (hypotheses, none proven)

The thing a client shows another mill owner must be something **produced, not a setting.** Candidates, all inside approved scope:

1. **The shared report** (F09): a clean, branded, read-only link or PDF with an "as of" stamp and "made with iSolutions" footer. Every share is an advertisement. Measure: shares per active user per week, share opens by non-users.
2. **Outstanding reminder composer** (F9 and F10): pick a party, get a ready statement and message, the user taps to send. Human-triggered, so it respects "no automatic sends". Measure: reminders sent per week, recoveries reported.
3. **AI "explain this number"** (F12): one tap, plain-language, in Hindi and English, with the source rows shown. Measure: taps per user, trust (corrected answers).
4. **Owner's phone view:** today's sales, outstanding, and stock in three numbers with freshness stamp, opened first thing in the morning. This is what an owner shows a friend. Measure: daily active owners.
5. **Mobile print** (F06): print or save an invoice or statement from the phone, which solves a daily pain in godowns and markets.

**Test before building:** show prototypes to 5 owners and count how many ask for it, then how many mention it to someone else (evidence level E2). Do not assume any of these spreads.

---

## 9. Production-readiness acceptance tests (HYPOTHESES, not guarantees)

| # | Test | Pass condition |
|---|---|---|
| 1 | Ordinary read API under expected load | p95 under 500 ms |
| 2 | First mobile list on a named mid-range Android, 4G | Under 2 seconds |
| 3 | Healthy sync lag | p95 at or under 30 s, warning above 60 s |
| 4 | Desktop write regression with connector on | p95 at most 10% worse than baseline |
| 5 | Calculation fixtures | 100% parity on approved fixtures |
| 6 | Tenant isolation suite | Zero leaks across tenants, companies, branches |
| 7 | Atomic publication test | Kill the worker mid-batch 100 times, no half-synced documents |
| 8 | Duplicate and out-of-order replay | Same final state as clean run |
| 9 | Initial load at 1M and 10M rows with live changes | Counts and sums reconcile |
| 10 | Offline desktop one day, then reconnect | Outbox drains, nothing lost |
| 11 | Retention expiry for Change Tracking tables | Detected, scoped rebuild works |
| 12 | Password change on desktop | All devices signed out within 2 minutes |
| 13 | Account deactivated | All devices signed out within 2 minutes |
| 14 | Permission removed with a report open | Data cleared at next check, within 60 seconds |
| 15 | Export permission recheck | Revoked user's running export fails at download |
| 16 | Restore drill | Full restore from backup meets RTO |
| 17 | VM kill | Rebuild and restore within RTO |
| 18 | CPU credit exhaustion soak | Degrades gracefully, alert fires |
| 19 | Redis restart and memory pressure | Cache loss only |
| 20 | Deployment canary and rollback | Rollback within 10 minutes |
| 21 | Security checks | Dependency scan, secret scan, injection review, rate limit test clean |

**RPO and RTO for the pilot (RECOMMENDED):** RPO 5 to 15 minutes with WAL archiving, RTO 2 to 4 hours. **Single points of failure:** the VM, its disk, the region. No high availability in V1, and **zero downtime is not promised.** Upgrade triggers: a paying client requires an uptime commitment, or two incidents cost more than the next tier.

---

## 10. System design concepts to include in V1

Each term has two lines: what it means, and the whole point.

| Area | Concept | What it means | The whole point |
|---|---|---|---|
| Transactions | **Transactional outbox** | The event is saved in the same transaction as the business data | No invoice exists without its event, and no event without its invoice |
| Transactions | **Idempotency** | Doing the same operation twice gives the same result | Networks retry. Without it a retry doubles an invoice |
| Transactions | **Optimistic versioning** | Apply an update only if its version is newer | Out-of-order and duplicate batches cannot overwrite newer data |
| Transactions | **Snapshot isolation** for source reads | A reader sees one consistent moment | A document read cannot mix before and after |
| Transactions | **Short transactions, one document per transaction** | Keep each unit small | Long locks freeze users |
| Transactions | **Expand and contract migrations** | Add first, remove later | Old and new versions run together during deploys |
| Resilience | **Timeouts, retries with backoff and jitter** | Wait a bounded time, retry politely, randomize delay | Prevents retry storms |
| Resilience | **Circuit breaker** | Stop calling something that keeps failing | Protects the VM when a dependency is down |
| Resilience | **Bulkheads** | Separate resource pools for exports and interactive reads | An export cannot starve the screen |
| Resilience | **Backpressure** | Say "slow down" (429) when behind | Sync cannot bury the database |
| Resilience | **Graceful degradation, kill switches** | Turn features off without turning the product off | AI or exports can be disabled in a bad hour |
| Resilience | **Health checks, heartbeats** | Detect silent failure | Source offline is noticed, not discovered by a client |
| Performance | **Keyset pagination** | Page by "after this key" instead of page numbers | Stays fast at page 10,000 |
| Performance | **Indexes from real query plans** | Add indexes only for measured queries | Reads fast, writes not slowed needlessly |
| Performance | **Versioned cache keys** | Include user, tenant, permission and report version | Cache never leaks or serves stale permission |
| Performance | **Server-side totals, virtual grids, compression** | Compute and render only what is visible | Low-end phones stay smooth |
| Performance | **Connection pooling and per-query timeouts** | Reuse connections, cap query time | One bad report cannot hold the database |
| Performance | **Background jobs for heavy work** | Big exports run off the request path | Screens never freeze |
| Security | **Least privilege** | Every login gets only what it needs | A stolen connector login cannot change business data |
| Security | **Tenant isolation with row-level security** | The database itself filters by tenant | A coding mistake does not leak another client's data |
| Security | **Short-lived tokens, rotation, device binding** | Credentials expire fast | A stolen token dies quickly |
| Security | **Signed batches, outbound-only connections** | Site proves identity, no open ports | Nothing to attack from the internet at the client office |
| Security | **No secrets or hashes replicated** | Cloud never holds passwords | A cloud breach cannot expose ERP passwords |
| Security | **Encryption in transit and at rest, encrypted backups** | Locked on the wire and on disk | Stolen disks and backups are useless |
| Security | **Audit log, rate limiting, input validation** | Record who did what, limit abuse, trust nothing | Investigation and abuse control |
| Security | **Parameterised queries only, approved manifests only** | No client SQL | Injection is closed by design |
| Security | **Mobile secure storage, bounded encrypted cache, no sensitive offline data by default** | Use Keychain or Keystore | A lost phone leaks little |
| Security | **DPDP readiness** | India's data protection law, core duties from 13 May 2027 (verify) | The cloud holds a business copy, so we are a processor |

---

## 11. Architecture decision records (summary)

| ID | Decision | Label |
|---|---|---|
| ADR-01 | SQL Server is authority, cloud PostgreSQL is a read model plus app data | APPROVED |
| ADR-02 | Documents via transactional outbox, masters and permissions via Change Tracking | RECOMMENDED |
| ADR-03 | Posted-only replication, drafts stay at the source | RECOMMENDED |
| ADR-04 | Postings travel inside document events, cloud never recalculates | RECOMMENDED |
| ADR-05 | Report manifest plus reviewed per-engine SQL plus CI parity gate, no translator, no self-service builder in V1 | RECOMMENDED |
| ADR-06 | Site-verified login, end-to-end encrypted relay, no password material in cloud | RECOMMENDED |
| ADR-07 | Two timers: inactivity logout and authorization lease, cloud deny list | RECOMMENDED |
| ADR-08 | Self-managed PostgreSQL on 8 GiB if quote at or under ₹5,000, else 4 GiB for pilot | RECOMMENDED, conditional |
| ADR-09 | Django core, FastAPI ingestion tiny, Celery, Redis cache, Docker Compose, Nginx | APPROVED direction |
| ADR-10 | Keep a separate Redis broker only if the first load test shows it is needed, otherwise durable jobs in PostgreSQL | RECOMMENDED |
| ADR-11 | All of F03 to F12 and mobile printing stay in V1 | Per your instruction |
| ADR-12 | AI and communication costs excluded from the ₹5,000, budgeted separately | RECOMMENDED |

---

## 12. Remaining assumptions and scope-lock blockers

**Blockers (scope lock stays closed until these are closed):**
1. **Official Azure quotation** with GST for the chosen region and size.
2. **Desktop developer agrees** to the outbox, posting service, composite child keys, `credential_version` and `VerifyCredential`, and signs the contract.
3. **Revenue model** (one-time, subscription, hybrid) and AI and communication budgets.
4. **F11 BI and F12 AI definitions** and a capacity estimate for all of V1.
5. **Client SQL Server editions and versions.**
6. **Report list** from Mama and the desktop developer, with 3 reports chosen for the parity gate.
7. **Offline permission policy** accepted by at least 3 prospective clients.
8. **Source impact and lag** measured in the PoC.
9. **Restore drill** passed.

**Assumptions to prove:** GST 18%, exchange rate, every Azure unit price, CT edition support and details, `MIN_ACTIVE_ROWVERSION` behaviour, burstable CPU baseline, library versions, all targets in section 9.

**Verified in this session:** CDC requires Standard or Enterprise edition (Microsoft Learn). The Azure prices API could not be reached from this workspace.

**Next smallest action:** paste the Azure quotes into the budget sheet for the 4 GiB and 8 GiB self-managed options (Central India and South India) and send me the totals.

---

## Sources

- [Microsoft Learn: Track data changes (SQL Server)](https://learn.microsoft.com/sql/relational-databases/track-changes/track-data-changes-sql-server): CDC edition requirement, VERIFIED.
- [Azure Retail Prices API](https://learn.microsoft.com/rest/api/cost-management/retail-prices/azure-retail-prices): the lookup to use for official rates. Not reachable from my workspace.
- [Azure Pricing Calculator](https://azure.microsoft.com/pricing/calculator/): official quotation source.
- Earlier unofficial tracker pages and the review 1 sources remain UNVERIFIED for pricing.
