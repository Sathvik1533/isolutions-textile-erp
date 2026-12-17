# Desktop ERP Integration Contract V1 (draft for signature)

Written 17 Dec 2026. Companion to `V1-FINAL-DECISION-PACKAGE-17DEC`. Audience: the desktop ERP developer and our mobile, web and backend team.

**Status labels:** AP approved requirement. RL recommended for design lock. SC requires stakeholder choice. MV requires measurable verification before production release.
**Verbs:** MUST means the contract requires it. SHOULD means recommended. MAY means optional.
**Rules for this document:** no real client data is used anywhere. Every example is invented. Anything not yet known is marked `OPEN` with an owner. Approving this contract freezes the design. It does not prove anything works.

---

## Part A. Agree before mobile development starts (freeze list)

| # | Item | Section |
|---|---|---|
| A1 | Stable entity IDs and keys | 1 |
| A2 | Tenant, company, branch, outlet, financial-year ownership | 2 |
| A3 | Money, quantity and date rules | 3 |
| A4 | Document semantics (posted, revised, cancelled) | 4 |
| A5 | Event envelope and command envelope | 5 and 8 |
| A6 | Report manifest and component vocabulary | 9 |
| A7 | Error codes and acknowledgements | 10 |
| A8 | Authentication, session and permission contract | 11 and 12 |
| A9 | OpenAPI v1 and shared-state API | 13 |
| A10 | Freshness rules and compatibility policy | 14 |
| A11 | Test fixtures and acceptance criteria | 16 |

## Part B. Desktop tasks that can be finished later (mobile and web work against mocks meanwhile)

Outbox table and posting service (section 6), Change Tracking enablement (7), Command Host (8), credential verifier (11), connector installation (15), real data exports for fixtures. **None of these change the contract in Part A if the contract is followed.**

---

## 1. Stable entity IDs and canonical models (A1)

| Rule | Detail | Status |
|---|---|---|
| Every business entity has a **stable surrogate ID** that never changes and is never reused | Recommended: `uniqueidentifier` created at insert (`NEWSEQUENTIALID()` keeps indexes tidy). If the desktop already uses integer IDs, an integer is acceptable **only if it is never reused and survives backup and restore.** `OPEN: D-ID-01, desktop developer` | RL |
| Every document also has a **natural key** | `(doc_type, company_id, financial_year_id, number)` | RL |
| Cloud key | `(tenant_id, entity_id)` for masters and `(tenant_id, doc_type, entity_id)` for documents | RL |
| Child rows | Composite primary key that **starts with the parent key**, for example `(invoice_id, line_no)` | RL |
| Canonical document groups | Sales and purchase invoices, challans in and out, orders, receipts and payments, debit and credit notes, journal vouchers, stock adjustments, opening balances | RL |
| Canonical master groups | Party, item and fabric, shade or design, godown, units and conversions, tax and HSN rates, company, branch, outlet, financial year, print templates | RL |

The full list of entities with fields is produced from the real schema in the developer's **gap report** (the first deliverable of the developer prompt). `OPEN`.

---

## 2. Ownership keys (A2)

Every row in every replicated table, event, command and report parameter carries: `tenant_id`, `company_id`, and where applicable `branch_id`, `outlet_id`, `financial_year_id`. A user's allowed scope is a set of these keys. **A cloud query without scope parameters is rejected by the query layer.**
Financial year runs 1 April to 31 March, business dates are IST dates.

---

## 3. Money, quantity and date rules (A3)

| Value | Type in SQL Server | JSON form | Rule |
|---|---|---|---|
| Amount | `decimal(18,2)` | string, for example `"1234.50"` | Never floating point |
| Rate | `decimal(18,4)` | string | Per meter, kg or taka as declared |
| Quantity | `decimal(18,3)` | string | Unit stated on each line |
| Percentage | `decimal(9,4)` | string | |
| Business date | `date` | `"2027-03-31"` | IST |
| Timestamp | `datetime2(3)` UTC | ISO 8601 with `Z` | |

**The calculation contract (RL, SC for the rule text, owner: desktop developer with the accountant):** the desktop calculates tax, rounding, rates times quantity and totals **once, at posting.** The document event carries the finished amounts. The cloud only sums, counts, groups and sorts. The rounding rule (per line or per document, half-up or other) **MUST be written down** and shipped as part of the fixtures. `OPEN: D-24`.

---

## 4. Document semantics (A4)

| Rule | Detail |
|---|---|
| Replicated only when **posted** | Drafts are not replicated (RL, `OPEN: D-07` confirm reports need no drafts) |
| Posting is one transaction | Business rows, ledger postings, stock postings and the outbox event commit together or not at all |
| Posted rows are immutable | A correction is a **new version** of the document (`revised`, `doc_version + 1`) or a **reversal document** (`cancelled` plus reversal postings) |
| Deletion | Posted documents are never hard deleted. Cancel instead. Hard deletes of replicated rows are forbidden |
| Document version | Integer, starts at 1, increases on every change |
| Period lock | A closed financial period rejects changes. Commands that hit it return `E_PERIOD_CLOSED` |

---

## 5. Event envelope (ERP to cloud) (A5)

```json
{
  "event_id": "0b0f7e0e-0000-4000-8000-000000000001",
  "site_id": "site-demo-01",
  "source_epoch": "e3b0c442-0000-4000-8000-000000000002",
  "seq": 18452,
  "tenant_id": "tenant-demo",
  "entity_type": "SalesInvoice",
  "entity_id": "5a1d2c3e-0000-4000-8000-000000000003",
  "event_type": "posted",
  "doc_version": 1,
  "schema_version": 1,
  "occurred_at": "2027-03-31T06:30:12.345Z",
  "keys": {"company_id": "C1", "branch_id": "B1", "outlet_id": "O1", "financial_year_id": "FY2026-27"},
  "snapshots": {"party_name": "Demo Textiles", "units": {"meter": "MTR"}},
  "payload": {"header": {}, "lines": [], "taxes": [], "postings": {"ledger": [], "stock": []}}
}
```

| Field | Rule |
|---|---|
| `seq` | Monotonic per site and epoch, assigned from the outbox identity. **Ordering for reading uses the rowversion watermark, not `seq`** (section 6) |
| `source_epoch` | New value whenever the source database was restored or rebuilt |
| `snapshots` | Display names and units at posting time so the cloud never waits for a master |
| `event_type` | `posted`, `revised`, `cancelled` for documents. `master.upsert`, `master.delete`, `permission.changed` come from Change Tracking reads and use the same envelope with `entity_type` set |

---

## 6. Outbox implementation (desktop developer) (RL, MV)

DDL, watermark and rules are in `V1-ARCHITECTURE-LOCK-PACK-17DEC` section 1.5. Contract points:

1. One **posting service** is the only code allowed to post documents. Every posting path (screens, imports, bulk tools, scheduled jobs, stored procedures) goes through it.
2. The posting service writes business rows, postings and the outbox row in **one transaction.**
3. `RV rowversion` has a nonclustered index. The connector reads `WHERE RV < MIN_ACTIVE_ROWVERSION() AND RV > @last ORDER BY RV`. *(UNVERIFIED behaviour, test D-14.)*
4. Payload size per event SHOULD stay under 1 MB. Larger documents are split into a header event plus continuation events only by agreement.
5. Outbox rows are deleted by the connector only after the cloud's durable ack plus the retention window (default 30 days).
6. **Test the discipline:** an automated test MUST fail if any posting code path writes a document without an outbox row. A nightly job compares document counts and totals against the cloud control totals to catch bypasses.

---

## 7. Change Tracking implementation (RL, MV)

| Requirement | Detail |
|---|---|
| Scope | Masters, users, roles, grants, permission tables |
| Primary keys | Every tracked table MUST have one |
| Child tables | Composite key starting with the parent key |
| Database settings | Snapshot isolation allowed. Change Tracking retention at least 14 days, automatic cleanup |
| Forbidden on tracked tables | Truncate and partition switching (behaviour UNVERIFIED, test) |
| Columns | Connector reads an **allowlist**. Password hashes, tokens and secrets are never on the allowlist |
| Poll rate | Permission tables every 2 to 5 seconds, masters every 5 to 15 seconds |
| Retention expiry | Connector detects an invalid cursor and requests a scoped rebuild |
| Edition note | **VERIFIED:** Change Data Capture needs Standard or Enterprise. **UNVERIFIED:** Change Tracking on all editions, confirm (D-13, D-14) |

---

## 8. Source-side authorized command handlers (A5, RL, disabled for business writes in V1)

### 8.1 Command envelope (cloud to ERP)

```json
{
  "command_id": "9c1b7a10-0000-4000-8000-000000000004",
  "idempotency_key": "demo-key-0001",
  "site_id": "site-demo-01",
  "tenant_id": "tenant-demo",
  "type": "RUN_SOURCE_REPORT",
  "schema_version": 1,
  "issued_by_user_id": "u-demo-17",
  "issued_at": "2027-03-31T06:31:00Z",
  "expires_at": "2027-03-31T06:31:30Z",
  "expected_version": null,
  "payload": {"report_id": "stock.fabric_by_godown", "params": {"as_of": "2027-03-31"}},
  "signature": "ed25519:..."
}
```

### 8.2 Handler contract

| Rule | Detail |
|---|---|
| Transport | Connector long-polls the cloud over outbound HTTPS. No inbound port |
| Verification | Connector checks signature (pinned public key), expiry, site, schema version |
| Delivery to ERP | Over a named pipe or loopback to the **ERP Command Host**, which calls the same business service the WPF screens use |
| Authorization | Command Host **re-authorizes `issued_by_user_id` from SQL Server's own permissions.** The connector and cloud checks do not replace this |
| Idempotency | `sync.CommandInbox` has `command_id` as primary key. The outcome is written **in the same transaction** as any business change |
| Result codes | `ACCEPTED`, `REJECTED` (with code), `EXECUTED`, `FAILED` |
| Never | The connector never writes business tables. The cloud never sends SQL |

### 8.3 V1 command types (read and control only)

`VERIFY_CREDENTIAL`, `RUN_SOURCE_REPORT`, `PERMISSION_REFRESH`, `RESYNC_SCOPE`.

### 8.4 Future business commands (ALL disabled, each needs separate functional approval and an ADR: SC)

Create a draft sales order, approve an order, record a receipt, change a master record, cancel an unposted document, attach a note. Each future command will need: business rule owner, validation list, period-lock behaviour, conflict rule (`expected_version`), audit text, and acceptance tests.

### 8.5 Timeout and confirmation

Expired **before delivery**: cancelled, safe. Delivered with no result by the deadline: `UNKNOWN_PENDING_CONFIRMATION`. On reconnect the connector reports `CommandInbox` status for that `command_id`. The same action is **never** re-sent under a new id.

---

## 9. Shared report manifest and SQL definitions (A6, RL, MV)

### 9.1 Manifest fields

`id`, `version`, `title` (English and Hindi), `group`, `min_client_version`, `sensitivity` (ordinary or sensitive, used by the offline policy), `permissions` (roles, scope keys), `parameters` (typed), `columns` (typed, with totals), `summary_cards`, `sort` (with null ordering stated), `page` (sizes and keyset columns), `drilldown` (target report and parameter mapping), `outputs` (excel, pdf, print, share), `engines` (file for `postgres` and `mssql`).
The worked example is in the Lock Pack section 2.3.

### 9.2 Component vocabulary (versioned, fixed)

Parameter types: text, number, money, date, date range, id list, enum. Column types: text, number, decimal(scale), money, date, status badge. Summary cards: sum, count, min, max, delta. Drill actions: open report, open document view. **A new type is a client release.** Manifests carry `min_client_version` so older clients hide reports they cannot draw.

### 9.3 SQL definition rules

1. Parameterised only. No string-built SQL.
2. **Every query takes the user's scope arrays** (company, branch, outlet, financial year) as required parameters.
3. Stable column names and order as in the manifest.
4. Explicit `ORDER BY` with a unique tiebreaker and explicit null ordering.
5. Keyset pagination for lists.
6. **Cloud (PostgreSQL) queries may only sum, count, min, max, group, join and sort stored values.** No tax, rounding, rate times quantity or exchange logic.
7. Source-only reports are marked in the manifest and run on SQL Server through the connector.

### 9.4 INI importer (OPEN: D-12)

The desktop `.ini` structure was not supplied. **Recommendation:** the manifest is canonical, and an importer converts INI to manifest and fails on anything it cannot map. The desktop developer owns the importer. Acceptance: 3 real reports convert and pass parity.

### 9.5 Parity gate (CI)

SQL Server and PostgreSQL containers load the same golden fixture. Both definitions run with the same parameters and scope. Results must match exactly on values, ordering, totals and paging. A mismatch blocks release.

---

## 10. Error codes and acknowledgement behaviour (A7)

| Code | HTTP | Meaning |
|---|---|---|
| `E_UNAUTHENTICATED` | 401 | Token missing, expired or revoked |
| `E_FORBIDDEN` | 403 | User or site lacks permission |
| `E_SCOPE_REQUIRED` | 400 | Query missing scope parameters |
| `E_VALIDATION` | 422 | Parameters invalid |
| `E_STALE_VERSION` | 409 | `expected_version` or `base_version` is behind |
| `E_PERIOD_CLOSED` | 409 | Financial period locked |
| `E_EXPIRED` | 410 | Command or link expired |
| `E_UNSUPPORTED_SCHEMA` | 400 | Schema version not supported |
| `E_DUPLICATE` | 200 | Same id seen before, original result returned |
| `E_SOURCE_BUSY` | 503 | Source slow or offline, retry after |
| `E_STALE_PERMISSIONS` | 403 | Lease expired under the active policy |
| `E_RATE_LIMITED` | 429 | Slow down, `Retry-After` header |
| `E_INTERNAL` | 500 | Unexpected, correlation id returned |

**Ingestion acknowledgement:** two levels. `received` means the batch is durably stored. `applied` means documents are visible. The connector never deletes outbox rows on `received` alone before the retention window.

---

## 11. Authentication and credential verification (A8, RL, MV)

| Item | Contract |
|---|---|
| Function | `VerifyCredential(username, password) -> {ok, user_id, active, credential_version}` provided by the desktop developer (stored procedure or library). Uses the ERP's existing password check |
| Lockout | Failed attempts counted at the site. Cloud also throttles per IP and per user |
| Password relay | Client encrypts the password to the site's public key. Cloud relays ciphertext. Site keys are rotated on a schedule. Each request carries a nonce to stop replay |
| Session broker for the desktop | When a desktop user needs cloud shared state, the connector gives the cloud a signed assertion that this user was verified locally. The desktop never stores a cloud password |
| `credential_version` | Integer on the user record. The desktop MUST increase it on password change, admin reset, deactivation, role change that requires re-login |
| Hashes | **Never leave SQL Server. No hash, salt or verifier is replicated.** (AP) |
| Inactivity logout | **15 minutes on every platform** (AP) |
| Multi-device | Simultaneous sessions allowed. Logout affects the current device unless global revocation applies (AP) |
| Re-login during office outage | `OPEN: SC D-04` strict re-entry by default |

Token rules: access token 5 to 10 minutes, rotating refresh token bound to the device, stored hashed in the cloud.

---

## 12. Permissions and session revocation (A8, RL, MV)

**Grant model replicated to the cloud:** user, tenant, company, branch, outlet, financial year, role, report access list, deny flag, `permission_version`.
**While connected (targets, MV):** desktop change, cloud denial of new requests within about 30 seconds, open apps cleared by a push or server-sent hint, all refresh tokens deleted on `credential_version` change.
**While the source is offline:** desktop changes cannot reach the cloud. Policy `P1, P2 or P3` applies (`OPEN: SC D-03`, default P1 with a 30-minute lease). The cloud suspend button and deny list work instantly and only remove access.
**Open report behaviour:** every page, filter change and export re-checks permission. A report on screen re-checks every 60 seconds. On denial: clear data from memory, close affected tabs, disable outputs.

---

## 13. OpenAPI v1 outline (A9)

Base path `/v1`. Additive changes only inside a major version. Generated TypeScript models and Zod validators come from the OpenAPI file.

| Group | Endpoints |
|---|---|
| Auth | `POST /v1/auth/login`, `POST /v1/auth/refresh`, `POST /v1/auth/logout`, `GET /v1/me` (permission summary and data freshness) |
| Reports | `GET /v1/report-groups`, `GET /v1/reports`, `GET /v1/reports/{id}/manifest`, `POST /v1/reports/{id}/runs`, `GET /v1/reports/{id}/summary` |
| Exports and shares | `POST /v1/exports`, `GET /v1/exports/{id}`, `POST /v1/shares`, `GET /s/{token}` |
| Shared state | `GET` and `PUT /v1/state/preferences`, `/v1/state/favourites`, `/v1/state/recents`, `GET /v1/state/changes?since=cursor` |
| Admin (provider and tenant admin) | `POST /v1/admin/deny`, `GET /v1/admin/audit`, feature switches |
| Ingestion (site only) | `POST /ingest/v1/batches`, `GET /ingest/v1/checkpoint`, `POST /ingest/v1/heartbeat`, `POST /ingest/v1/control-totals` |
| Commands (site only) | `POST /site/v1/commands/poll`, `POST /site/v1/commands/{id}/result` |
| Updates (site only) | `GET /site/v1/connector/update-manifest` |

Shared-state sync for clients is **pull with a change cursor**, plus a lightweight push or server-sent hint to say "pull now". No persistent socket service is required in V1.
`OPEN: JSON Schema files for each event and command type are produced from the real schema after the gap report.`

---

## 14. Synchronization rules and freshness (A10)

| Rule | Value (proposal) |
|---|---|
| Healthy lag target | p95 at most 30 seconds, warning above 60 seconds (MV) |
| Freshness stamp | Every report response includes `data_as_of`, the **lower** of the applied outbox and Change Tracking watermarks |
| Reconciliation | Nightly control totals per company, day, document type. Mismatch triggers scoped resend and an as-of warning |
| Compatibility | Cloud accepts current and previous major schema. Connector reports its version. Unknown fields ignored. Breaking change needs a new major version beside the old |
| Retention | Outbox 30 days after ack. Change Tracking at least 14 days |
| Source epoch change | Tenant shows "rebuilding", old data labeled, atomic swap on completion |

---

## 15. Connector installation, updates and rollback (MV)

| Item | Contract |
|---|---|
| Form | .NET Worker Service installed as a Windows service under a low-privilege virtual account |
| SQL privileges | Read on allowlisted tables and the `sync` schema, execute on `sync` procedures, view Change Tracking. **No write on business tables** |
| Network | Outbound HTTPS only to our domain. No inbound ports |
| Install | Signed installer. Records version and site id |
| Update | Signed update manifest from the cloud. Download, verify signature and hash, stage, swap, keep previous version. Canary sites first. Offline sites update when they reconnect |
| Rollback | Automatic after 3 failed health checks in 10 minutes. Manual: reinstall previous version |
| Full removal | Stop service, disable Change Tracking on tracked tables, drop the connector login |
| Support | Logs stay local, no business data in logs, a diagnostic bundle can be created on request |

---

## 16. Test fixtures, expected results and acceptance criteria (A11)

**Fixtures (the developer supplies masked, invented data; no real client data):**
1. A small tenant: 2 companies, 3 branches, 20 parties, 50 items, 200 documents with lines, taxes and postings.
2. Edge cases: partial return, shrinkage, shortage, dual-unit lines (meter, kg, taka), a cancelled invoice, a revised invoice, a deleted child line inside a revision, an opening balance, a 31 March and a 1 April document.
3. Expected outputs for 3 reports, exact to the paisa.
4. Users: one with full access, one limited to one branch, one deactivated, one whose password changes.

**Acceptance (contract level, extends the 24 tests in the Final Package section 17):**

| # | Test | Pass condition |
|---|---|---|
| 1 | Every posting path writes an outbox event | Automated test passes, nightly totals match |
| 2 | Kill the connector mid-batch 100 times | No half-synced document |
| 3 | Duplicate and out-of-order events | Same final state |
| 4 | Report parity on the 3 reports | 100 percent match |
| 5 | Password change at desktop | All cloud sessions end within 2 minutes |
| 6 | Deactivated user | All sessions end within 2 minutes |
| 7 | Branch removed from a user | Report data for that branch cleared within 60 seconds |
| 8 | Duplicate command id | Original result returned, no second execution |
| 9 | Stale `expected_version` | `E_STALE_VERSION`, no change |
| 10 | Source restored from backup | New epoch detected, atomic swap |
| 11 | Desktop write regression | At most 10 percent at p95 |
| 12 | Hash leakage check | No password material found in any replicated table or log |

---

## 17. Open questions for the desktop developer (owner and deadline)

| ID | Question | Owner | By |
|---|---|---|---|
| D-ID-01 | Are IDs GUIDs or integers, and can integers ever be reused or renumbered? | Desktop developer | M0 |
| D-13 | SQL Server versions and editions at the first clients | Mama | M0 |
| D-07 | Do any approved reports need unposted drafts? | Desktop developer, Mama | M0 |
| D-12 | INI structure and 3 sample reports with `.sql` files | Desktop developer | M3 |
| D-24 | Rounding and tax rules in writing, reviewed by the accountant | Desktop developer, CA | M0 |
| D-05 | Agree the ownership split: outbox, Command Host, verifier, composite keys, `credential_version` | Desktop developer, Sathwik | M0 |
| D-21 | Existing password check: where it lives, how to call it, how lockout works | Desktop developer | M3 |
| D-14 | Existing triggers, Change Tracking or truncate use in the schema | Desktop developer | M3 |

**Signature block (design approval only, not production readiness):** Desktop developer, Sathwik, Mama. Date.
