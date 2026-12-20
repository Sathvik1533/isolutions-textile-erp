# Mobile AI Features — Everything Discussed, as Requirements

> Discovery pack file, added at the owner's request on 20 Dec 2026 ("put all the AI features we discussed in the requirements").
> Sources: [PRD.md](../../PRD.md) (F12, "AI experiences"), [docs/AI-HARNESS.md](../AI-HARNESS.md), [docs/BILLING.md](../BILLING.md), [docs/UX-DESIGN.md](../UX-DESIGN.md) §9, [docs/TASKS.md](../TASKS.md) T19–T23/T30, docs/DECISIONS.md #07, #08, #10. Labels: see [README](README.md).

## 0. Scope status: read this first

| Source | What it says about AI |
|---|---|
| PRD F12 + DECISIONS #07, #08 (approved direction) | AI is a **premium** feature with exactly **three common experiences** (AI-01/02/03), shared across Android, iOS, Web and Desktop; deterministic paths always remain available |
| TASKS.md | AI is built in **milestone M6** (T19 credits, T20 model adapter/tools/evals, T21 Speak to ERP, T22 BI assistant, T23 Smart Entry, T30 privacy/benchmark/cost gate) |
| Code today (Existing) | Mobile AI Studio tab is a **disabled placeholder** (`apps/mobile/app/(tabs)/ai.tsx:113-114`). The backend AI task is **mock only**: no provider, no key, no network ([tasks.py:1,39](../../services/ai-sync/aisync/tasks.py)); live providers are refused by config ([config.py:113](../../services/ai-sync/aisync/config.py)) |
| 20 Dec 2026 discovery prompt (Captured) | "AI integration is NOT approved for current scope… may be evaluated separately after the mobile audit" |

**Unresolved: decision MD-01.** These two positions disagree. Claude's recommendation: keep the AI requirements below **recorded as M6 scope** (as the PRD has them), and keep them **out of the current mobile V1 delivery** until the owner explicitly re-approves them after this audit. Nothing below is being implemented.

## 1. The three common AI experiences (Captured in PRD)

| ID | Name | What the user does | What the system does | Hard limits | Mobile suitability |
|---|---|---|---|---|---|
| **AI-01** | Speak to ERP | Asks by voice or text, e.g. "last month's grey purchase from party X" (Hindi / Telugu / English / code-mix) | Finds the right report, proposes filter presets, runs **read-only** queries through the same typed report tools | The user **confirms the Search parameters** before anything runs; no free SQL | **A: mobile-first.** Voice suits phones |
| **AI-02** | Business Intelligence Assistant | Asks "why is outstanding up?", "compare this month vs last" | Evidence-backed explanation, comparisons, stock and outstanding context, charts, dynamic grouping by quality/design/colour/other configured dimensions | Every number comes from deterministic queries with report/record ids, watermark and scope; abstains when data is missing | **A/B.** Short answers and cards on mobile; long analysis on web |
| **AI-03** | Smart Entry & Work Automation | Captures a supplier slip, notebook page or voice note, or types manually | Extracts an **11-field structured entry** (illustrative: entry date, supplier, challan id, material, lot, rolls, quantity, unit, width, colour, rate; the real 11 fields and template come from Mama); matches verified masters; shows an editable preview with uncertain fields; the user approves; saved to **cloud staging** and a **versioned Excel export**. Also drafts reminders and statements, sent only after an approved action | **No direct ERP posting** (DECISIONS #04); leading zeros, decimals and units preserved; uncertain fields left blank, never guessed | **A: mobile-first** (camera + voice at the point of work) |

## 2. Other AI items discussed (Captured as candidates, not in the common three)

| Item | Status |
|---|---|
| Desktop-only **exception / reconciliation assistant** | Candidate (DECISIONS #07); never autonomous financial correction; desktop scope needs explicit sign-off |
| **Help / training assistant** | Second candidate; does not expand the common three |
| **Contextual AI actions** inside reports and AI Studio (e.g. "explain this total" from a result) | Part of the PRD core journey ("drill-down, export/share or contextual AI"); same endpoints as AI Studio |
| Voice input in Hindi, Telugu, English and code-mix | Requirement for AI-01/AI-03 (AI-HARNESS pipeline; UX-DESIGN design system) |

## 3. AI functional requirements (Captured from AI-HARNESS / PRD)

| ID | Requirement |
|---|---|
| AI-FR-01 | One AI API for all four clients (Android, iOS, Web, Desktop); AI Studio and contextual actions use the same endpoints |
| AI-FR-02 | Pipeline: voice → speech-to-text adapter (Sarvam Saaras V4 candidate; hosted Whisper fallback) → transcript review when needed → intent router → bounded workflow. Photo → blur/crop checks → multimodal extraction or approved OCR fallback. Text → intent router |
| AI-FR-03 | Models through a provider adapter: Gemini 3.5 Flash-Lite primary **candidate**; stronger Gemini Flash or a benchmarked hosted open-weight model as fallback. **No self-hosted GPU** |
| AI-FR-04 | Tool allowlist only: `discover_reports`, `propose_filters`, `query_summary`, `group_snapshot`, `fetch_detail`, `draft_entry`, `draft_export`, `draft_reminder`. Tools call Django authorized APIs. No raw SQL, filesystem or unbounded network (DECISIONS #10) |
| AI-FR-05 | Identity, entitlement and credit reservation before processing; per-call permission scopes; caps on tokens, pages, tools and time; retries and circuit breaker |
| AI-FR-06 | Interrupted tasks and human-in-the-loop steps checkpointed (LangGraph candidate), state stored scoped in PostgreSQL |
| AI-FR-07 | **No hallucinated business data**: numeric cards rendered from tool payloads, not model prose; never infer pieces from totals; never fabricate rows |
| AI-FR-08 | Prompt injection in notebooks, files or report cells treated as untrusted data |
| AI-FR-09 | Approval re-checks permission, payload hash, version, duplicates, freshness and scope; approvals, rejections and corrections audited |
| AI-FR-10 | Manual fallback always available; every deterministic path works without AI or credits |

## 4. AI commercial requirements (Captured from BILLING.md; prices provisional)

| Item | Value |
|---|---|
| Wallet | One shared credit wallet per tenant (business) across all platforms; per-user limits set by the owner |
| Trial | 20 credits, one-time per business (~10–12 mixed tasks; no guarantee) |
| Proposed plans | Starter ₹499/month: 150 credits · Professional ₹999: 350 · Business ₹1,999: 750 · Top-up ₹249: 100 |
| Credit weights | Search / filter / explain / reminder 1; voice question / voice entry / comparison 2; single-page scan 3; complex pages priced up front |
| Free actions | Manual Search, drill, data entry and standard exports cost **0** credits ("no credits for deterministic actions") |
| Ledger | Django entitlement authority + append-only credit ledger; reserve before the AI call with an idempotency id; commit on success; release on failure; never double charge |
| Cost guard | Target ₹0.50 average processing per credit (hypothesis); hard per-tenant and global ₹ caps |
| Mobile store gate | No in-app upgrade link or checkout until Apple/Google policies and the B2B payment model are reviewed |

## 5. AI non-functional, privacy and release requirements (Captured)

- **Privacy:** explicit disclosure and permission before any personal data goes to a third-party AI; data minimization; vendor no-training/retention settings verified (CLAUDE.md, PRIVACY-COMPLIANCE).
- **Evaluation gates:** representative masked/synthetic dataset (languages, units, noise, similar master names); per-field exact match and complete-record rate; candidate target ≥99% critical-field extraction and zero unauthorized or duplicate writes in tests (**a target, not a guarantee**); red-team prompt injection, cross-tenant tool requests, stale data, outages and budget limits.
- **Release:** per-feature published purpose and limits; regression suite on every model, prompt, schema or provider change; canary rollout; stop on data leak, unauthorized action, hallucinated approved value or cost spike. No AI launch until the domain owner accepts validated results.
- **Observability:** trace id, model version, cost/tokens/audio/pages, latency, tool and validation errors, correction rates, all with redaction; the client shows progress, evidence, freshness, remaining credits and approval history.

## 6. Mobile UX for AI (Captured from UX-DESIGN §9)
Voice/text command and presets; evidence-backed result cards; Smart Entry capture (photo/voice/manual) → extraction → editable preview → validation → approve and save → Excel status; AI wallet, trial and upgrade (subject to the store payment gate); credits shown clearly; no misleading gating.

## 7. Device capabilities AI would need on mobile
Microphone (voice), camera and photo library (Smart Entry), object storage for uploads (**R2 purchase needed**, DECISIONS #48), push or polling for long-running extraction jobs. See [MOBILE_DEVICE_CAPABILITIES.md](MOBILE_DEVICE_CAPABILITIES.md).

## 8. Open AI decisions
MD-01 (in or out of the current scope), the real Smart Entry 11-field template (Mama), STT/LLM vendor approval and data-processing terms, final prices, and whether the AI Studio tab is hidden until M6 (recommended: hide it in any shipped build).
