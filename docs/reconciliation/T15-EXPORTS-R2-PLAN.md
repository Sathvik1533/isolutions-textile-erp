# T15 plan: Excel/PDF exports, private R2 storage, in-app notification

- **Status:** NOT STARTED.
  - **Approved design points (21 Dec 2026):** private bucket; 5-minute signed links; deletion after **7 days**; independent cleanup verification and alerts; formula-injection protection; in-app Exports list; no push.
  - **Not yet authorized:** building it; creating the bucket, token or R2 subscription; installing the dependencies (§8).
- **Owner decisions used:** OD-06, OD-07, OD-08 ([OWNER-DECISIONS-AND-CONFLICT-MATRIX.md](OWNER-DECISIONS-AND-CONFLICT-MATRIX.md)) and DECISIONS #48.
- **TASKS.md row:** T15, M5, "Excel/PDF and print jobs", with acceptance "Snapshot parity, permissions, real supported printers".

## 1. What the user gets (Mama's rules)

1. **Export rights:** anyone who can open a report can export it to Excel or PDF. No separate export permission.
   - The server still checks report access at **both** creation and download.
   - If access is removed in between, the download is refused. This closes the "export permission TOCTOU" case already in `docs/TEST-STRATEGY.md:11`.
2. **Visible columns only.** The file contains exactly the columns visible on the user's screen, in the same order.
   - The client sends the column ids.
   - The server checks each id against the report manifest and the user's permissions, and drops nothing silently: an unknown or forbidden id → 400.
3. **Same numbers as the screen.** The export reads the same stable snapshot the user searched (#06, T09). Totals in the file equal the on-screen totals (parity test).
4. **Small exports download directly; large ones are queued.** A queued export runs in the background, is stored in the private R2 bucket, and shows up as **"Ready"** in the app (in-app notification only; push stays pending).
   - The small/large threshold is a constant to tune, for example about 5,000 rows.
5. **Printing:** the PDF is A4. "Print" opens the phone's own print screen, where the user chooses the printer.

## 2. Account verification (authorized: account-level check only)

**What Cloudflare's public documentation says (read 21 Dec 2026):**
- **R2 needs an R2 subscription, added through a checkout, even for free-tier use.** The get-started page: "You need a Cloudflare account with an R2 subscription… Complete the checkout flow to add an R2 subscription to your account."
- The billing policy says Cloudflare may pre-authorize the card on file, and that if payment fails, "you will not be able to access your R2 buckets".
- **Activating R2 is therefore a pay-as-you-go commitment**, even though usage inside the free tier costs nothing. This step needs your explicit approval; it is **not** part of the authorized check.
- **New buckets are private by default:** "buckets are never publicly accessible and will always require explicit user permission to enable" (public-buckets page).
- **Budget alerts exist** (email when account-wide usage-based spend crosses a dollar threshold) at **Manage Account → Billing → Billable Usage → Create budget alert**, for pay-as-you-go accounts only. They are informational and do not stop usage.
- **There is no hard spending cap for R2.** The spending-limits feature covers only Workers and Durable Objects and explicitly excludes R2.
- **Current charges:** Manage Account → Billing → Billable Usage (filter by product "R2"). **Per-bucket usage:** R2 object storage → Overview → bucket → Metrics.

**Please check these in the dashboard (look only; change nothing) and report back:**
1. **R2 object storage → Overview.** Does it show buckets and usage (R2 already active), or a "Purchase R2" / checkout prompt (not active)? Do **not** complete any checkout.
2. **Manage Account → Billing → Subscriptions.** List any active subscriptions or plans (names only).
3. **Manage Account → Billing → Billable Usage.** Is the page available (it is only for pay-as-you-go accounts)? Is there any R2 or other usage cost this month?
4. **Manage Account → Billing → Payment info / Billing history.** Is a payment method on file? Any unpaid or upcoming invoice? (Report yes or no only; never share card details.)
5. **Billing → Billable Usage → budget alerts.** Is "Create budget alert" offered? Do **not** create one yet; it is created in the implementation step, with your approval.

Do **not** create a bucket, an API token, an access key or a subscription, and change no billing setting.

The API token is created only in an authorized implementation step, scoped to that one bucket, and goes only into the server's secret store.

## 3. Cost (public pricing, read 21 Dec 2026 from developers.cloudflare.com/r2/pricing)

| Item | Price | Free each month |
|---|---|---|
| Standard storage | $0.015 per GB-month today; **$0.0185 for new pay-as-you-go subscriptions from 1 Jan 2027** (subscriptions started before then keep $0.015 until 15 Mar 2027) | 10 GB-month |
| Class A (writes, lists) | $4.50 per million | 1 million |
| Class B (reads) | $0.36 per million | 10 million |
| Egress (downloads) | Free | — |
| Deletes | Free | — |

**Pilot estimate (assumptions, not measurements):**
- 20 tenants × 50 exports a day × about 1 MB each.
- Each file is kept 7 days, so at most about 7 GB is stored at once.
- About 30,000 writes and 30,000 reads a month.

**Expected cost: ₹0 a month, but only if** the account's real usage and the free allowance (which applies only after an R2 subscription is active) support it. This is **not guaranteed** until the account check (§2) and the first week of measured usage confirm it.

If storage ever doubled to 20 GB, the extra 10 GB would cost about $0.19 a month. That is roughly ₹16, using an assumed rate of about ₹85 to the dollar. Measure real file sizes in the first week; the T15 report will include the measurement.

The free tier applies only to Standard storage, so do not use Infrequent Access (its 30-day minimum and retrieval fees make no sense for 7-day files).

## 4. Storage security

| Control | Design |
|---|---|
| Private bucket | No public `r2.dev` URL and no custom domain. Verify the public-access setting in the dashboard; the pages read did not state the default. |
| Credentials | One API token with Object Read and Write on **this bucket only**. It lives only in the Core server's secret environment, never in the app, the repository, logs or CI output. |
| Download | A presigned GET URL valid for **5 minutes**, created only when an authorized user taps "Download" (R2 allows from 1 second up to 7 days). It is not stored and not reused. |
| Object key | `t/<tenant_uuid>/exports/<job_uuid>.<xlsx\|pdf>`: random ids only; no company, report or person name in the key. A readable file name is sent only in `Content-Disposition`. |
| Tenant isolation | The export-job row lives in the **tenant database** under forced RLS. Download looks the job up through the tenant connection, so another tenant's job id simply does not exist. The key prefix is also re-checked. |
| Excel formula injection | Any cell text starting with `=`, `+`, `-`, `@`, tab or carriage return is written as text with a leading apostrophe. This blocks the well-known "CSV/Excel injection" attack, where a customer name like `=HYPERLINK(…)` runs when opened. |
| Data location | No India location exists in R2. The closest hint is `apac`. Exports contain client financial data, so the privacy and vendor review in #48 (cross-border transfer, retention) is required before the first real-data export. Synthetic data is fine before then. |
| Logs | Job id, tenant id, row count, byte size and duration. **Never** file contents, column values or the presigned URL. |

## 5. Export lifecycle

`QUEUED → RUNNING → READY → EXPIRED`, or `→ FAILED`.

1. **Create:** `POST /api/v1/snapshots/{id}/exports {format, columns[]}`. This endpoint already exists in the contract (`packages/contracts/openapi/v1.json`, marked TEMP: "Queue Excel, PDF, or Print export job for an authorized snapshot"); T15 fills it in rather than adding a new path.
   - Check report access, then validate the columns.
   - Then create the job (idempotent per `Idempotency-Key`) and return `202 {job_id}`.
   - Cap: at most 3 running jobs per user and 10 per tenant, otherwise `429`. This is backpressure: no unbounded queue.
2. **Run** in a background worker, with no new queue technology. Core has **no** worker today: Celery and its Valkey broker exist only in `services/ai-sync`.
   - **Recommendation (Q-T1):** add a Celery worker process to Core on the same Valkey broker, because the export must read tenant snapshots through Core's tenant routing and RLS.
   - The alternative, an ai-sync worker calling a Core internal API, adds a network hop for every page of rows.
   - Steps:
   - Read the snapshot, write the file to a temporary file, upload with one PutObject, then mark `READY` with `expires_at = now + 7 days`.
   - Retry upload errors 3 times with backoff, then mark `FAILED`. Retries are idempotent because the key is the job id.
3. **List and download** (new contract paths, added with a contract-version bump):
   - `GET /api/v1/exports` lists the user's jobs;
   - `GET /api/v1/exports/{job_id}/download` checks report access again and returns `{url, expires_in: 300}`.
4. **Expire and clean up, two independent layers:**
   - an R2 lifecycle rule deletes objects under `t/` after 7 days (Cloudflare removes them within about 24 hours of expiry);
   - a daily Celery task marks expired jobs `EXPIRED` and deletes any object still present.
   - **Verified cleanup:** the daily task counts objects older than 8 days and alerts if any exist.
   - Change "7 days" if Mama prefers 1 or 3.
5. **Size limits:** a maximum row count and byte size per export (constants, tuned after measurement). Over the limit → `FAILED` with a clear "narrow your filters" message, never a partial file.

## 6. In-app notification (no push)

- **An "Exports" list** (from the report screen and the profile menu) shows each job: report name, format, time, status and a Download button. A badge appears when a job turns `READY`.
- **Polling:** the app checks job status every 5 seconds while that screen is open and a job is `QUEUED` or `RUNNING`, backing off to 30 seconds. It stops when no job is active or the app is in the background. There is no background polling and no timers left running.
- **Push notifications** are a separate scope (PC-01).

## 7. Monitoring

- Job counts by status.
- Duration p95.
- Failure rate.
- Bytes stored (sum of `READY` jobs), compared monthly with the R2 dashboard.
- Class A and Class B operation counts.
- Alert at 70% of any free allowance, so there is time to decide before any charge.

## 8. Dependencies needing approval (none installed today)

| Package | Where | Why |
|---|---|---|
| `openpyxl` | core | Write .xlsx (pure Python, widely used) |
| A PDF library: `reportlab`, or `weasyprint` (needs system libraries) | core | A4 PDF with repeated headers and page numbers. Recommend `reportlab`: no system packages in the Docker image |
| `boto3` (S3 API) | core | Upload and presign against R2's S3-compatible endpoint |
| `celery` (already used by ai-sync, same pinned version) | core | Background export worker (Q-T1) |
| `expo-print`, `expo-sharing` | mobile | System print screen (user picks the printer) and share sheet |

## 9. Tests (must fail before the code exists)

- **Permission:** a user without report access cannot create or download (403). Access removed after creation means the download is refused.
- **Columns:** forbidden or unknown column → 400. File columns equal visible columns, in order.
- **Parity:** file totals equal snapshot totals, on synthetic fixtures with rounding cases.
- **Tenant isolation:** another tenant's job id → 404.
- **Formula injection:** cells starting with `=`, `+`, `-` or `@` are escaped.
- **Lifecycle:** an expired job cannot be downloaded. Cleanup deletes the object (using a local S3-compatible stub; no real R2 in CI).
- **Concurrency caps:** the 4th running job for one user → 429.
- **Retry:** an upload failure is retried, then the job is `FAILED`, with no orphan `READY` row.
- **Presigned URL:** expires in 300 seconds, and is never logged (log-capture test).
- **Mobile:** the Exports list shows its states. Polling stops when the app is backgrounded. Device gate (#69) on a release build.

## 10. Acceptance (T15 is ACCEPTED only when all are true)

1. Every test in §9 passes in CI, and a mutation run shows the security tests can fail.
2. One real end-to-end run against the real private bucket, with **synthetic** data: create, download, wait for expiry, object gone.
3. The R2 dashboard shows usage inside the free allowance, and Sathvik has confirmed the account state from §2.
4. Phone print test on A4 with a printer Sathvik chooses.
5. Independent review of the auth, tenant-isolation and storage code (critical area).
