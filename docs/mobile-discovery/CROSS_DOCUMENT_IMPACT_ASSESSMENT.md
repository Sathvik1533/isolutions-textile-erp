# Cross-Document Impact Assessment

> Discovery pack file (prompt 1 §14). **No core document was changed.** These are proposed changes for the six core documents (PRD, TRD, App Flow, Design Brief, Backend Schema/ERD, Implementation Plan) and supporting documents, to be applied only after owner approval.
> Change tags: **EXIST** existing approved requirement · **NEW** new recommendation · **DEP** required technical dependency · **OWNER** owner decision required · **NOT-REC** not recommended.

## 1. Impact matrix

| Mobile finding / topic | PRD | TRD | App Flow | Design Brief | Schema/ERD | Impl. Plan | AI instr. | Cloud | Sync | Billing | Reporting | Security | Testing | Tag |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Dynamic report engine on mobile (manifest-driven) | ● | ● | ● | ● | ● | ● | | | | | ● | ● | ● | EXIST (#63) |
| Printable PDFs on all platforms | ● | ● | ● | ● | ● (output jobs, audit) | ● | | ● (storage) | | | ● | ● | ● | EXIST (§23) |
| Reporting technology selection + POC | | ● | | | | ● | | ● | | ● (licence) | ● | | ● | OWNER (MD-04) |
| Desktop-rendered PDF sync (R3) | ● | ● | | | ● (document file ref) | ● | | ● (R2) | ● | | ● | ● | ● | NEW / OWNER |
| Barcode scanning | ● | ● | ● | ● | ● (label id ↔ record id) | ● | | | ● | | ● (labels) | | ● | OWNER (MD-06) |
| Mobile approvals | ● | ● | ● | ● | ● (approval command, state) | ● | | | ● | | | ● | ● | OWNER (MD-02) |
| Offline read cache | ● | ● | ● (offline states) | ● (offline UI) | ● (local schema) | ● | | | ● | | | ● | ● | NEW / OWNER (MD-03) |
| Offline ERP transactions | | | | | | | | | | | | | | NOT-REC (V1) |
| Push notifications | ● | ● | ● | ● | ● (device token, prefs) | ● | | ● (provider) | | ● (cost) | | ● | ● | OWNER (MD-07) |
| Device registration and revoke | ● | ● | ● | ● (devices screen) | ● (device fields) | ● | | | ● | | | ● | ● | NEW (MD-12) |
| Mobile dashboards / freshness | ● | ● | ● | ● | ● (sync status) | ● | | | ● | | ● | | ● | EXIST (F11, ADR-40) |
| Canonical RecordId; PageId as UI key only | | ● | | | ● | ● | ● | | ● | | ● | | ● | DEP (MD-20) |
| Organization resolver (replace mock) | | ● | ● | | ● | ● | | | | | | ● | ● | EXIST (#65) / DEP |
| Client version gate (426) | | ● | ● | ● | | ● | | | | | | | ● | NEW |
| Idempotency keys on mobile writes | | ● | | | ● | ● | ● | | ● | ● | | ● | ● | EXIST (principle) |
| Biometric app lock | ● | ● | ● | ● | | ● | | | | | | ● | ● | OWNER (MD-08) |
| Root/jailbreak + screen-capture protection | | ● | | ● | | ● | | | | | | ● | ● | OWNER (MD-18) |
| Tablet / landscape layout | ● | | ● | ● | | ● | | | | | | | ● | OWNER (MD-09) |
| Attachments / photos | ● | ● | ● | ● | ● | ● | ● | ● (R2) | ● | ● | | ● | ● | OWNER (MD-14; **R2 purchase**) |
| AI-01/02/03 scope | ● | ● | ● | ● | ● (credits, staging) | ● | ● | ● | ● | ● | ● | ● | ● | OWNER (MD-01) |
| Backend technology statement (.NET vs Django/FastAPI) | ● | ● | | | | ● | ● | ● | | | | | | OWNER (MD-10) |
| Crash reporting and diagnostics | | ● | | | | ● | | ● | | | | ● (PII) | ● | NEW |
| E2E (Maestro) + device matrix | | ● | | | | ● | | | | | | | ● | EXIST (#14) |

## 2. Proposed changes per core document (draft text, not applied)

### PRD
- Add a **Mobile scope by module** table (from DESKTOP_TO_MOBILE_FEATURE_MAPPING) with the V1 / post-V1 split. *(NEW)*
- Restate the owner-approved reporting requirements (§23) verbatim under F06/F11. *(EXIST)*
- Record the AI scope decision once MD-01 is answered. *(OWNER)*
- Add "Not on mobile" as an explicit list (entries, masters, admin, report design, GST filing). *(NEW)*

### TRD
- Ecosystem diagram with the correct backend (Django + FastAPI auth + FastAPI ai-sync) and the .NET connector next to SQL Server. *(EXIST, MD-10)*
- Output service (PDF/Excel jobs, signed URLs, retention). *(NEW, after MD-04/05)*
- Device registry, push, client version gate, offline cache, encryption POC. *(NEW / OWNER)*

### App Flow
- Flows: first run (org setup → login → context), report run, document view/share/print, offline banner, revoke mid-session, idle logout, sign out all. *(EXIST + NEW)*
- Later: approval, scan lookup, notification deep link. *(OWNER)*

### Design Brief
- Mobile report patterns (cards, column chooser, drill sheet), offline/freshness indicators, tablet two-pane. *(NEW; input to the #72 UI workstream)*
- Shared vs platform-specific element list. *(NEW)*

### Backend Schema / ERD
- Output job, output audit, document file reference (R3), device fields, push tokens, notification preferences, approval command (later), local mobile cache schema. *(NEW / OWNER)*
- Canonical record id and label id mapping. *(DEP)*

### Implementation Plan
- Order: report APIs merged → manifest-driven report client → reporting POC → outputs → freshness → device registry → offline read → push → scanning → approvals → AI (per MD-01). *(Proposed)*

## 3. Supporting documents affected
MOBILE-ENGINEERING (token storage drift MF-22; offline policy), DESKTOP-SYNC (PageId, R3), DOMAIN-REPORTING (mobile column subset `mobilePrimaryColumns`), NFR-SLO (PDF and scanning targets), TEST-STRATEGY (PDF, printing, scanning cases), PRIVACY-COMPLIANCE (photos, device names, crash data), APP-STORE-RELEASE (camera/notification permission strings), ERP-INTEGRATION-KIT (new questions: approval states, label format, PageId, PDF export at posting), BILLING (licence costs if a commercial reporting tool is chosen), AI-HARNESS (scope per MD-01).
