# M-SYNC-CLIENT plan (STOP 1, no code yet)

Branch `kiro/M-SYNC-CLIENT`, base `a3cd11d` (origin/agent/antigravity-implementation).
Feed read: `services/ai-sync/aisync/synthetic/feed.py` and its tests at commit `6b65be8`.

**Status of the record format:** TEMP, schema tag `TEMP-SYNTHETIC-v1`. It is not an approved contract (D7 is open). Nothing here is the Desktop ERP schema.

## 1. What this is, in plain words

A "delta sync client" asks the server only for what changed since last time. The server hands over changes in pages. The client must apply each page to its local copy, remember where it stopped (the "cursor"), and ask for the next page.

This code does that with **no storage and no network**. The "local copy" is an in-memory value that the caller holds. The caller passes in a `fetchPage` function and gets back a new copy. Everything is a pure function, so tests need no phone and no server.

## 2. Files (all new, all inside scope)

| File | Job |
|---|---|
| `src/sync/constants.ts` | Every limit, delay and pattern as a named constant, units in the name |
| `src/sync/errors.ts` | `SyncError` with a stable `code` and a safe message; `SyncFetchError` for the caller's fetch |
| `src/sync/validate.ts` | Checks a raw (unknown) page, record and cursor. Returns clean typed values or throws |
| `src/sync/apply.ts` | `applyPage`: pure, all-or-nothing |
| `src/sync/pull.ts` | `pullChanges`: loop of fetch, validate, apply, with retry and backoff |
| `src/sync/index.ts` | Public exports |
| `__tests__/syncValidate.test.ts`, `syncApply.test.ts`, `syncPull.test.ts`, `syncScenario.test.ts`, `syncErrors.test.ts` | Tests (deliberate-break outputs go in the final report, not in a file) |

I reuse nothing from `src/network` or `src/auth`. Reason: `resilientFetch.ts` imports the auth client and the logger, which would tie this pure module to them. My own backoff is about 15 lines.

## 3. Public functions

```ts
parseCursor(value: unknown): string            // returns the cursor if valid, else throws SyncError
parsePage(value: unknown): SyncPage            // raw JSON -> clean page, else throws SyncError
createEmptyStore(tenantId: unknown): SyncStore // validates the company id
applyPage(store: SyncStore, page: SyncPage): SyncStore // new store; input never changed; throws, never half-applies
pullChanges(options): Promise<PullResult>      // the whole pull loop
```

`pullChanges` options: `{ store, cursor | null, fetchPage(request, signal) , pageSize?, signal?, delay?, random?, timers? }`.
`fetchPage` gets `{ tenantId, cursor, pageSize }` and returns raw JSON (`unknown`). `delay`, `random` and `timers` can be replaced in tests so no test uses the real clock.

`PullResult` is `{ status: 'complete' | 'failed', store, cursor, pagesApplied, recordsApplied, error? }`. It is returned, not thrown, because pages applied before a failure are real progress. The caller must keep the returned `store` and `cursor` even when `status` is `failed`.

Types: `SyncRecord { tenantId, entity, recordId, updatedAt, version, deleted, fields }`, `SyncPage { records, nextCursor, hasMore }`, `SyncStore { tenantId, records (read-only map keyed by entity + recordId) }`.

## 4. Wire format (copied from the feed, TEMP)

Page: `{ records, next_cursor, has_more }`. Record: `{ tenant_id, entity, record_id, updated_at, version, deleted, fields }`.
Cursor: `<updated_at>|<record_id>`, like `2026-01-01T00:00:00.000000Z|<lowercase uuid>`.
`updated_at`: UTC, six decimal places, trailing `Z`.
`entity`: one of `yarn`, `fabric`, `roll`.
**My assumption (open question, section 8):** the feed is Python and `fields` is a list of pairs there. In JSON I assume an object `{ "code": "YRN-00001", ... }` with text values.

## 5. Sync rules

1. **Replace.** Incoming record replaces the stored one only if its `updated_at` is newer, or the `updated_at` is the same and its `version` is higher. Anything else is ignored as stale.
2. **Same record again** (same `updated_at` and `version`, same content): nothing changes. This makes applying a page twice give the same store.
3. **Deletion.** A record with `deleted: true` is kept in the store as a removed record (a tombstone). Lists must skip removed records. Because the tombstone stays, a later arrival of an older version cannot bring it back (rule 1 refuses it). A genuinely newer version does replace it.
4. **Cursor.** The saved cursor moves to the page's `next_cursor` only after every record in the page has been checked and applied. If anything fails, the old store and old cursor stay.
5. **Cursor sanity.** `next_cursor` must be valid, must not be older than the current cursor, and for a non-empty page must equal the cursor of the page's last record.
6. **One company per store.** Every record must carry the store's `tenant_id`. One foreign record refuses the whole page.
7. **Whole-page refusal.** Any malformed page, bad cursor, missing field, wrong type, impossible date, control character, or too many records refuses the entire page. Nothing is partly applied.
8. **Limits (provisional, marked SHORTCUT):** page of at most 500 records (same as the feed's `MAX_PAGE_SIZE`); at most 1,000 pages per pull; at most 30,000 records per store; field name up to 64 characters, value up to 256, at most 32 fields.
9. **Retry.** Only temporary failures (`network`, `timeout`, `server`, `rate_limited`) are retried: up to 3 retries, waiting 250 ms, 500 ms, 1,000 ms (doubling, capped at 5,000 ms, plus jitter). A server "retry after" hint is honoured but capped. `auth` and `client` failures stop at once. A page that fails validation is not retried.
10. **Timeout.** Each fetch is given 15,000 ms, then counts as a `timeout` failure.

## 6. Gap list and the test that proves each

Test names are in `describe > it` form. Phase 2 will write each test first and show it failing.

| ID | Severity | What goes wrong | Test |
|---|---|---|---|
| G1 | CRITICAL | Cursor moves forward although one record failed, so that record is skipped forever | `applyPage > cursor does not move when one record in the page fails` and `pullChanges > keeps the old cursor when page 2 is refused` |
| G2 | CRITICAL | A bad record in the middle leaves the first records applied | `applyPage > a refused page leaves the store untouched (same object)` |
| G3 | CRITICAL | An older version overwrites a newer one | `applyPage > older version does not replace newer` and `same time, higher version replaces` |
| G4 | CRITICAL | A removed record comes back when an older version arrives | `applyPage > older version cannot bring back a deleted record` |
| G5 | CRITICAL | Another company's record changes this company's store | `applyPage > record from another company refuses the page` |
| G6 | HIGH | Applying the same page twice changes the store | `applyPage > applying the same page twice gives an equal store` |
| G7 | HIGH | An oversized page is accepted (memory) | `parsePage > refuses more than 500 records`, `at exactly 500 is accepted`, `pullChanges > refuses page size 0 and 501` |
| G8 | HIGH | Malformed cursor, impossible date (`2026-02-30`, month 13), or backwards cursor accepted | `parseCursor > refuses ...` table, `parsePage > refuses cursor older than current`, `refuses next_cursor that is not the last record's` |
| G9 | HIGH | Line breaks or control characters in text or ids get stored (log and display injection) | `parsePage > refuses control characters in tenant, id, entity, field name, field value` (includes `\n`, `\r`, `\t`, `\u0000`, `\u007f`, `\u0085`) |
| G10 | HIGH | Field name like `__proto__` pollutes objects | `parsePage > refuses field names that are not plain names` and `does not change Object.prototype` |
| G11 | HIGH | Retry with no limit or no wait hammers the server | `pullChanges > waits 250, 500, 1000 ms and stops after 3 retries` |
| G12 | MEDIUM | Auth or client errors retried | `pullChanges > does not retry auth or client failures` |
| G13 | MEDIUM | Server keeps saying `has_more` or never moves the cursor, so the loop never ends | `pullChanges > stops when the cursor does not move`, `stops at 1,000 pages` |
| G14 | MEDIUM | A fetch that never answers hangs the sync | `pullChanges > a fetch that never answers times out and is retried` |
| G15 | MEDIUM | Cancel during backoff still continues | `pullChanges > abort stops during the wait and no more fetches happen` |
| G16 | MEDIUM | Store grows without limit on a small phone | `applyPage > refuses a page that would pass 30,000 records` |
| G17 | MEDIUM | Code changes the caller's page or store objects | `applyPage > does not change frozen inputs` |
| G18 | MEDIUM | Same `updated_at` and `version` but different content: result depends on order | `applyPage > conflicting duplicate refuses the page` (decision in section 8) |
| G19 | LOW | Error text contains record values or stack text | `errors > messages never contain field values; code is stable` |
| G20 | LOW | Two pulls at once on the same store lose each other's work | DOCUMENTED, no test: the caller must run one pull per company at a time. No shared state exists in this module |

Not a gap, stated plainly: future-dated timestamps are not refused. That needs a trusted clock, which this pure module does not have. Only impossible calendar dates are refused.

## 7. Required behaviours mapped to tests

| Required | Test file |
|---|---|
| Same page twice, same store | `syncApply.test.ts` (G6) |
| Older version does not replace newer | `syncApply.test.ts` (G3) |
| Deletion removes; older cannot revive | `syncApply.test.ts` (G4) |
| Cursor stays if a record fails | `syncApply.test.ts`, `syncPull.test.ts` (G1) |
| Malformed page, cursor, missing field, impossible timestamp refused, nothing partial | `syncValidate.test.ts`, `syncApply.test.ts` (G2, G8) |
| Oversized page refused | `syncValidate.test.ts` (G7) |
| Backoff with named constants and max retries | `syncPull.test.ts` (G11) |
| Company isolation | `syncApply.test.ts` (G5) |
| Scenario: full pull, one update, one deletion, incremental pull applies exactly two changes | `syncScenario.test.ts` (uses a small TypeScript copy of the feed's `changes_since` as the fake server, same ordering and cursor rules) |
| Deliberate break on three rules | Planned: (a) the version comparison (G3), (b) the tombstone check (G4), (c) cursor advancing only after full apply (G1). Plus the tenant check (G5) if time allows. Outputs go in the report |

## 8. Questions for the owner (and for Claude, the backend lane)

These are contract details, not business rules. I will not guess past the default I wrote.

1. **`fields` in JSON:** object `{ name: text }` (my default) or a list of `[name, text]` pairs? Claude owns the backend wire format. D7 is open, so I use the object form and mark it TEMP.
2. **Unknown extra keys on a record or page:** my default is to refuse them (fail closed, catches drift). The alternative is to ignore them (survives backend additions). Which?
3. **Provisional limits:** 500 per page, 1,000 pages per pull, 30,000 records per store (the feed's 10,000 per entity times 3), 15,000 ms fetch timeout, 3 retries. Are these acceptable as SHORTCUT values?
4. **G18 conflict rule:** same `updated_at` and `version` but different content. My default is to refuse the page. The risk is that sync stalls on a backend bug. The alternative is to keep the stored record and carry on. Which?

## 9. Shortcuts (will also be marked in code)

- Copy-on-write per page is O(records). Fine for 30,000. Upgrade when the storage decision G-D13 is made.
- All limits above are provisional until paging is measured (NFR N03) and the contract is approved (D7).

## 10. Changes made during implementation (after the plan was approved)

- `applyPage(state, page)` takes and returns `{ store, cursor }`, not just a store, so the cursor rule is testable at the lowest level.
- `liveRecords(store)` was added: it skips removed records (tombstones).
- `parsePage(value, currentCursor)` also refuses records that are not in strictly ascending (updated_at, record_id) order, as the feed promises.
- Open questions 1 to 4 were answered "go" with the stated defaults: `fields` is an object, unknown extra keys are refused, the provisional limits stand, and conflicting duplicates refuse the page.
- G20 is documented in `pull.ts` only. No test.
