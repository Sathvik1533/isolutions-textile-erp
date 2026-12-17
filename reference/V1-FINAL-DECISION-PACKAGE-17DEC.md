# iSolutions V1 Final Decision Package

Written 17 Dec 2026 (IST). Baseline: `V1-ARCHITECTURE-REVIEW-17DEC` and `V1-ARCHITECTURE-LOCK-PACK-17DEC`. The desktop developer's standalone contract is the companion file `DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md`.

**Decision status used on every item (exactly four, as requested)**
- **AP** = Approved requirement (you already approved it).
- **RL** = Recommended for design lock (I recommend it; approving it freezes the design, it does not prove it works).
- **SC** = Requires explicit stakeholder choice (a business or money choice that is not mine to make).
- **MV** = Requires measurable verification before production release (design may be locked, release may not).

**Evidence rule.** Nothing in this package is tested. "Design approved" never means "production ready". Facts I verified are marked VERIFIED with a source. Everything else is engineering knowledge or an assumption, and each is covered by a verification item in section 18.

---

## 1. Executive verdict

**CONDITIONAL GO: design lock recommended for the architecture, sync model, contract and stack. NO-GO for production release, for any purchase, and for declaring the budget closed.**

1. **Architecture:** sound for V1. One Azure VM, Django core, tiny FastAPI ingestion, PostgreSQL, Redis, Celery, a .NET connector beside SQL Server. Nothing in it needs Kubernetes, Kafka or multiple servers.
2. **Synchronization is now complete in both directions** (section 5 and 6). Three kinds of information, three rules. **Business writes from mobile or web stay disabled** in V1. The command channel is built to carry them later, but only read-class and control commands run in V1.
3. **Budget is not closed.** ₹5,000 including tax has no verified quotation behind it. Section 11 gives the exact quote to obtain and the decision rule.
4. **Three of my earlier choices conflicted with what you approved, and I have corrected them** (section 2). The biggest: your approved 15-minute inactivity logout combined with site-verified login means every re-login needs the office connector online. That is a real product consequence you must choose how to handle (section 8).
5. **Six stakeholder choices remain** (section 18, items marked SC). They are business decisions, not engineering ones.

**Unresolved by design:** I cannot promise "zero ambiguity" because the feature register, the desktop schema and the F11 and F12 definitions were not supplied to me. They are listed as blockers with owners. Claiming otherwise would be the thing you asked me not to do.

---

## 2. Corrections to my earlier packs

| # | What I wrote earlier | Problem | Corrected here |
|---|---|---|---|
| C1 | Mobile app lock after 5 minutes, sessions up to 30 days | Conflicts with your approved **15-minute inactivity logout** | 15-minute inactivity logout on **all** platforms. No long-lived sessions. Optional device unlock is a stakeholder choice (section 8.3) |
| C2 | "Ordinary reports readable for 4 hours of source silence" | You said stale access must not be an undocumented compromise | It is now an explicit policy with options. **Default until you choose: fail closed after 30 minutes** (section 8.4) |
| C3 | "V1 depth" notes: one drill level first, direct thermal printing "to be scoped", BI and AI minimal definitions | These look like **feature-depth reductions** | **Withdrawn.** Depth equals the approved register, which I do not have. Sequencing inside V1 is allowed, depth cuts are not (section 13) |
| C4 | Separate Redis broker left optional | You asked for an explicitly defined broker | Resolved: dedicated Redis broker instance, durable job state in PostgreSQL (section 4) |
| C5 | Synchronization drawn one way only | Incomplete | Bidirectional model added (sections 5 and 6) |
| C6 | Documents joined to masters in the cloud | A document can arrive before a new master | Document events carry **display snapshots** (names, units) so reports never depend on arrival order (section 6.4) |
| C7 | Drafts "not replicated" stated flatly | Could remove approved reporting on unposted work | Kept as a recommendation, **flagged for confirmation** by the desktop developer and Mama (section 18, D-07) |
| C8 | WhatsApp and email "outputs" treated as shares | Needs a cost and automation decision | WhatsApp through the phone share sheet needs no API. Server-sent WhatsApp or email is a separate cost and approval (section 13) |

---

## 3. Architecture diagrams

### 3.1 Complete bidirectional architecture

```mermaid
flowchart TB
  subgraph SITE[Client site: on premises or client cloud]
    WPF[WPF desktop ERP] --> BIZ[ERP business service: posting, validation, authorization]
    BIZ --> SQL[(SQL Server: authority)]
    SQL --- OB[sync.Outbox]
    SQL --- CT[Change Tracking: masters, users, grants]
    SQL --- CI[sync.CommandInbox]
    CON[.NET Worker connector] -->|reads| OB
    CON -->|reads| CT
    CON -->|delivers commands over local IPC| CMD[ERP Command Host]
    CMD --> BIZ
    BIZ --> CI
    CON -->|reads results| CI
    WPF -. cloud session and shared state via connector broker .-> CON
  end
  CON == outbound HTTPS only, signed ==> NG
  subgraph VM[One Azure VM in India region: single failure boundary]
    NG[Nginx: TLS, rate limits, static web] --> ING[FastAPI ingestion: site endpoints]
    NG --> DJ[Django + DRF: client API, auth, reports, state, exports]
    ING --> PG[(PostgreSQL: read model + cloud-owned data)]
    DJ --> PG
    DJ --> RC[(Redis cache: evictable)]
    DJ --> RB[(Redis broker: no eviction, persistent)]
    CEL[Celery workers: apply, exports, maintenance] --> RB
    CEL --> PG
  end
  AND[Android app] --> NG
  IOS[iOS app] --> NG
  WEB[Browser web app] --> NG
  PG -. encrypted base backup + WAL .-> BLOB[(Azure Blob)]
```

### 3.2 Who may write what (the one picture to show Mama)

```mermaid
flowchart LR
  A[Business data: invoices, stock, ledger, masters] -->|only the desktop ERP writes| A1[SQL Server]
  A1 -->|one way copy| A2[Cloud reading copy]
  B[Preferences, favourites, recents, saved views, audit] -->|all apps write through the cloud API| B1[Cloud database]
  B1 -->|shared to every device| B2[Android, iOS, web, desktop]
  C[Business commands from phone or web] -->|V1: switched off| C1[Cloud command queue]
  C1 -->|outbound pull| C2[Desktop business service checks and executes]
  C2 -->|result comes back as an event| A2
```

---

## 4. Final V1 technology stack and rationale

All versions are **pinned only after a compatibility check** (UNVERIFIED today). Supported-version dates matter: for example, confirm which .NET and Django releases are under long-term support on the day you pin.

| Layer | Choice | Why | Status |
|---|---|---|---|
| Desktop | C#, .NET, WPF | Already chosen and in progress | AP |
| Authority DB | Microsoft SQL Server | Already the system of record | AP |
| Connector | .NET Worker Service (`Microsoft.Extensions.Hosting`), `Microsoft.Data.SqlClient`, `Microsoft.Extensions.Http.Resilience` (Polly), `System.Text.Json`, structured logging | Same language as the desktop team, runs as a Windows service, no inbound ports | RL |
| Ingestion | FastAPI, Pydantic v2, uvicorn, `psycopg` 3 | Small, bounded service that only validates and durably stores batches | RL |
| Core backend | Django plus Django REST Framework, `drf-spectacular` for OpenAPI | Auth, permissions, reports, exports, admin | AP |
| Cloud database | PostgreSQL, row-level security, `pg_stat_statements` | Read model plus cloud-owned data | AP |
| Cache | Redis instance 1: eviction allowed, caps in memory | Pages, permission lookups, versioned keys | RL |
| **Celery broker (explicit)** | **Redis instance 2: dedicated, `appendonly yes`, `maxmemory-policy noeviction`, never shared with cache.** Job truth lives in PostgreSQL job and outbox tables, so a lost broker loses a wake-up signal, not work | Resolves your broker requirement without a competing broker | RL |
| Background | Celery 5, `acks_late`, prefetch 1, hard task time limits, separate queues: `interactive`, `sync_apply`, `exports`, `maintenance` | Resource isolation: an export cannot starve sync | RL |
| Web server | Nginx plus Let's Encrypt | TLS, rate limits, static React build | AP |
| Mobile | React Native, TypeScript, Expo, `FlashList` for virtualized lists, `expo-secure-store`, optional bounded `expo-sqlite` cache, `expo-print` and `expo-sharing` | One codebase for Android and iOS | AP |
| Web | React, TypeScript, Vite, TanStack Query, TanStack Table with virtualization | Matches mobile data layer | AP |
| Contracts | OpenAPI 3.1, JSON Schema, `openapi-typescript` generated models, Zod validation | One contract drives all four clients | RL |
| Testing | pytest, Schemathesis (contract tests), MSW or Prism (mock API), k6 (load), Playwright (web), Maestro (mobile flows), Testcontainers with SQL Server and PostgreSQL (report parity) | Cheap, open source | RL |
| Deployment | Docker Compose on one Linux VM | Fits budget and team size | AP |
| Backups | WAL archiving and base backups to Azure Blob, encrypted | Point-in-time recovery without a managed database | RL |

**Replacements I considered and rejected:** managed Redis, Service Bus, Kubernetes, Kafka, vector database, Debezium, SymmetricDS. None is justified by a V1 need or fits ₹5,000.

---

## 5. Data ownership and synchronization matrix

Three kinds of information, as you defined them, plus the supporting categories that actually exist in the product.

| # | Data category | Source of truth | Permitted writers | Readers | Direction | Conflict rule | Authorization | Persistence | Acknowledgement | Failure behaviour | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Posted business documents** with ledger and stock postings | SQL Server | Desktop business service only | Cloud read model, then all clients | ERP to cloud | None: single writer. Newer `doc_version` wins | Site credential on ingest. Every client read re-checks user scope | Outbox in SQL Server, then PostgreSQL | Durable receipt ack, then applied watermark | Outbox grows, drains on reconnect, never lost | RL, MV |
| 2 | **Masters** (party, item, fabric, godown, tax and unit tables, company, branch, outlet, FY) | SQL Server | Desktop business service | Same | ERP to cloud | None. Higher change version wins | Same | Change Tracking, then PostgreSQL | Same | Retention expiry triggers scoped rebuild | RL, MV |
| 3 | **Users, roles, grants, active flag, credential version** | SQL Server | Desktop admin screens | Cloud auth service | ERP to cloud | None | Cloud never writes. A cloud deny list can only remove access | Change Tracking | Same, polled every few seconds | Fail closed per policy (section 8) | RL, MV |
| 4 | **Passwords and hashes** | SQL Server only | Desktop | **Nobody in cloud** | Never replicated | n/a | Verified at the site (section 8.2) | Never in cloud | n/a | Sign-in unavailable if connector offline | AP |
| 5 | **Preferences, saved column layouts, saved filters** | Cloud database | The user, from any platform including desktop | That user's devices | Both ways through cloud API | Per-key last-writer-wins by **server version**. Client sends `base_version`. On mismatch the server returns the latest and the client re-applies its change per key | User identity | PostgreSQL | API response with new version | Offline clients queue changes, replay in order, mismatches resolved per key | RL, MV |
| 6 | **Favourites** | Cloud | The user | That user's devices | Both ways | **Add-wins set**: add and remove are separate records with timestamps, so two devices never lose a favourite | User identity | PostgreSQL | Version | Same | RL |
| 7 | **Recents** | Cloud | The user | That user | Both ways | Merge by timestamp, bounded to 50 | User identity | PostgreSQL | Version | Loss is harmless | RL |
| 8 | **Audit history** (logins, report runs, exports, shares, permission denials) | Cloud | **Cloud server only.** Clients cannot write audit | Authorized admins | Cloud only | None: append-only | Role-based | PostgreSQL, append-only | n/a | Buffered, never dropped | RL, MV |
| 9 | **Communication audit** (F10) | Cloud | Cloud server, when a user starts a share or send | Authorized admins | Cloud only | None | Role-based | PostgreSQL | n/a | **Limit: a phone share sheet send cannot be confirmed as delivered.** The log says "initiated" | RL |
| 10 | **Share links** (F9) | Cloud | Cloud, on an authorized request | Recipient with the link | Cloud only | Immutable, revocable | Permission re-checked on open and download | PostgreSQL | n/a | Expired links return 410 | RL |
| 11 | **Report manifests and registry** | Git repository, deployed to cloud | Developers through reviewed changes | All clients | Cloud to clients | Versioned. Clients use the highest version they understand | Per-report permissions | PostgreSQL plus git | n/a | Old clients hide reports that need a newer component | RL |
| 12 | **Sessions, device registrations, refresh tokens** | Cloud | Auth service | Auth service | Cloud only | Revocation always wins | Per device | PostgreSQL (tokens hashed) | n/a | Fail closed | RL, MV |
| 13 | **Feature switches per tenant** | Cloud | Provider admin only (V1) | All clients | Cloud to clients | Last admin change wins, audited | Provider role | PostgreSQL | n/a | Safe default is off | RL |
| 14 | **AI outputs and cache** (F12) | Cloud | Cloud AI module | The requesting user | Cloud only | Human confirms, AI never writes business data | Per-user scope | PostgreSQL | n/a | AI off switch, manual path always works | SC, MV |
| 15 | **Export files** | Cloud storage (VM disk or Blob) | Cloud export job | Requesting user | Cloud only | Immutable | Re-checked at run and download | Short retention | Job status | Failed job reported, can be retried | RL |
| 16 | **Commands from other platforms** (business writes) | Executed only by the ERP business service | Cloud queue, authored by an authorized user | ERP Command Host | Cloud to ERP, outbound pull | Rejected if `expected_version` is stale. Idempotent by `command_id` | Checked three times: cloud, connector, ERP | CommandInbox in SQL Server and cloud queue | Delivered, accepted or rejected, executed, confirmed | Timeout leaves state "unknown until confirmed", never a blind retry | **SC** for each write command, **disabled in V1** |

**Rule that holds all of it together:** anything that changes ERP business truth is executed by the desktop ERP's own business code and appears back in the cloud as an outbox event. The cloud never writes business rows and never writes into SQL Server.

---

## 6. Exact connector and integration strategy

### 6.1 Streams and roles

| Stream | Direction | Carrier | Writer at target |
|---|---|---|---|
| Documents | ERP to cloud | Outbox events | Apply worker, one document per PostgreSQL transaction |
| Masters, users, grants | ERP to cloud | Change Tracking | Apply worker, version-checked upsert |
| Control totals and heartbeat | ERP to cloud | Connector query | Reconciliation job |
| Commands and requests | Cloud to ERP | Connector long poll over outbound HTTPS | ERP Command Host through the business service |
| Command results | ERP to cloud | CommandInbox status plus outbox events | Cloud command service |
| Cloud-owned shared state | Cloud and all clients, including desktop | REST API with version cursors | Django |

**Desktop as a cloud client.** The WPF app reads and writes shared state (favourites, preferences) through the same API. It does not hold a cloud password. The connector acts as a **session broker**: it tells the cloud "user U was verified locally at site S at time T" with a signed assertion, and the cloud issues a normal session.

### 6.2 Cloud-to-ERP command delivery (outbound only)

1. A client asks the cloud for an action. The cloud checks the user's permission and creates a command: `command_id`, `idempotency_key`, tenant, site, type, schema version, issuing user, `issued_at`, `expires_at`, optional `expected_version`, payload. The cloud **signs** it (Ed25519). The connector holds the pinned public key.
2. The connector long-polls `POST /site/v1/commands/poll` (hold up to about 25 seconds). No inbound port exists at the site.
3. The connector verifies signature, expiry, site, schema version. Then it hands the command to the **ERP Command Host**, a local service reachable only by named pipe or loopback. **The connector never writes to business tables.**
4. The ERP business service **re-authorizes the issuing user from SQL Server's own permission data** (third check), validates, and executes or rejects.
5. In the same SQL transaction it records the outcome in `sync.CommandInbox` (primary key `command_id`, which makes duplicates harmless) and writes the normal outbox event for any business change.
6. The connector reports the result. The cloud sets the final status.

**Command states:** `PENDING`, `DELIVERED`, `ACCEPTED` or `REJECTED`, `EXECUTED` or `FAILED`, `EXPIRED`, `UNKNOWN_PENDING_CONFIRMATION`.
**Timeout rule:** if the command expires **before delivery**, cancel it safely. If it was delivered and no result returns in time, the state is `UNKNOWN_PENDING_CONFIRMATION`. On reconnect the connector reports what `CommandInbox` holds for that `command_id`. The cloud **never re-sends the same business action under a new id.**

**Reject codes (stable contract):** `E_FORBIDDEN`, `E_STALE_VERSION`, `E_VALIDATION`, `E_PERIOD_CLOSED`, `E_EXPIRED`, `E_UNSUPPORTED_SCHEMA`, `E_DUPLICATE` (returns the original result), `E_SOURCE_BUSY`, `E_INTERNAL`.

**What runs in V1:** only read-class and control commands: `VERIFY_CREDENTIAL`, `RUN_SOURCE_REPORT` (approved native T-SQL for source-only reports), `PERMISSION_REFRESH`, `RESYNC_SCOPE`. **Every business write command (create a draft order, approve, record a receipt, change a master) is disabled and needs its own functional approval and ADR.** Candidate list for the future is in the contract file.

### 6.3 The fourteen things you asked the connector to handle

| Concern | Design | Status |
|---|---|---|
| **Initial sync and incremental** | Record starting position, copy a consistent snapshot in batches, replay everything after it, verify counts and sums, then go live. Cloud shows "syncing" meanwhile | RL, MV |
| **Document-level consistency** | One event per document including postings. One PostgreSQL transaction per document | RL, MV |
| **Deleted child records** | Document events replace the whole child set. Master children use composite keys that begin with the parent key | RL, MV |
| **Duplicates and out of order** | Apply only if `doc_version` is higher. Re-applying a batch gives the same final state | RL, MV |
| **Committed-event ordering and safe checkpoints** | Read outbox rows with `RV < MIN_ACTIVE_ROWVERSION()` in `RV` order. Checkpoint = highest **contiguous acknowledged** position. Cloud stores the authoritative checkpoint | RL, MV |
| **Restore and source epoch** | The connector detects a restore (position went backwards, restore history newer than last run, or sequence lower than the cloud's checkpoint). It issues a new `source_epoch`, the cloud marks the tenant "rebuilding", loads the new epoch into shadow tables and swaps atomically. Old data stays visible and labeled until the swap | RL, MV |
| **Durable acknowledgements and retention** | Two acks: **received** (batch saved durably in PostgreSQL) and **applied** (documents visible). Reports use the applied watermark. Outbox rows are deleted only after received-ack plus a 30-day window (tunable) | RL |
| **Reconnection and replay** | On start the connector asks the cloud for its last position and resumes. The cloud can request resend from any retained sequence | RL, MV |
| **Schema evolution** | Every event has `schema_version`. Additive changes only inside a major version. Cloud accepts current and previous major. Unknown fields ignored. Allowlisted columns only for Change Tracking reads | RL, MV |
| **Reconciliation** | Nightly control totals per company, day, document type (counts, net, tax, quantity) plus monthly ledger balances and stock by item and godown. A mismatch triggers a scoped resend for that slice and shows an as-of warning | RL, MV |
| **Source database performance** | Poll every 2 to 5 seconds, batches of at most 500 events or 2 MB, snapshot-isolation reads, short lock timeout, back off when the source is slow, initial loads at night. Target: desktop write p95 regression at most 10 percent, measured | MV |
| **Unauthorized or conflicting commands** | Rejected with a stable code and audited. A stale `expected_version` is a conflict, never a silent overwrite | RL, MV |
| **Command confirmation, rejection, timeout** | States and rules in 6.2 | RL, MV |
| **Cross-stream ordering** | Documents and masters travel separately. **Display snapshots inside document events** (party name, item name, unit) mean a document never waits for a master. Freshness shown to users is the **lower** of the two applied watermarks | RL, MV |

### 6.4 Hard rules

No SQLGlot. No runtime SQL translation. No direct mobile database connection. No public SQL port. No network call inside an ERP transaction. No password hash or verifier leaves SQL Server. No multi-master replication.

### 6.5 Connector build, ownership and delivery

| Item | Decision |
|---|---|
| Runtime | .NET Worker Service as a Windows service, low-privilege virtual service account |
| SQL privileges | Read on allowlisted tables, read on `sync` schema, execute on `sync` procedures, view Change Tracking. **No write on business tables** |
| Packaging | Signed installer. Code-signing certificate is a cost outside Azure |
| Update | Connector asks the cloud for a signed update manifest, downloads, verifies signature and hash, stages, swaps, keeps the previous version. Canary sites first |
| Rollback | Automatic if health checks fail 3 times in 10 minutes. Disabling Change Tracking per table and dropping the login is the full removal path |
| Ownership | **Recommendation: our team builds and maintains the connector** against the desktop's contract. The desktop developer owns the outbox, posting service, Command Host and credential verifier. **SC:** confirm this split with the desktop developer |

---

## 7. Dynamic reporting and financial consistency

**Preserved (AP):** SQL and INI configuration, report groups and reports, dynamic filters and columns, manual Search, summary cards, virtualized grids, pagination, sorting, grouping, column customization, saved preferences, live permissions, drill-down, Excel, PDF, Print, WhatsApp and email outputs, favourites and recents across platforms.

### 7.1 The model (RL)

1. **Report manifest** is the canonical business definition. The `.ini` format stays the desktop developer's authoring format through an **importer** that must produce a valid manifest. *(Owner: desktop developer. INI structure not supplied, so unresolved: D-12.)*
2. **Native query definitions** per engine, reviewed, one T-SQL and one PostgreSQL.
3. **Shared execution API:** one endpoint for web and mobile. The desktop reads the same manifest and runs its T-SQL.
4. **Parity gate in CI:** Testcontainers start SQL Server and PostgreSQL, load the same golden fixture, run both definitions, compare results exactly.

### 7.2 How to prevent inconsistent financial numbers (the core rule)

**Calculations happen once, at posting, in the desktop.** The cloud stores the posted amounts. **Cloud SQL may only sum, count, min, max, group, join and sort stored values.** It must not recompute tax, rounding, rates times quantity, exchange rates or any derived money figure. If a report needs a derived money value, the desktop computes it at posting and ships it as a stored column.

**What it means:** one place does the maths, many places add up the results.
**The whole point:** if two databases each calculate GST, they will eventually round differently, and an owner will see two totals for the same invoice. That is the end of client trust.

Parity tests also cover: decimal scale, rounding of halves, null ordering (SQL Server puts nulls first when ascending, PostgreSQL last), case-insensitive text matching, date and financial-year boundaries (31 March, 1 April, IST), string and NULL concatenation, deletes disappearing, and permission filters.

### 7.3 Adding a new report without app releases (works on all four platforms)

| Step | Who | What happens |
|---|---|---|
| 1 | Business owner | Fills the report request: title, who sees it, filters, columns, totals, expected sample numbers |
| 2 | Developer | Writes one manifest, the T-SQL and the PostgreSQL query, and a golden fixture |
| 3 | Reviewer | Approves. CI runs the parity gate. A failure blocks release |
| 4 | Release | Manifest published to the registry. **No app store release** |
| 5 | Every client | Report list API returns it only to permitted users. Web, Android and iOS draw it from the manifest. Desktop reads it and runs T-SQL |
| 6 | Limit | A report that needs a **new component type** (a new filter kind, a new chart) needs a client release. Manifests carry `min_client_version` and older clients hide such reports instead of breaking |

The renderer's **component vocabulary** (text, number, money, date, id-list filters, summary cards, drill actions) is fixed and versioned. This is how "dynamic" and "safe" coexist.

**Source-only reports** run through the connector against SQL Server. They need the office online and are labeled so. **Never silently switch** between cloud and source.

---

## 8. Authentication, live permissions and security

### 8.1 Approved requirements preserved (AP)

Existing ERP username and password. Simultaneous login on computers and mobiles. Logout of the current device only unless global revocation applies. **Automatic logout after 15 minutes of inactivity.** Password change in the ERP invalidates all relevant cloud sessions. Inactive account causes global logout. Live company, branch, outlet, financial-year and report permissions. Affected tabs close and unauthorized data is cleared. No public SQL ports, no direct mobile database connection, no password hashes in the reporting database.

### 8.2 Credential verification (RL)

The phone or browser encrypts the password to the **site connector's public key**. The cloud relays ciphertext only, so it never sees a password. The connector calls the desktop's `VerifyCredential` routine, which returns `ok`, `user_id`, `active`, `credential_version`. The cloud then issues its own session. Lockout counters live at the site, and the cloud adds throttling per IP and per user.

### 8.3 The consequence of your 15-minute rule (needs your choice, SC)

Because every sign-in is verified at the office, **after 15 idle minutes every user must re-enter their ERP password, and that needs the connector online.** If the office is down, nobody can sign back in. Options:

| Option | Behaviour | Trade-off |
|---|---|---|
| **S1 Strict (default)** | Always re-enter the ERP password. Office must be online | Simple and strict. Users locked out during office outages |
| **S2 Device unlock** | After one successful office-verified sign-in, a device-bound PIN or biometric can reopen the session for up to N hours without the office | Better during outages, but it is a second way in. N must be chosen. Needs revocation check on reconnect |

**Recommendation:** S1 for web, S1 for mobile until clients object, S2 designed but off. **Needs stakeholder choice.**

### 8.4 Permissions, revocation and offline policy

**Connected path (target, MV):** desktop change, Change Tracking read within seconds, ingestion, cloud invalidates. Target: new requests are denied within about 30 seconds, and a push or server-sent hint clears open apps immediately. A `credential_version` bump deletes every refresh token for that user.
**Disconnected reality:** a desktop revocation **cannot reach the cloud while the connection is down.** It takes effect when the connection returns. The only instant tool during an outage is the **cloud-side deny list** and tenant suspension, which only ever remove access.

**Explicit offline permission policy (SC):**

| Policy | When source silence passes the lease | Risk |
|---|---|---|
| **P1 Fail closed** | All cloud reports refuse with a clear message | Reports unavailable exactly when the office is down |
| **P2 Stale allowed window** | Reports stay readable up to W hours with a visible banner | A user revoked during the outage keeps access until the window ends |
| **P3 Split by sensitivity** | Ordinary reports follow P2, sensitive classes (cost price, full ledger, payroll-like) follow P1 | Needs a sensitivity tag on every report |

**Default until stakeholders choose: P1 with a 30-minute lease.** Recommended for discussion: P3 with sensitive classes at 30 minutes and ordinary reports at up to a stakeholder-chosen window. **Nothing stale is allowed until that choice is written down.**

### 8.5 Two timers, never confused

| | Inactivity logout (AP, 15 min) | Authorization lease (SC) |
|---|---|---|
| Question | Is the person still at the device? | How long may the cloud trust its last permission snapshot? |
| Ends | The session | Access to reports for that tenant or class |
| Reset by | User activity | A fresh permission confirmation from the source |

### 8.6 Tenant isolation and live enforcement

Tenant id on every table. PostgreSQL row-level security with the tenant set per request. Every manifest query **must** accept scope arrays (company, branch, outlet, financial year) and the query layer rejects any query that does not. Every page fetch, filter change and export re-checks permission. A report open on screen re-checks every 60 seconds. Exports and share links re-check when the job runs and again at download or open.

### 8.7 Security baseline (RL, MV)

TLS everywhere, access tokens of 5 to 10 minutes, rotating hashed refresh tokens bound to the device, signed batches and commands, least-privilege SQL login, encrypted backups, SSH only through a private network, firewall allowing 443, secrets in restricted files rotated on a schedule, rate limiting at Nginx and API, parameterised queries only, dependency and secret scanning in CI, mobile secure storage, bounded encrypted cache optional and **no sensitive offline data by default**, audit log, data-protection readiness (India's DPDP Act, core duties from 13 May 2027, verify).

---

## 9. Architecture decision records

| ADR | Decision | Status |
|---|---|---|
| 01 | SQL Server authoritative, PostgreSQL read model plus cloud-owned data | AP |
| 02 | Documents via transactional outbox, masters and permissions via Change Tracking, commands via CommandInbox | RL, MV |
| 03 | Documents carry display snapshots and their postings | RL |
| 04 | Posted documents only replicated | RL, confirm (D-07) |
| 05 | Calculations once at posting in the desktop, cloud only aggregates | RL |
| 06 | Report manifest plus reviewed native SQL per engine plus CI parity gate, no translator | RL |
| 07 | Bidirectional model: three data classes, read-only business scope, commands built but business writes disabled | RL, SC per write |
| 08 | Site-verified login, end-to-end encrypted relay, no password material in cloud | RL, MV |
| 09 | 15-minute inactivity logout on all platforms | AP |
| 10 | Offline permission policy | SC (default P1, 30 minutes) |
| 11 | Dedicated Redis broker, durable state in PostgreSQL, Redis cache separate | RL |
| 12 | One Azure VM, Docker Compose, Nginx, no Kubernetes | AP, RL |
| 13 | PostgreSQL option: self-managed 8 GiB if quote fits, else self-managed 4 GiB pilot, managed rejected unless quote surprises | RL, MV, SC (budget) |
| 14 | Connector built by our team, desktop developer owns outbox, Command Host, verifier | SC |
| 15 | AI and communication costs budgeted separately from ₹5,000 | AP |
| 16 | All F03 to F12 and mobile printing stay in V1 at approved depth | AP |

---

## 10. System design decision register

Rating: **Need** = needed in V1 (Yes, Partial, Defer). **Cost** = build and run complexity (Low, Med, High).

| # | Concept | Need | Benefit in V1 | Cost | Decision | Revisit trigger |
|---|---|---|---|---|---|---|
| 1 | API-first, contract-first | Yes | Mobile and web start before the desktop is done | Low | OpenAPI is the master | Never |
| 2 | Incremental synchronization | Yes | No full copies, low source load | Med | Section 6 | n/a |
| 3 | Transactional outbox | Yes | Atomic document publication | Med | Documents | A document type proves too heavy |
| 4 | Change Tracking | Yes | Bypass-proof capture for masters and permissions | Low | Masters, users, grants | Client SQL edition issue |
| 5 | Idempotency | Yes | Retries are safe | Low | Keys on every write path | n/a |
| 6 | Optimistic versioning | Yes | Out-of-order safety, command conflicts | Low | `doc_version`, `expected_version`, `base_version` | n/a |
| 7 | Event ordering and durable acks | Yes | No loss, no skips | Med | Rowversion watermark, two-level ack | PoC finds a gap |
| 8 | Conflict handling and reconciliation | Yes | Detects drift | Med | Control totals nightly | A mismatch rate above 0 |
| 9 | Indexing and query tuning | Yes | Speed on 1M to 10M rows | Med | Indexes from measured plans only | Slow query log |
| 10 | Cursor (keyset) pagination | Yes | Stable at deep pages | Low | Mandatory in manifests | n/a |
| 11 | Virtualized rendering | Yes | Low-end phones | Low | FlashList, TanStack Virtual | n/a |
| 12 | Bounded client caches | Yes | Memory safety | Low | Caps per client | Device crash reports |
| 13 | Connection pooling | Yes | Protects PostgreSQL memory | Low | Persistent Django connections, PgBouncer only if connection count proves it | More than about 80 connections |
| 14 | Redis cache | Yes | Fewer repeat queries | Low | Versioned keys, 128 MB, eviction on | Hit rate below 50 percent |
| 15 | Celery broker | Yes | Reliable background work | Med | Dedicated Redis, durable state in PostgreSQL | Broker incident |
| 16 | Queue priority and isolation | Yes | Exports never starve sync | Low | Separate queues and worker pools | Queue wait above 60 seconds |
| 17 | Rate limiting, query cancellation | Yes | Abuse and runaway queries | Low | Nginx limits, `statement_timeout`, cancel on client abort | n/a |
| 18 | Backpressure | Yes | Sync cannot bury the database | Low | 429 with retry-after | Persistent 429 |
| 19 | Retries and circuit breakers | Yes | Survive outages without storms | Low | Polly in connector, backoff with jitter in cloud calls | n/a |
| 20 | Graceful degradation, offline recovery | Yes | Honest behaviour under failure | Med | Banners, as-of stamps, kill switches | n/a |
| 21 | Tenant isolation, live authorization | Yes | Client trust | Med | Row-level security plus scope arrays | Any leak is a stop-ship |
| 22 | Secure sessions | Yes | Approved behaviour | Med | Section 8 | n/a |
| 23 | Least privilege, audit | Yes | Limits blast radius | Low | Section 8.7 | n/a |
| 24 | Encryption and secrets | Yes | Stolen disk or backup is useless | Low | Section 8.7 | Move to a vault when a second admin joins |
| 25 | Observability and sync lag alerts | Yes | Detect silent failure | Low | Metrics, uptime check, lag and outbox-age alerts | n/a |
| 26 | Backups, point-in-time recovery, restore tests | Yes | Recover from loss | Med | WAL plus base to Blob, monthly drill | Drill fails |
| 27 | Deployment rollback, backward-compatible migrations | Yes | Safe releases | Med | Expand then contract, canary tenant | n/a |
| 28 | API versioning | Yes | Old apps keep working | Low | `/v1`, additive changes only | First breaking change |
| 29 | Horizontal scaling | Defer | Not needed for the pilot | High | Single VM | CPU credits exhausted twice weekly, or p95 above target for 7 days |
| 30 | Service separation | Defer | FastAPI ingestion is already separate. Nothing else | High | Keep as is | Export load or AI load hurts interactive latency |
| 31 | Sharding, Kubernetes, Kafka, microservice sprawl | No | Adds cost and failure modes | High | Rejected for V1 | A measured need passes the feature gate |

---

## 11. Itemized Azure cost sheet and capacity

### 11.1 What is and is not known

**Verified:** nothing about Azure prices. My workspace cannot reach the Azure price service, and the only prices I saw came from an unofficial, undated tracker.
**What I need from you:** the quotation below. `V1-BUDGET-SHEET.xlsx` computes totals, GST and headroom as you paste numbers.

### 11.2 Exact quotation request (Azure Pricing Calculator, INR, pay as you go, 730 hours, Linux)

| Line | Managed PostgreSQL (4 GiB VM) | Self-managed, 4 GiB VM | Self-managed, 8 GiB VM |
|---|---|---|---|
| VM size | Standard_B2als_v2 (2 vCPU, 4 GiB) | Standard_B2als_v2 | Standard_B2as_v2 (2 vCPU, 8 GiB). Also quote Standard_B2ps_v2 (Arm) |
| Region | Central India (nearest to Mumbai and Thane) and South India for comparison | same | same |
| OS disk | 64 GiB, quote Standard SSD and Premium SSD | same | same |
| Data disk | none | 128 GiB, quote Standard SSD and Premium SSD | same |
| Managed PostgreSQL | Flexible Server Burstable B1ms, 32 GiB storage, backup storage | none | none |
| Backups | Included, verify retention | Blob storage 50 GB plus operations | same |
| Public IP | Standard static IPv4 | same | same |
| Outbound data | 100 GB a month | same | same |
| Monitoring | Basic metrics only. Do not enable log ingestion | same | same |
| Tax | 18 percent GST (verify) | same | same |

### 11.3 Decision rule (RL, SC for the money)

1. Obtain the three totals including GST.
2. **If the self-managed 8 GiB total fits ₹5,000, choose it** (RAM is the cache that makes 1M to 10M row reports usable).
3. **Else if the self-managed 4 GiB total fits, choose it for the pilot** with hard limits and 10M-row reports run as background jobs only.
4. **Else if the managed PostgreSQL total fits, choose it,** but note it has the least RAM per rupee.
5. **If none fits,** stakeholders choose between a written exception (about ₹5,500 all in as a planning figure, unverified), a reservation commitment, or a smaller pilot. **I will not silently exceed the cap.**

Reference points (UNVERIFIED): your supplied subtotals were ₹4,656 for the managed PostgreSQL option and ₹4,682 for the self-managed 8 GiB option, before tax. With 18 percent GST they become about ₹5,494 and ₹5,525. My derived estimate for the self-managed 4 GiB option is about ₹3,620 with tax. Do not treat any of these as a quote.

### 11.4 Resource budgets (starting values, MV)

| Service | 4 GiB VM | 8 GiB VM | CPU limit (Docker) |
|---|---|---|---|
| OS and Docker | 0.5 GB | 0.5 GB | n/a |
| Nginx | 64 MB | 64 MB | 0.2 |
| Django (2 or 3 workers) | 450 MB | 600 MB | 1.0 |
| FastAPI ingestion | 200 MB | 250 MB | 0.5 |
| Redis cache | 128 MB | 256 MB | 0.2 |
| Redis broker | 100 MB | 100 MB | 0.2 |
| Celery (interactive plus sync apply) | 300 MB | 400 MB | 0.7 |
| Celery exports, 1 job at a time | 300 MB | 500 MB | 0.5 |
| PostgreSQL | 1.0 GB | 2.0 GB | uses the rest |
| Free for cache and spikes | about 1 GB | about 3 GB | |

CPU limits are shares of a 2 vCPU burstable machine, so they overlap by design. Every container has a memory limit so a runaway process cannot take the host.

### 11.5 Tenant and concurrency assumptions (hypotheses, replace with Mama's client data)

| | Tenants | Named users | Concurrent interactive | Concurrent exports |
|---|---|---|---|---|
| Low | 1 to 2 | 10 | 3 | 1 |
| Expected pilot | 3 to 5 | 30 | 10 | 1 to 2 |
| Stress (test only) | 30 to 50 | 300 | 100 | 20 |

**Capacity boundary to state in writing:** the single VM is built for the pilot row. The stress row is a cost decision, not a tuning exercise.

### 11.6 Storage for 1 million and 10 million records (planning formula, MV)

Planning assumption: a representative posted line costs about 250 bytes of table data, and indexes roughly double to triple that. That gives about **0.5 to 1 GB per million lines and 5 to 10 GB per 10 million lines** including indexes, plus WAL and event retention. **Measure with the synthetic generator before trusting this.** Provision a 128 GiB data disk for the 10M case with headroom, keep disk use under 60 percent, and size compressed backups at roughly a third to a half of the database per retained copy.

### 11.7 Protection from CPU credit exhaustion and heavy exports

Alert when remaining CPU credits fall below 20 percent. Exports run one at a time, row-capped, streamed, on a limited CPU share. Nightly reconciliation and initial loads run at off-peak hours. If credits run out twice in a week, upsize (trigger below). The baseline CPU percentage of these sizes is UNVERIFIED.

### 11.8 Scaling thresholds, upgrade triggers and single-node limits

| Trigger | Action |
|---|---|
| Credits exhausted twice a week, or p95 above target for 7 days | Move to the next VM size (quote Standard_B4as_v2 or a D-series) |
| Database above 60 percent of disk | Grow disk |
| Exports delay sync by more than 60 seconds | Move workers to a second small VM (a quote needed) |
| A paying client requires an uptime commitment | Managed PostgreSQL and a second VM, with a new budget |
| Two incidents cost more than the next tier | Upgrade |

**Single-node limits (stated plainly):** the VM, its disk and the region are single points of failure. No high availability in V1. Targets for the pilot: **RPO 5 to 15 minutes, RTO 2 to 4 hours,** both MV. Zero downtime is not promised.

### 11.9 Costs kept separate from the ₹5,000 (SC for each number)

| Item | Note |
|---|---|
| SQL Server licensing | Client side. Check indirect-access terms |
| Client hosts, app store fees, developer labour, code-signing certificate | Outside Azure |
| **AI (F12)** | Per action cost = calls times tokens times price. Limits: at most 2 model calls per action, spend under 10 percent of that tenant's revenue, per-tenant cap, kill switch. **Revenue model unknown, so a monthly AI budget cannot be set yet** |
| **WhatsApp and email** | WhatsApp through the share sheet costs nothing. WhatsApp Business API and server email are priced per message or volume (verify India rates). Both need an approval decision |

---

## 12. Provider-side and client-side impact (user scenarios)

| Scenario | What the mill owner sees | What we see |
|---|---|---|
| Normal day | Invoice posted at the desk shows on the phone within seconds, stamped "as of" | Lag graph under 30 seconds, outbox age near zero |
| Office power cut for 2 hours | Reports still open with a banner "office last confirmed 14:10". After the lease, cloud reports for that tenant pause under the default policy and a clear message explains why. Sign-in is unavailable | Heartbeat alert, outbox grows, nothing lost |
| Power returns | Banner clears, data catches up | Outbox drains, control totals reconcile |
| Accountant leaves, admin removes access at the desktop | Phone logs out within about 30 seconds while connected. Tabs close and data is cleared | `credential_version` event, token deletion, audit entry |
| Same event while office is offline | Access continues until the lease ends **unless the tenant admin uses the cloud suspend button, which is immediate** | Audit shows who suspended whom |
| Owner shares a statement on WhatsApp | A clean read-only link or PDF with an "as of" stamp. Link expires. Permission rechecked when opened | Communication audit records "initiated" |
| Month-end 10 lakh row report | Starts instantly, progress shown, file notified when ready | Export queue isolated from sync |
| New report requested | Appears for the right people the same day, no app update | Manifest PR, parity gate green |
| Database restore at the client (bad day) | A banner "data being rebuilt", old data visible and labeled until swap | `source_epoch` change, shadow load, atomic swap |
| Cloud VM dies | Maintenance page. Desktop keeps working | Rebuild and restore within RTO, drill-verified |

---

## 13. Feature portfolio: essential, premium, unique

**What I have and what I do not.** The authoritative feature register and Notion export were **not supplied to me.** The only approved labels in the prompts are F03 to F12 and the items named below. I did **not** invent feature IDs, requirements or percentages. Where the register would supply a field, the table says so. Classification is my recommendation (SC).

| Label | Approved name (as given) | Class | Client problem | Cross-platform | Dependencies | Complexity | Cloud cost effect |
|---|---|---|---|---|---|---|---|
| F03 | Dynamic reporting | Essential | Reports differ by client and change often | Manifest renders on all four | Manifest, parity gate, ingestion | High | Low, but drives DB size |
| F04 | Live permission | Essential | Owners must control who sees what, instantly | All | Permission sync, lease policy | High | Low |
| F05 | Filters, search, grids | Essential | Finding the right rows quickly on a phone | All | Keyset paging, indexes | Med | Query load |
| F06 | Exports and print | Essential | Reports must leave the app as Excel, PDF, paper | All | Export queue | Med | Disk, CPU spikes |
| (unnumbered) | Mobile printing | Premium, with unique potential | Printing from the godown or market | Android, iOS | F06 | Med to High (devices vary) | None |
| F07 | Preferences, favourites, recents | Essential | Fast daily access, same on every device | All including desktop | Shared-state API | Low | Low |
| F08 | Monitoring | Essential | We must know before the client does | Provider | Metrics, alerts | Low | Free tier only |
| F09 | Sharing | Unique | A shared clean report is what spreads by word of mouth | All | Permission recheck, links, audit | Med | Storage, egress |
| F10 | Communication audit | Premium | Owners want proof of what was sent | All | F09, audit | Low | Low |
| F11 | BI | Premium | Trends and top-N without spreadsheets | All | F03 and summaries | High | Query load |
| F12 | AI (approved capabilities) | Unique | Explain numbers, draft reminders, read inputs | All | Guardrails, human confirm, cost caps | High | **Separate usage budget** |

**Remaining fields for each feature** (approved functional requirements, acceptance criteria, readiness status) must come from the authoritative register. **Readiness status for every feature is "not scored": no evidence exists yet** and I will not declare anything complete. Architecture decisions map to the existing readiness workflow like this: sync, reports and auth ADRs feed the production-readiness checklist, and each feature enters its own gate with its own evidence.

**Scope-change candidates from my earlier packs, highlighted for explicit approval (and my advice: reject all of them):** one drill level first (F05), direct thermal printing "to be scoped" (mobile printing), reduced F11 and F12 depth, and "drafts not replicated." Sequencing inside V1 is acceptable. Reducing depth is not, without your written approval.

**Capacity blocker (not a decision):** all of this in V1 on this budget is a large scope. I cannot size it without team size, the register, and the F11 and F12 definitions. If it does not fit the calendar, the honest options are a later date, more people, or an explicit approved reduction.

### 13.1 Feature dependency map

```mermaid
flowchart LR
  CONTRACT[Contract freeze] --> MOCK[Mock API + fixtures]
  CONTRACT --> SYNC[Sync: outbox, CT, ingestion]
  SYNC --> F03[F03 Dynamic reporting]
  SYNC --> F04[F04 Live permission]
  F03 --> F05[F05 Filters, search, grids]
  F03 --> F06[F06 Exports, print]
  F06 --> MP[Mobile printing]
  F03 --> F11[F11 BI]
  F04 --> F09[F09 Sharing]
  F06 --> F09
  F09 --> F10[F10 Communication audit]
  F03 --> F12[F12 AI]
  F04 --> F12
  STATE[Shared-state API] --> F07[F07 Preferences, favourites, recents]
  OBS[Monitoring] --> F08[F08 Monitoring]
```

### 13.2 Word-of-mouth bets (hypotheses, none proven)

A branded, read-only shared report (F09). An outstanding-reminder composer where the user taps send (F09 and F10). AI "explain this number" (F12). An owner's phone view of three numbers with a freshness stamp. Mobile print. **Test:** show prototypes to 5 owners, count who asks for it and who mentions it to someone else (evidence level E2) before investing further.

---

## 14. Desktop ERP integration contract

The full actionable contract is the companion file `DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md`. Summary of **what must be agreed before mobile development starts** (the rest can be built later without mobile redesign):

**Freeze before mobile code:** stable IDs and keys, money and quantity precision, document semantics, event and command envelopes, manifest format and component vocabulary, error codes, permission and session contract, OpenAPI v1 and shared state API, freshness rules.
**Desktop tasks that can follow later:** outbox and posting service, Change Tracking enablement, Command Host, credential verifier, connector installer. Mobile and web build against mocks meanwhile.

---

## 15. Mobile-first parallel development roadmap

**Approval gate:** nothing below starts until you write "LOCK" with the stakeholder choices resolved. No scaffolding, no paid resources, no client data before that.

### 15.1 Repository structure (monorepo, RL)

```
isolutions/
  apps/mobile/          Expo, React Native, TypeScript
  apps/web/             React, Vite, TypeScript
  services/api/         Django + DRF
  services/ingest/      FastAPI
  connector/            .NET Worker Service
  packages/contracts/   OpenAPI, JSON Schema, generated TS types, Zod
  packages/report-core/ manifest parsing, shared TS logic (not UI)
  packages/fixtures/    synthetic textile data generator
  infra/                Docker Compose, Nginx, backup scripts, runbooks
  docs/                 ADRs, contract, test evidence
```

Tooling: pnpm and Turborepo for JavaScript, uv for Python, GitHub Actions for CI with a required review check, CODEOWNERS.

### 15.2 Implementation sequence

| Milestone | Content | Exit evidence |
|---|---|---|
| M0 | Contract freeze and stakeholder choices | Signed contract, closed SC items |
| M1 | Mock API, generator, contract tests, shared TS models | CI green on contract tests |
| M2 | Mobile and web shells: login screen against mock, report list, one report end to end, design tokens and components | Demo on real low-end Android |
| M3 | Backend: Django, ingestion, apply worker, manifests, parity gate on 3 real reports | Parity green on both engines |
| M4 | Connector prototype on masked database, outbox and Change Tracking, reconciliation | Source impact and lag measured |
| M5 | Feature waves in dependency order (13.1), each through its own readiness gate | Per-feature evidence |
| M6 | 1M then 10M synthetic load, failure tests, restore drill, security tests | Section 17 passes |
| M7 | Controlled pilot with one client, then rollout | Pilot report |

Development environment: Docker Compose for the cloud stack, a masked SQL Server container for the connector, Expo for mobile. Testing layers: unit, contract (Schemathesis against OpenAPI), report parity, end-to-end (Playwright, Maestro), load (k6), security (dependency, secret and injection checks). Deployment: tagged containers, canary tenant, tested rollback.

---

## 16. Failure scenarios and recovery procedures

| Scenario | Detection | Safe behaviour | Recovery procedure | Owner |
|---|---|---|---|---|
| Source offline or network down | Heartbeat missing | Banner with last-confirmed time, lease policy applies | Outbox drains on return, control totals confirm | Connector owner |
| Partial or duplicate batch | Sequence gap, checksum | Old documents stay | Idempotent replay | Cloud owner |
| Out-of-order event | Version check | Ignored | None needed | Cloud owner |
| Child row deleted | Document version bump | Whole child set replaced | n/a | Connector owner |
| Change Tracking retention expired | Cursor invalid | Entity marked rebuilding | Scoped rebuild | Connector owner |
| Source database restored | Epoch check | Banner, old data labeled | New epoch, shadow load, atomic swap | Connector and cloud |
| Schema change at source | Schema version mismatch | That entity pauses | Upconvert or deploy new major | Desktop and cloud |
| Reconciliation mismatch | Nightly totals | As-of warning on affected slice | Scoped resend | Cloud owner |
| Command timeout | State `UNKNOWN_PENDING_CONFIRMATION` | No blind retry | Read `CommandInbox` by id | Connector owner |
| Conflicting or unauthorized command | Reject code | Audited rejection | None | ERP business service |
| Cloud VM or PostgreSQL failure | Uptime probe | Maintenance page, desktop unaffected | Rebuild from scripts, restore from backup | Cloud owner |
| Redis cache restart | Metrics | Cache misses only | Auto | Cloud owner |
| Broker restart or loss | Queue depth | Jobs resume from PostgreSQL job table | Re-enqueue from table | Cloud owner |
| Worker crash or duplicate job | Task state | Idempotent jobs | Retry | Cloud owner |
| Failed restore | Drill | n/a | Fix before pilot | Cloud owner |
| Bad deployment | Canary errors | Old version stays | Rollback within 10 minutes | Cloud owner |
| CPU credit exhaustion | Credit alert | Exports paused | Upsize | Cloud owner |
| Permission revoked while connected | Version change | Tabs close, data cleared | n/a | Cloud owner |
| Permission revoked while source offline | Not detectable | Policy (section 8.4) applies. Cloud suspend is instant | Revocation lands on reconnect | Stakeholders |
| Cross-tenant leak or unauthorized share | Isolation tests, audit | Request denied | Incident procedure, stop-ship | Cloud owner |
| Export or share by revoked user | Recheck at run and download | Fails | n/a | Cloud owner |
| Low-end phone, slow network | Device tests | Small pages, skeletons, bounded memory | Reduce page size | Mobile owner |

---

## 17. Security and performance acceptance tests (hypotheses until measured)

| # | Test | Pass condition |
|---|---|---|
| 1 | Ordinary read API at expected load | p95 under 500 ms |
| 2 | First mobile list on a named low-end Android, 4G | Under 2 seconds |
| 3 | Healthy sync lag | p95 at most 30 s, warning above 60 s |
| 4 | Desktop write regression with connector | p95 at most 10 percent worse than baseline |
| 5 | Calculation fixtures and report parity | 100 percent match |
| 6 | Tenant isolation suite | Zero leaks |
| 7 | Kill connector mid-batch 100 times | No half-synced document |
| 8 | Duplicate and out-of-order replay | Same final state |
| 9 | Initial load of 1M and 10M rows with live changes | Counts and sums reconcile |
| 10 | Office offline one day, then reconnect | Outbox drains, nothing lost |
| 11 | Change Tracking retention expiry | Detected, scoped rebuild works |
| 12 | Source database restore | Epoch change detected, swap succeeds |
| 13 | ERP password change | All devices signed out within 2 minutes |
| 14 | Account deactivated | All devices signed out within 2 minutes |
| 15 | 15-minute inactivity logout | Every platform, to the minute |
| 16 | Permission removed with a report open | Data cleared within 60 seconds |
| 17 | Revoked user's export | Fails at download |
| 18 | Command tests | Duplicate id returns original result, stale version rejected, timeout leaves unknown state |
| 19 | Backup restore drill | Meets RTO |
| 20 | VM loss | Rebuild within RTO |
| 21 | CPU credit soak | Degrades gracefully, alert fires |
| 22 | Heavy concurrent exports | Interactive p95 holds |
| 23 | Deployment canary and rollback | Under 10 minutes |
| 24 | Security checks | Dependency, secret and injection scans clean, rate limits hold |

---

## 18. Final decision closure table

Deadlines are **development milestones** (section 15.2), not calendar dates, because team size and start date are unknown.

| ID | Issue | Status | Recommended resolution | Owner | Evidence needed | Acceptance condition | Milestone |
|---|---|---|---|---|---|---|---|
| D-01 | Azure budget | SC, MV | Section 11.3 rule | Sathwik | Calculator quotes for the three options incl. GST | One option at or under ₹5,000, or written exception | M0 |
| D-02 | PostgreSQL option | RL, MV | Self-managed 8 GiB if it fits, else self-managed 4 GiB | Sathwik | D-01 plus load test and restore drill | Benchmarks and drill pass | M6 |
| D-03 | Offline permission policy | SC | P3 for discussion, default P1 at 30 minutes | Mama, Sathwik, 3 prospect clients | Written decision | Policy recorded in contract | M0 |
| D-04 | Re-login during office outage | SC | S1 strict, S2 designed but off | Mama, Sathwik | Written decision | Recorded | M0 |
| D-05 | Connector ownership split | SC | We build connector, desktop developer builds outbox, Command Host, verifier | Sathwik, desktop developer | Signed agreement | Contract accepted | M0 |
| D-06 | Business write commands from mobile or web | SC | Keep disabled in V1, one ADR per write type later | Mama | Functional approval per command | None enabled without ADR | Post-V1 |
| D-07 | Drafts replication | RL, SC | Posted only, confirm reports need no drafts | Desktop developer, Mama | List of draft reporting needs | Confirmed or draft event added | M0 |
| D-08 | Revenue model | SC | Decide before F12 budget | Mama | Written model | AI monthly budget set | M0 |
| D-09 | AI and communications budgets | SC | Separate monthly lines | Mama | Numbers | Recorded | M0 |
| D-10 | WhatsApp and email method | SC | Share sheet in V1, server sends need approval and cost | Mama | Decision | Recorded | M0 |
| D-11 | Authoritative feature register | SC | Supply register and Notion export | Mama, Sathwik | File | Each feature carries approved requirements | M0 |
| D-12 | INI structure and importer | RL | Manifest canonical, importer from INI | Desktop developer | Sample INI and SQL | 3 reports convert and pass parity | M3 |
| D-13 | SQL Server editions and versions at clients | MV | Collect from 5 clients | Mama | Table | Change Tracking and snapshot isolation confirmed | M0 |
| D-14 | Change Tracking edition support, `MIN_ACTIVE_ROWVERSION` behaviour, truncate behaviour | MV | Test on target editions | Connector owner | Test log | All behave as assumed | M4 |
| D-15 | Source impact | MV | Measure with and without worker | Connector owner | p95 numbers | Within 10 percent | M4 |
| D-16 | Sync lag and reconciliation | MV | PoC on masked data | Connector owner | Lag graph, mismatch count | p95 at most 30 s, zero mismatches | M4 |
| D-17 | Restore and epoch handling | MV | Restore drill on the source | Connector owner | Drill report | Swap succeeds | M6 |
| D-18 | Performance at 1M and 10M | MV | Load plan 11 and 15 | Cloud owner | Reports | Section 17 targets | M6 |
| D-19 | CPU credit behaviour | MV | Soak test | Cloud owner | Metrics | Graceful, alert fires | M6 |
| D-20 | Backup and restore | MV | Monthly drill | Cloud owner | Drill report | RTO met | M6 |
| D-21 | Login relay, lockout, `VerifyCredential` | RL, MV | Build per contract | Desktop developer, cloud owner | Security tests | Tests 13 to 15 pass | M5 |
| D-22 | Tenant isolation | MV | Row-level security plus suite | Cloud owner | Suite | Zero leaks | M6 |
| D-23 | Report parity on 3 real reports | MV | Golden fixtures | Report owners, desktop developer | CI | 100 percent match | M3 |
| D-24 | Money and rounding contract | SC, MV | Desktop declares rules, CA reviews | Desktop developer, CA | Rule document | Fixtures agree | M0 |
| D-25 | F11 and F12 definitions and V1 capacity | SC | Define, estimate, compare to calendar | Mama, Sathwik | Definitions, estimate | Plan fits or approved change | M0 |
| D-26 | Mobile printing method | SC, MV | Define supported printers and paper widths | Mama | List | Tested on listed devices | M5 |
| D-27 | Library and runtime versions | MV | Compatibility sheet then pin | Connector owner, cloud owner | Sheet | Pinned, scanned | M1 |
| D-28 | 1 April 2027 cutover date | SC | Keep OPEN until accountants confirm | Mama | Written confirmation | Recorded | M0 |
| D-29 | DPDP obligations | MV | Legal review of processor role | Sathwik, advisor | Review | Gaps listed | M6 |
| D-30 | Word-of-mouth bets | MV | 5-owner prototype test | Mama, Sathwik | Observation notes | E2 evidence | M2 |

**What closing this table means:** design lock, not production readiness. Release requires every MV item at pass.

---

## Sources

- [Microsoft Learn: Track data changes (SQL Server)](https://learn.microsoft.com/sql/relational-databases/track-changes/track-data-changes-sql-server): VERIFIED that Change Data Capture needs Standard or Enterprise. Change Tracking edition support not confirmed.
- [Azure Pricing Calculator](https://azure.microsoft.com/pricing/calculator/) and [Azure Retail Prices API](https://learn.microsoft.com/rest/api/cost-management/retail-prices/azure-retail-prices): the official quotation sources. Not reachable from my workspace.
- Unofficial price tracker pages used only for the reference figures: [B2als_v2](https://www.azurespeed.com/AzureVmPricing/Standard_B2als_v2), [B2as_v2](https://www.azurespeed.com/AzureVmPricing/Standard_B2as_v2). Undated, compute only, not a quote.
