# Mobile Sync Readiness + Cross-Platform Synchronization Requirements

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. Labels: see [README](README.md).

## 1. Shape of synchronization in this ecosystem (Selected design, DECISIONS #01, #04, #63, #66)

```
Desktop ERP (WPF) ── SQL Server (authoritative for ERP business records)
        │  .NET connector next to SQL Server: transactional outbox (documents) + Change Tracking (masters)
        ▼  HTTPS, typed changes (never SQL)
Cloud ingestion (FastAPI ai-sync) → PostgreSQL 17, one database per tenant (read model + app-owned data)
        ▲  authorized REST (/api/v1)                      │ control/read commands polled by the connector (durable inbox)
Android · iOS · Web ERP · Web Reporting  ◄────────────────┘
```

Mobile does **not** sync directly with SQL Server and holds no database credentials. Mobile "sync" means: (a) reading the cloud read model; (b) syncing **cloud-owned** data (favourites, recents, preferences, Smart Entry staging, AI credits) across the user's devices; (c) receiving permission and revocation changes.

## 2. Readiness audit

| Element | Mobile today | Backend today | Readiness |
|---|---|---|---|
| OrganizationId / TenantId | Server-derived; mock org resolver on the client | Tenant registry + database per tenant (#61, #73) | Ready (backend); client resolver mock |
| UserId | From token | IdentityUser in the control plane | Ready |
| DeviceId | **None** (label optional and unused) | `device_session.sid` per login | Partial (finding MF-07) |
| Globally unique RecordId | n.a. on mobile | Canonical DTO identities pending the Desktop ERP facts (are ids GUID or integer, reusable?) | **Blocked on ERP facts** (ERP-INTEGRATION-KIT E1) |
| PageId | Not used | Not used | See §3 |
| Record version / concurrency token | n.a. | Planned: versioned events, source watermark | Design only |
| CreatedAt / UpdatedAt | n.a. | UTC persistence rule (DOMAIN-REPORTING) | Design only |
| Sync cursor / change tracking | n.a. | Connector checkpoints (T13a/T13c; scheduled sync T13d in open PR) | In progress (not on main) |
| Idempotency keys | Not sent | Ingestion idempotency module exists (`aisync/idempotency.py`) | Backend partial; client missing |
| Outbox / Inbox | None on the client | ERP outbox → cloud; cloud → connector inbox (design) | Design + partial backend |
| Conflict detection and resolution | n.a. | "Bidirectional by ownership": each record type has one owner, so true conflicts are limited to cloud-owned data | Design locked (#04) |
| Server acknowledgement | n.a. | Connector acknowledgements designed | Design |
| Incremental sync | n.a. | Designed | In progress |
| Retry and recovery | Auth only | Exponential backoff with jitter, 5 attempts, dead letters (T13) | Backend in progress |
| Device session management | Logout / logout-all | device_session with revoke | Partial |
| Sync audit history | None | Connector heartbeat, lag and error telemetry planned (DESKTOP-SYNC:15) | Design |

## 3. PageId vs record identity

| Identity | What it identifies | Owner | Used for sync? |
|---|---|---|---|
| TenantId | The client business (organization) | Cloud control plane | Routing only |
| UserId | A person inside a tenant (usernames unique per tenant only, D12) | Cloud identity directory | Authorization |
| DeviceId / session id | One installation or login | Auth service | Revocation, push, audit |
| Company / Branch / Outlet / FY ids | Business context scope | ERP master → cloud | Filtering and permissions |
| **RecordId** (canonical business id) | One business record (invoice, challan, party, item, piece) | ERP (SQL Server); mapped to a canonical id | **Yes: this is the sync identity** |
| Record version / watermark | A version of that record | ERP outbox / Change Tracking | Ordering, staleness, conflict checks |
| **PageId** | A UI/configuration screen or form in the Desktop ERP (assumption) | Desktop ERP configuration | **No.** At most it keys UI configuration, report definitions or permissions per page. It must never identify a business record or a sync stream |

**The meaning of PageId is not verified.** The Desktop ERP source is not available. Question for the Desktop ERP developer: MD-20.

## 4. Cross-platform synchronization requirements

| ID | Requirement | Status |
|---|---|---|
| SYNC-01 | SQL Server authoritative for ERP business records; cloud PostgreSQL is a read model plus app-owned data | **Selected** (#01, #38) |
| SYNC-02 | Connector sends typed, versioned events; never SQL; never direct DB access from cloud or mobile | **Selected** |
| SYNC-03 | Canonical RecordId per business record, mapped from the ERP id; never reuse PageId or row numbers | **Selected** principle; id format waits for ERP facts |
| SYNC-04 | Every event carries tenant, source site, record id, version or watermark, event id (idempotency), occurred-at UTC | **Selected** (DESKTOP-SYNC:4) |
| SYNC-05 | No silent overwrite of financial or inventory transactions; any cloud → ERP operation is a command the ERP accepts or rejects | **Selected** (#04) |
| SYNC-06 | Mobile shows data freshness per company (last successful sync, lag, connector offline) | **Captured** (ADR-40, T16); endpoint stub today |
| SYNC-07 | Cloud-owned user data (favourites, recents, grid prefs) syncs across devices; last-write-wins per user per item with server timestamps | **Captured** (F07); conflict rule Proposed |
| SYNC-08 | Smart Entry drafts sync to cloud staging; approval and Excel export only; **no ERP posting** in V1 | **Selected** (#04) |
| SYNC-09 | Permission or epoch change reaches the device within the agreed time (push/WebSocket + check on the next request) | **Selected** (F04, #25) |
| SYNC-10 | Device sync history: last pull time, failed uploads, per-device queue visible in More → Sync status | Proposed |
| SYNC-11 | Formal schema and business-rule reconciliation before real ERP integration | **Selected** (DESKTOP-SYNC:18) |
| SYNC-12 | Desktop offline operation stays fully local (SQL Server); the connector catches up from the outbox checkpoint after reconnect | **Selected** design |

**Must be designed before cross-platform sync can be claimed:** the canonical id format, posted/revised/cancelled/draft semantics, rounding and tax rules, and the meaning of PageId. All come from the Desktop ERP developer (ERP-INTEGRATION-KIT E1–E4).
