# ADR-0020: WhatsApp media and communication extension

- Date: 2026-12-17
- Status: **Proposed** (not approved, not implemented)
- Deciders: Mama (business), Sathvik (technical)
- Related: F09, F10, T16 (M5); NFR N08, N11, N16, N17; open decision O08 (communication budget)

## Context
Clients want to send product demonstration videos, feature tutorials/onboarding videos and other authorized business media over WhatsApp, alongside the existing PDF/Excel/report sharing in F09.

## Proposed scope
- Media types: product demo videos, tutorial/onboarding videos, authorized business media, existing PDF/Excel/report outputs.
- Sender: client-specific WhatsApp Business accounts or other explicitly authorized sender configuration per tenant, via the **official WhatsApp Business Platform (Cloud API)** only.
- Controls: recipient opt-in/consent records; approved message templates where the platform requires them; tenant-scoped encrypted credentials; role permissions for upload, approve and send; media validation (type, size, duration, malware scan); background delivery through Celery with bounded retries and backoff; delivery-status webhooks with signature verification and idempotency; permanent audit history (no secrets); per-tenant cost limits and alerts.
- Development/testing: sandbox/test numbers only. **Never message real customers** in development or testing.

## Open questions (must be answered before approval)
1. Who pays for WhatsApp conversation charges — tenant or platform? Budget cap?
2. Media hosting: private Blob with short-lived links vs upload to the WhatsApp media endpoint.
3. Retention period for sent media and delivery logs (privacy, O14).
4. Which roles may send to which recipient groups?

## Decision
Deferred to M5 planning. Record approval here before T16 starts.
