# Mobile Backend Contract Proposals and PR Dependency Review

- **Date:** 22 Dec 2026. **Status:** every contract change below is **PROPOSED**. Nothing here is implemented in a backend, and Mobile must not behave as if it were. Mobile prepares typed interfaces, pure logic and UI against these shapes only behind "contract not available" states; it never simulates success.
- **Reviewer:** Claude. These are recommendations for the owner and the backend owner, not decisions. Decision IDs refer to [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md) §0.
- **Sources read:** `packages/contracts/openapi/v1.json` (this branch, marked TEMP), PR #77's contract (credits), PR #76's contract (reports), `docs/reconciliation/T15-EXPORTS-R2-PLAN.md`, `docs/reconciliation/T18-CHART-PROPOSAL.md`, `docs/TASKS.md`, the auth service routes in `services/auth/authsvc/app.py`.

## 1. AI task mapping (owner decision D1; replaces "decision 8")

What exists in the contract (PR #77): `POST /api/v1/ai/tasks` takes `{task_kind, prompt_text}` where `task_kind` is `speak_to_erp`, `bi_assistant` or `export`; `GET /api/v1/ai/tasks/{id}` returns only `{task_id, tenant_id, status, created_at, updated_at}` with status `queued | running | succeeded | failed`. `Idempotency-Key` is required on submit.

| Option | Mapping | For | Against |
|---|---|---|---|
| **1 (recommended)** | ASK → `speak_to_erp`; EXPLAIN → `bi_assistant`; CAPTURE → **new** kind `smart_entry`; `export` stays for exports | The kind names already match the approved backlog: T21 "Speak to ERP", T22 "AI BI assistant", T23 "Smart Entry". One new enum value only. | Needs one contract addition (`smart_entry`). |
| 2 | Three new kinds `ask`, `explain`, `capture`; keep the old two | Product names equal contract names | Three additions plus two now-dead values; duplicates T21/T22 meaning |
| 3 | Keep kinds; add a `mode` field | No enum change | Two fields now decide behaviour; harder to meter, cap and audit per kind |

**Recommendation: Option 1.** Per-kind metering, cost caps and tests stay simple (one task kind = one behaviour = one credit decision, matching OD-12 and OD-15).

## 2. Missing fields to add (proposed, all PROPOSED)

| Gap | Proposal | Why Mobile needs it |
|---|---|---|
| **Result of a task** | Add `result` to the status payload, typed by kind. `speak_to_erp`: `{report_id, filters{}}` (proposed filters only; the user still taps Search, nothing runs automatically). `bi_assistant`: `{answer_text, citations[{report_id, snapshot_id, as_of_utc}], abstained}`; `abstained` true means "not enough verified data". `smart_entry`: `{draft_id, fields[{name, value, confidence}], needs_review: true}`. Add `error_code` when `failed`. | Today a finished task has no answer to show. |
| **Not enough credits** | Submit answers `402` with problem code `AI_CREDITS_INSUFFICIENT` (does not reserve anything). `403` stays for entitlement or permission. | Mobile must show "no credits" and keep deterministic features available; it must never guess from a cached balance. |
| **CAPTURE input** | Two steps: `POST /api/v1/ai/uploads` (type, size cap and malware scan decided by the backend) returns `upload_id`; task submit then carries `input_upload_id` instead of `prompt_text`. Needs private file storage (same R2 bucket decision as T15). | The current submit accepts text only. |
| **Idempotency on retry** | Same `Idempotency-Key` returns the original task, never a second reservation (already implied by the required header; make it a stated, tested rule). | No duplicate charging on a flaky network. |
| **Posting** | No endpoint posts a draft. A separate, human-approved "approve draft" call, outside AI credits, is required before any ERP write (OD-20: no silent posting). | Keeps posting, generating and sending separate. |

## 3. Exports (T15)

The create call already exists: `POST /api/v1/snapshots/{id}/exports` with `{format, visible_columns_only}` returns `202` with a task status. Missing, and already proposed in the T15 plan §5:

- `GET /api/v1/exports`: the user's export jobs. Proposed item `{job_id, snapshot_id, format, status: queued|running|succeeded|failed|expired, created_at, updated_at, error_code?}`.
- `GET /api/v1/exports/{job_id}/download`: server re-checks report access, returns `{url, expires_in: 300}` (a 5-minute presigned link, never stored by the app).
- Mobile polling: 5 seconds while a job is queued or running, backing off to 30 seconds, paused when the app is in the background (T15 plan §6).

Dependencies still needing approval before Mobile can print or share a file: `expo-print` and `expo-sharing` (pins), and the private R2 bucket (owner purchase). **Exact approval request:** "Approve `expo-print` and `expo-sharing` at the Expo SDK 58 versions recorded in `docs/VERSION-PINS.md` (to be added), and approve creating one private Cloudflare R2 bucket in the owner's account for export files."

## 4. Five charts (T18)

The five charts are approved; their definitions are not. **No new chart endpoint is proposed.** A chart is "a report, a grouping dimension and a measure", and the report APIs already return exact group totals from a stable snapshot (`SnapshotGroupRequest` and `SnapshotGroupResponse`, PR #69 / T10). That keeps chart numbers equal to the report's numbers by construction.

| # | Chart | Source report (named by the ERP manifest, T12) | Group by (proposed) | Measure (proposed) | Needs business confirmation |
|---|---|---|---|---|---|
| 1 | Sales trend | Sales bills | Month | Metres and value | Value before or after GST; returns netted; calendar vs financial month |
| 2 | Receivables ageing | ERP outstanding report | Ageing bucket | Outstanding amount | Bucket edges; age from bill or due date; advances and on-account receipts |
| 3 | Stock by quality | ERP stock report | Quality | Metres or pieces | Unit; whether value is shown and the valuation method |
| 4 | Fabric pending at dyeing and job houses | Issue and receive documents for dyeing and job | Processor | Metres pending | Shrinkage handling; matching rule (lot, piece or total) |
| 5 | Agent-wise sales | Sales bills | Agent | Value and bill count | Value basis; commission is excluded (no approved formula) |

Mobile builds the chart framework (loading, empty, error, offline and stale states, 320 dp layout, text alternatives) against synthetic group totals. It must not label any number "approved" until the definitions above are confirmed.

## 5. Device sessions (M5)

Today the auth service exposes only `logout` and `logout-all` (plus internal introspect and revoke-all). Proposed additions, owned by the **auth service** (it is the sole session owner, ADR-37):

- `GET /api/v1/auth/sessions` returns the caller's own sessions: `{session_id (opaque), device_label, platform, created_at, last_seen_at, is_current}`. No IP addresses or other users' sessions.
- `DELETE /api/v1/auth/sessions/{session_id}` returns `204`. Only the caller's own session. Revoking the current one equals logout. The server ends the refresh family and bumps the session epoch; Django rejects the revoked session on its next check.
- Rate-limited; problem+json errors; `404` for an id that is not the caller's (no existence leak).

Mobile prepares typed interfaces and a presentational list. It shows a "not available yet" state until the endpoint exists. It must never display a successful revoke that the server did not confirm.

## 6. Privacy screen (CR-04) and sharing (F09)

- **Privacy screen:** use `expo-screen-capture` (Expo SDK 58 version to be recorded in `docs/VERSION-PINS.md`). **Exact approval request:** "Approve `expo-screen-capture` for the native privacy screen on Android Recents and the iOS app switcher." Mobile code stays unwired until approved. A device screenshot of Recents is the only valid proof.
- **F09 sharing:** the contract has `CommunicationSettings` (WhatsApp and email toggles) and an audit record only. Proposed addition on the central communication platform (OD-19): `POST /api/v1/communication/messages` taking `{channel, document_ref, recipient_id}`, which creates a **pending approval** (approval before send, as already approved), returns `202`, and writes the audit entry. Generating the document and sending it stay two separate calls. Mobile builds the option logic (`MOB-A3`) and a presentational panel; nothing is sent.

## 7. Backend PR dependency and merge-order review

| Stack | PRs in merge order (each is based on the previous) | Notes |
|---|---|---|
| Reports (M3) | #66 → #67 → #68 → #69 → #71 → #76 | #66 targets `main`; each later PR targets its predecessor's branch. #76 fixes the contract to match T07–T11. |
| Mobile reports (MR1) | #70 → #73 | #70 targets `main`; #73 on #70. This branch is cut from #73, so merging them first removes duplicate commits from the draft PR. |
| Credits (M6 slice 1) | #77 (targets `main`) | Independent of the reports stack. |
| Sync and connector | #60 → #61 → #64 → #65 → #72 → #74; #62 separate | Not needed for Mobile M3 to M5. |
| Auth schema | #57 → #58 | Not needed for Mobile M3 to M5. |

- **Compatibility check (corrected 22 Dec):** an earlier version of this file said #76 and #77 merge without conflict. That was **wrong**: the check printed the exit code of the wrong command. Re-run properly, `git merge-tree` exits 1 and a trial merge shows #77 **conflicts with the reports stack** in `services/core/core/settings.py`, `tenancy.py`, `urls.py` and `pyproject.toml`. The conflicts are additive (both PRs add entries to the same lists), so they are mechanical to resolve, but `tenancy.py` holds tenant-isolation settings and must be reviewed. The reports stack (#66 to #71) plus #76 merged cleanly onto the Mobile branch in the same trial. Whoever merges second must rebase; the order is the owner's decision (D4).
- **Risk:** this branch's contract file is the old TEMP version. Mobile tests use their own fixtures, so they will not notice a changed backend. Re-run the Mobile suite against the merged contract after each merge.
- **Not done:** no PR was merged or changed. The merge order and any merge need the owner's approval.

## 8. Contract-change checklist (for the backend owner)

Version bump; update `openapi/v1.json` and `temp_dtos.json`; negative authorization tests (another tenant, another user, expired or revoked); idempotency test for AI submit; problem+json for every error; no secrets in logs; update this file when a proposal becomes an approved contract.
