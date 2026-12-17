# Privacy, security and compliance release plan
Status: requirements and proposed policy, not legal certification. India DPDP Act/Rules 2025 commencement is phased; obtain qualified legal review of applicable dates, obligations, contracts and data residency before release (official Gazette in SOURCES). Client/ERP organization vs provider fiduciary/processor roles, subprocessor terms and breach notification responsibility must be documented. No claim of GDPR/ISO/SOC2 compliance without applicable evidence.
## Data inventory and proposed handling
| Data | Purpose | Location/access | Proposed retention/action |
|---|---|---|---|
| ERP user ID/grants | Auth/access | Site verifier/cloud scoped identity; no password hash copy | active contract/account policy |
| Business transactions | Reporting | SQL Server authority, cloud projection, tenant scoped | agreed business retention and ERP legal requirements |
| Device tokens/caches | Secure session/permitted drafts | OS secure store, encrypted bounded cache | expire session; revoke and clear |
| Voice/photo/transcripts | Smart Entry/voice | encrypted transient upload, authorized processor and selected AI providers only | delete raw after approved processing or <=24h proposed unless explicit need; draft retention approved |
| Approved staging/export | Spreadsheet workflow | cloud PG/private Blob | retention per client/contract; temporary export TTL candidate 24h |
| AI usage/credit ledger | Billing/reconciliation | PG, access restricted, minimal content | statutory/contract retention reviewed |
| Audit/security logs | Investigation/accountability | redacted, restricted | 30-day operational proposed; permanent business audit per approved requirements with lawful retention |
| Crash/trace telemetry | Quality | redacted Sentry/Azure/Langfuse | short retention configured; no PII/raw prompt default |
Confirm retention with Mama/legal; retention jobs, deletion exceptions/legal holds and backups tested; do not erase required financial records silently. Keep data inventory and data flow current incl SDKs.
## Consent, rights and data minimization
Privacy policy in app and on canonical domain; English and understandable local language, data categories/purposes, contact, rights/withdrawal, retention, subprocessors, transfer/residency, complaints. Just-in-time camera/mic/gallery permission, no unnecessary contacts/location. Explicit disclosure and permission before sharing personal data with third-party AI; opt-out/manual pathway; never upload full database or other tenant data. Document vendor API terms, training/retention settings, regional processing, DPA and deletion controls; paid business endpoints only when approved, no consumer chat for client information. Review Sarvam/Gemini/fallback/observability vendor terms at procurement and each change.
ERP-only account creation and password resets through ERP; offer in-app account/data deletion request and public web request route where required; correct identity verification, tenant authorization, retained lawful records with explanation, user response/record. Never delete ERP financial records via mobile. Store disclosures reflect actual SDK behavior. Request access/correction/delete/withdrawal flow and role assignment, test against backups and downstream vendors.
## Release evidence
Legal/contract review, data inventory, privacy notice and consent screens, threat model, security assessment, provider terms/DPA, retention/deletion and breach response drill, app store privacy/data safety forms and permission rationale, payment/billing review. No compliance stamp solely from checklist. Owners: Sathvik, legal/contract reviewer, Mama, ERP developer.
