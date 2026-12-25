# M-SYNC-CONTRACT evidence (verbatim command output)

Written by Kiro, the implementer. This records what was run. It is not an approval, and nothing here is marked verified or production ready. Still missing: CI, Claude's review, and the owner's decision.

- Branch `kiro/M-SYNC-CONTRACT`, base `c4e524c` (origin/kiro/M-SYNC-CLIENT). Code under test: `9c7ec1b`.
- Backend fixture: `services/ai-sync/tests/fixtures/golden_changes.json` at backend commit `85a8102`, SHA-256 `e19406bb097af1eac9ddeb4af2b2e13c858bb70b7c760aaaeedcc107027da59d`. The mobile copy is byte-identical (checked with `cmp` against the commit).
- Runtime for every run below: Node v24.22.3, Bun 1.3.11 (printed in section 3).
- Data: synthetic only. The format is TEMP-SYNTHETIC-v1, not an approved contract (D7 open).

## 1. What the two-model review found, and what was done

The review ran two models in parallel (read-only) and one merge step. Its report is `.agents/reviews/semantic-review-multi-model/2026-12-25_19-18-32/final-report.md` (not committed; it holds 11 issues, 7 Medium and 4 Low).

| Issue | Status |
|---|---|
| 1 cursor-kept test cannot fail; no two-page schema test | Fixed: `schema tag > a pull keeps page one and its cursor when page two has a different schema` replaces it. Red first (section 2). Proven by break N3 |
| 2 break output and plan out of date | Fixed: this file, and `PLAN-CONTRACT.md` header and section 8 rewritten |
| 3 schema read after the key set | Fixed in `validate.ts`: schema text is read first. Red first. Proven by breaks N1, N2 |
| 4 "Nothing was changed" is false after earlier pages are kept | Fixed in `errors.ts` for every code that had it: "This page was not applied." Red first. Proven by break N4 |
| 5 older-server rule is wrong | Removed in `validate.ts`; three tests updated. **Needs the owner's confirmation**, because the user-visible text changes |
| 6 no backend test regenerates the golden file | OPEN. Backend lane. Not changed here |
| 7 `schema` has different meanings in the two lanes | OPEN. Needs a D7 decision. Not changed here |
| 8 tombstone test skips the cursor check; schema-read test accepts any code | Fixed: a test with the saved cursor asserts `CURSOR_REGRESSION`; the old case is renamed to say it checks `applyPage` alone; the schema-read test asserts `SCHEMA_MISMATCH`. Proven by break N5 |
| 9 deletion test uses a page the backend cannot send | Fixed: the earlier live copy is dated before the first golden record |
| 10 Node 24 gates not evidenced | Fixed: section 3 |
| 11 commit-id assertion compares a constant with itself | Fixed: moved to a comment; the SHA-256 test is the real check |

Out of this branch's scope and still open: `parsePage` does not check that each record comes after the request cursor (an M-SYNC-CLIENT behaviour).

## 2. Red first, then green, for the review fixes

Red: the new tests run against the unchanged source (`be360e7`). Verbatim:

```
Test Suites: 3 failed, 3 passed, 6 total
Tests:       13 failed, 273 passed, 286 total
G19: errors are safe to show and stable to test › no message claims that nothing at all was changed (earlier pages of a pull are kept)
parsePage: refused pages (G2, G7, G8) › refuses a page missing schema as a bad page
schema tag › a page with the three old keys and no schema key is a bad page
schema tag › a pull keeps page one and its cursor when page two has a different schema
schema tag › a pull on a page with no schema key stops as a bad page after one request
schema tag › a schema that is a list is a bad page, not a mismatch
schema tag › a schema that is a number is a bad page, not a mismatch
schema tag › a schema that is an object is a bad page, not a mismatch
schema tag › a schema that is null is a bad page, not a mismatch
schema tag › a version 2 page that adds a page key is a schema mismatch
schema tag › a version 2 page that drops next_cursor is a schema mismatch
schema tag › a version 2 page that drops records is a schema mismatch
schema tag › a version 2 page that renames has_more is a schema mismatch
```

Green: the same tests after the fix (`9c7ec1b`):

```
PASS __tests__/syncValidate.test.ts
PASS __tests__/syncContract.test.ts
PASS __tests__/syncErrors.test.ts
PASS __tests__/syncApply.test.ts
PASS __tests__/syncPull.test.ts
PASS __tests__/syncScenario.test.ts
Test Suites: 6 passed, 6 total
Tests:       286 passed, 286 total
```

## 3. Gates on Node 24 (code `9c7ec1b`)

```
node v24.22.3, bun 1.3.11, HEAD 9c7ec1b, tree changes: 0

$ bun run lint
$ eslint app src __tests__ *.config.* *.mjs && prettier --check "app/**/*.{ts,tsx}" "src/**/*.{ts,tsx}" "__tests__/**/*.{ts,tsx}"
Checking formatting...
All matched files use Prettier code style!
exit 0

$ bun run typecheck
$ tsc --noEmit
exit 0

$ bun run test -- sync
PASS __tests__/syncContract.test.ts
PASS __tests__/syncPull.test.ts
PASS __tests__/syncValidate.test.ts
PASS __tests__/syncErrors.test.ts
PASS __tests__/syncApply.test.ts
PASS __tests__/syncScenario.test.ts
Test Suites: 6 passed, 6 total
Tests:       286 passed, 286 total
Snapshots:   0 total
Time:        1.18 s
Ran all test suites matching sync.
exit 0

$ bun run test -- sync   (second run, same code)
Test Suites: 6 passed, 6 total
Tests:       286 passed, 286 total
exit 0

$ bun run test -- --runInBand
Test Suites: 34 passed, 34 total
Tests:       847 passed, 847 total
Snapshots:   0 total
Time:        17.622 s
Ran all test suites.
exit 0
```

## 4. Deliberate breaks (26 runs)

Each run applied one change to the code or the fixture, ran the tests, and restored the file from git (`git checkout -- <file>`). The line "restored: 0 changed files" is the check that the tree was clean afterwards. Counts are `Tests: <failed> failed` for the files named in each run. Not every failing test is listed when more than 40 fail.

```
######## BREAK: 1: a fields entry (code) is silently dropped
file: src/sync/validate.ts
-    fields[name] = fieldValue;
+    if (name !== "code") fields[name] = fieldValue;
--- result:
Tests:       3 failed, 68 passed, 71 total
--- failing tests:
no field dropped: every field the backend sends is read › every entry inside fields keeps its name and its text value
no field dropped: every field the backend sends is read › record key fields reaches the parsed record as fields
unknown fields › a new name inside fields is data by design and is kept (fields is a free map)
--- first failure detail:
  ● no field dropped: every field the backend sends is read › record key fields reaches the parsed record as fields

    expect(received).toEqual(expected) // deep equality

    - Expected  - 1
    + Received  + 0

      Object {
    -   "code": "YRN-00003",
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 2: the deleted flag is not read (always false)
file: src/sync/validate.ts
-    deleted,
+    deleted: false,
--- result:
Tests:       4 failed, 67 passed, 71 total
--- failing tests:
no field dropped: every field the backend sends is read › record key deleted reaches the parsed record as deleted
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
the deleted record in the golden page › arrives as a tombstone on a fresh store and is not listed
the deleted record in the golden page › is removed from a store that held it
--- first failure detail:
  ● no field dropped: every field the backend sends is read › record key deleted reaches the parsed record as deleted

    expect(received).toEqual(expected) // deep equality

    Expected: true
    Received: false

      133 |     const page = parse(body);
      134 |     body.records.forEach((record, index) => {
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 3: a missing required field is allowed (deleted becomes optional)
file: src/sync/validate.ts
-    actual.length === expected.length &&
-    expected.every((key) => Object.prototype.hasOwnProperty.call(value, key))
+    actual.every((key) => expected.includes(key))
-  if (typeof deleted !== 'boolean') {
+  if (deleted !== undefined && typeof deleted !== "boolean") {
--- result:
Tests:       1 failed, 70 passed, 71 total
--- failing tests:
a required record field removed refuses the whole page › deleted removed
--- first failure detail:
  ● a required record field removed refuses the whole page › deleted removed

    expect(received).toBe(expected) // Object.is equality

    Expected: "INVALID_RECORD"
    Received: "NO_ERROR"

      176 |       delete record[key];
      177 |     });
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 4: impossible calendar dates are accepted
file: src/sync/validate.ts
-  return (
-    date.getUTCFullYear() === year &&
-    date.getUTCMonth() === month - 1 &&
-    date.getUTCDate() === day &&
-    date.getUTCHours() === hour &&
-    date.getUTCMinutes() === minute &&
-    date.getUTCSeconds() === second
-  );
+  return true;
--- result:
Tests:       2 failed, 69 passed, 71 total
--- failing tests:
a required record field altered refuses the whole page › updated_at altered
cursor format › impossible date is refused
--- first failure detail:
  ● a required record field altered refuses the whole page › updated_at altered

    expect(received).toBe(expected) // Object.is equality

    Expected: "INVALID_RECORD"
    Received: "INVALID_PAGE"

      195 |       record[key] = value;
      196 |     });
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 5: the schema tag is not checked at all
file: src/sync/validate.ts
-  if (typeof value.schema === 'string' && value.schema !== SYNC_SCHEMA_TAG) {
-    throw new SyncError('SCHEMA_MISMATCH');
-  }
-  if (!hasExactKeys(value, PAGE_KEYS) || value.schema !== SYNC_SCHEMA_TAG) {
+  if (!hasExactKeys(value, PAGE_KEYS)) {
--- result:
Tests:       15 failed, 56 passed, 71 total
--- failing tests:
no field dropped: every field the backend sends is read › the schema key is read: changing it gives a schema mismatch
schema tag › a different version is refused as a schema mismatch
schema tag › a pull keeps page one and its cursor when page two has a different schema
schema tag › a pull stops on a schema mismatch, makes one request, and changes nothing
schema tag › a schema that is a list is a bad page, not a mismatch
schema tag › a schema that is a number is a bad page, not a mismatch
schema tag › a schema that is an object is a bad page, not a mismatch
schema tag › a schema that is null is a bad page, not a mismatch
schema tag › a version 2 page that adds a page key is a schema mismatch
schema tag › a version 2 page that drops next_cursor is a schema mismatch
schema tag › a version 2 page that drops records is a schema mismatch
schema tag › a version 2 page that renames has_more is a schema mismatch
schema tag › empty text is refused as a schema mismatch
schema tag › lower case text is refused as a schema mismatch
schema tag › trailing space text is refused as a schema mismatch
--- first failure detail:
  ● no field dropped: every field the backend sends is read › the schema key is read: changing it gives a schema mismatch

    expect(received).toBe(expected) // Object.is equality

    Expected: "SCHEMA_MISMATCH"
    Received: "NO_ERROR"

      161 |     const body = golden();
      162 |     body.schema = 'TEMP-SYNTHETIC-v2';
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 6a: the cursor parser stops checking the calendar
file: src/sync/validate.ts
-  if (match === null || !isRealTimestamp(match[1] as string)) {
+  if (match === null) {
--- result:
Tests:       1 failed, 70 passed, 71 total
--- failing tests:
cursor format › impossible date is refused
--- first failure detail:
  ● cursor format › impossible date is refused

    expect(received).toBe(expected) // Object.is equality

    Expected: "INVALID_CURSOR"
    Received: "INVALID_PAGE"

      362 |     const body = golden();
      363 |     body.next_cursor = bad;
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 6b: the cursor id may be upper case
file: src/sync/constants.ts
-  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
+  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
--- result:
Tests:       1 failed, 70 passed, 71 total
--- failing tests:
cursor format › upper case id is refused
--- first failure detail:
  ● cursor format › upper case id is refused

    expect(received).toBe(expected) // Object.is equality

    Expected: "INVALID_CURSOR"
    Received: "INVALID_PAGE"

      362 |     const body = golden();
      363 |     body.next_cursor = bad;
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 7: unknown extra keys are accepted
file: src/sync/validate.ts
-    actual.length === expected.length &&
--- result:
Tests:       3 failed, 68 passed, 71 total
--- failing tests:
schema tag › a page with the right schema but a changed envelope is still a bad page
unknown fields › an extra key on a record is refused
unknown fields › an extra key on the page is refused
--- first failure detail:
  ● schema tag › a page with the right schema but a changed envelope is still a bad page

    expect(received).toBe(expected) // Object.is equality

    Expected: "INVALID_PAGE"
    Received: "NO_ERROR"

      255 |     const body = golden();
      256 |     body.server_time = 'x';
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 8: deletions are ignored when applying a page
file: src/sync/apply.ts
+    if (record.deleted) continue;
--- result:
Tests:       5 failed, 66 passed, 71 total
--- failing tests:
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
schema tag › a pull keeps page one and its cursor when page two has a different schema
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
the deleted record in the golden page › arrives as a tombstone on a fresh store and is not listed
the deleted record in the golden page › is removed from a store that held it
--- first failure detail:
  ● golden page is accepted exactly as the backend sends it › completes a pull when the server returns it

    expect(received).toBe(expected) // Object.is equality

    Expected: 10
    Received: 9

      112 |     expect(result.status).toBe('complete');
      113 |     expect(result.recordsApplied).toBe(GOLDEN_RECORD_COUNT);
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 9: the saved cursor never advances
file: src/sync/apply.ts
-    cursor: moves ? page.nextCursor : state.cursor,
+    cursor: state.cursor,
--- result:
Tests:       10 failed, 105 passed, 115 total
--- failing tests:
G11: retry with backoff and a maximum › keeps pages applied before the failure, and the cursor that goes with them
G13: the loop always ends › stops after the page limit when the server never says it is done
G1: the cursor only moves after a page is fully applied › keeps the page-1 cursor and page-1 data when page 2 is refused
G7 and options: bad settings are refused before any fetch › accepts the smallest and largest page size
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
pullChanges: normal pulls › pulls every page, asks with the saved cursor, and ends on the last cursor
schema tag › a pull keeps page one and its cursor when page two has a different schema
the cursor the client saves › equals the golden next_cursor after applying the page
the cursor the client saves › is the cursor of the last record in the page
the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor
--- first failure detail:
  ● golden page is accepted exactly as the backend sends it › completes a pull when the server returns it

    expect(received).toBe(expected) // Object.is equality

    Expected: "complete"
    Received: "failed"

      110 |       random: () => 0,
      111 |     });
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 10: the page key check is removed (only the schema value is checked)
file: src/sync/validate.ts
-  if (!hasExactKeys(value, PAGE_KEYS) || value.schema !== SYNC_SCHEMA_TAG) {
+  if (value.schema !== SYNC_SCHEMA_TAG) {
--- result:
Tests:       2 failed, 69 passed, 71 total
--- failing tests:
schema tag › a page with the right schema but a changed envelope is still a bad page
unknown fields › an extra key on the page is refused
--- first failure detail:
  ● schema tag › a page with the right schema but a changed envelope is still a bad page

    expect(received).toBe(expected) // Object.is equality

    Expected: "INVALID_PAGE"
    Received: "NO_ERROR"

      255 |     const body = golden();
      256 |     body.server_time = 'x';
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 11a: one value in the fixture copy is edited
file: __tests__/fixtures/golden_changes.json
-        "stock_kg": "370.821"
+        "stock_kg": "370.822"
--- result:
Tests:       1 failed, 70 passed, 71 total
--- failing tests:
fixture: the golden copy is the backend file, unedited › matches the recorded SHA-256 (source commit 85a8102)
--- first failure detail:
  ● fixture: the golden copy is the backend file, unedited › matches the recorded SHA-256 (source commit 85a8102)

    expect(received).toBe(expected) // Object.is equality

    Expected: "e19406bb097af1eac9ddeb4af2b2e13c858bb70b7c760aaaeedcc107027da59d"
    Received: "cec92556d85e8b7de670ec8f65490ef76da9eb3a93c2ae8fea8f9c3c20b8a55f"

      73 |   it('matches the recorded SHA-256 (source commit 85a8102)', () => {
      74 |     const actual = createHash('sha256').update(goldenBytes).digest('hex');
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 11b: a new key appears on a golden record
file: __tests__/fixtures/golden_changes.json
+      "extra_key": 1,
--- result:
Tests:       24 failed, 47 passed, 71 total
--- failing tests:
cursor format › a null cursor on a page that has records is refused
cursor format › a well-formed cursor that is not the last record cursor is refused
fixture: the golden copy is the backend file, unedited › matches the recorded SHA-256 (source commit 85a8102)
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
golden page is accepted exactly as the backend sends it › parses without any change
no field dropped: every field the backend sends is read › every entry inside fields keeps its name and its text value
no field dropped: every field the backend sends is read › record key deleted reaches the parsed record as deleted
no field dropped: every field the backend sends is read › record key entity reaches the parsed record as entity
no field dropped: every field the backend sends is read › record key fields reaches the parsed record as fields
no field dropped: every field the backend sends is read › record key record_id reaches the parsed record as recordId
no field dropped: every field the backend sends is read › record key tenant_id reaches the parsed record as tenantId
no field dropped: every field the backend sends is read › record key updated_at reaches the parsed record as updatedAt
no field dropped: every field the backend sends is read › record key version reaches the parsed record as version
no field dropped: every field the backend sends is read › record order is kept as the backend sent it
no field dropped: every field the backend sends is read › the golden records carry exactly the seven keys this test knows
no field dropped: every field the backend sends is read › the page level values are read: record count, next_cursor and has_more
schema tag › a pull keeps page one and its cursor when page two has a different schema
the cursor the client saves › equals the golden next_cursor after applying the page
the cursor the client saves › is the cursor of the last record in the page
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
the deleted record in the golden page › arrives as a tombstone on a fresh store and is not listed
the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor
the deleted record in the golden page › is removed from a store that held it
unknown fields › a new name inside fields is data by design and is kept (fields is a free map)
--- first failure detail:
  ● fixture: the golden copy is the backend file, unedited › matches the recorded SHA-256 (source commit 85a8102)

    expect(received).toBe(expected) // Object.is equality

    Expected: "e19406bb097af1eac9ddeb4af2b2e13c858bb70b7c760aaaeedcc107027da59d"
    Received: "9862f53464450ff03122c025891cac3c65fffdfc80381256854cff25a75da9ae"

      73 |   it('matches the recorded SHA-256 (source commit 85a8102)', () => {
      74 |     const actual = createHash('sha256').update(goldenBytes).digest('hex');
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 12: field names are limited to a fixed list
file: src/sync/validate.ts
+    if (!["code","count","stock_kg","gross_kg","net_kg","gsm","width_inch"].includes(name)) {
+      throw new SyncError("INVALID_RECORD", { path });
+    }
--- result:
Tests:       1 failed, 70 passed, 71 total
--- failing tests:
unknown fields › a new name inside fields is data by design and is kept (fields is a free map)
--- first failure detail:
  ● unknown fields › a new name inside fields is data by design and is kept (fields is a free map)

    SyncError: The server sent a record this app does not accept. This page was not applied.

      105 |     }
      106 |     if (!["code","count","stock_kg","gross_kg","net_kg","gsm","width_inch"].includes(name)) {
    > 107 |       throw new SyncError("INVALID_RECORD", { path });
          |             ^
      108 |     }
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 13: tenantId is not read from the record
file: src/sync/validate.ts
-    tenantId,
+    tenantId: "x-dropped",
--- result:
Tests:       9 failed, 62 passed, 71 total
--- failing tests:
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
no field dropped: every field the backend sends is read › record key tenant_id reaches the parsed record as tenantId
schema tag › a pull keeps page one and its cursor when page two has a different schema
the cursor the client saves › equals the golden next_cursor after applying the page
the cursor the client saves › is the cursor of the last record in the page
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
the deleted record in the golden page › arrives as a tombstone on a fresh store and is not listed
the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor
the deleted record in the golden page › is removed from a store that held it
--- first failure detail:
  ● golden page is accepted exactly as the backend sends it › completes a pull when the server returns it

    expect(received).toBe(expected) // Object.is equality

    Expected: "complete"
    Received: "failed"

      110 |       random: () => 0,
      111 |     });
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 14: entity is not read from the record
file: src/sync/validate.ts
-    entity: entity as SyncEntity,
+    entity: 'yarn' as SyncEntity,
--- result:
Tests:       1 failed, 70 passed, 71 total
--- failing tests:
no field dropped: every field the backend sends is read › record key entity reaches the parsed record as entity
--- first failure detail:
  ● no field dropped: every field the backend sends is read › record key entity reaches the parsed record as entity

    expect(received).toEqual(expected) // deep equality

    Expected: "roll"
    Received: "yarn"

      133 |     const page = parse(body);
      134 |     body.records.forEach((record, index) => {
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 15: recordId is not read from the record
file: src/sync/validate.ts
-    recordId,
+    recordId: '00000000-0000-4000-8000-000000000000',
--- result:
Tests:       20 failed, 51 passed, 71 total
--- failing tests:
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
golden page is accepted exactly as the backend sends it › parses without any change
no field dropped: every field the backend sends is read › every entry inside fields keeps its name and its text value
no field dropped: every field the backend sends is read › record key deleted reaches the parsed record as deleted
no field dropped: every field the backend sends is read › record key entity reaches the parsed record as entity
no field dropped: every field the backend sends is read › record key fields reaches the parsed record as fields
no field dropped: every field the backend sends is read › record key record_id reaches the parsed record as recordId
no field dropped: every field the backend sends is read › record key tenant_id reaches the parsed record as tenantId
no field dropped: every field the backend sends is read › record key updated_at reaches the parsed record as updatedAt
no field dropped: every field the backend sends is read › record key version reaches the parsed record as version
no field dropped: every field the backend sends is read › record order is kept as the backend sent it
no field dropped: every field the backend sends is read › the page level values are read: record count, next_cursor and has_more
schema tag › a pull keeps page one and its cursor when page two has a different schema
the cursor the client saves › equals the golden next_cursor after applying the page
the cursor the client saves › is the cursor of the last record in the page
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
the deleted record in the golden page › arrives as a tombstone on a fresh store and is not listed
the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor
the deleted record in the golden page › is removed from a store that held it
unknown fields › a new name inside fields is data by design and is kept (fields is a free map)
--- first failure detail:
  ● golden page is accepted exactly as the backend sends it › parses without any change

    SyncError: The server sent data in a shape this app does not accept. This page was not applied.

      193 |   } else {
      194 |     if (nextCursor !== cursorKeyOf(last))
    > 195 |       throw new SyncError('INVALID_PAGE', { path: 'next_cursor' });
          |             ^
      196 |     if (currentCursor !== null && nextCursor <= currentCursor) {
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 16: updatedAt is not read from the record
file: src/sync/validate.ts
-    updatedAt,
+    updatedAt: '2026-01-01T00:00:00.000000Z',
--- result:
Tests:       20 failed, 51 passed, 71 total
--- failing tests:
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
golden page is accepted exactly as the backend sends it › parses without any change
no field dropped: every field the backend sends is read › every entry inside fields keeps its name and its text value
no field dropped: every field the backend sends is read › record key deleted reaches the parsed record as deleted
no field dropped: every field the backend sends is read › record key entity reaches the parsed record as entity
no field dropped: every field the backend sends is read › record key fields reaches the parsed record as fields
no field dropped: every field the backend sends is read › record key record_id reaches the parsed record as recordId
no field dropped: every field the backend sends is read › record key tenant_id reaches the parsed record as tenantId
no field dropped: every field the backend sends is read › record key updated_at reaches the parsed record as updatedAt
no field dropped: every field the backend sends is read › record key version reaches the parsed record as version
no field dropped: every field the backend sends is read › record order is kept as the backend sent it
no field dropped: every field the backend sends is read › the page level values are read: record count, next_cursor and has_more
schema tag › a pull keeps page one and its cursor when page two has a different schema
the cursor the client saves › equals the golden next_cursor after applying the page
the cursor the client saves › is the cursor of the last record in the page
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
the deleted record in the golden page › arrives as a tombstone on a fresh store and is not listed
the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor
the deleted record in the golden page › is removed from a store that held it
unknown fields › a new name inside fields is data by design and is kept (fields is a free map)
--- first failure detail:
  ● golden page is accepted exactly as the backend sends it › parses without any change

    SyncError: The server sent data in a shape this app does not accept. This page was not applied.

      184 |   for (let i = 1; i < records.length; i += 1) {
      185 |     if (cursorKeyOf(records[i] as SyncRecord) <= cursorKeyOf(records[i - 1] as SyncRecord)) {
    > 186 |       throw new SyncError('INVALID_PAGE', { path: `records[${i}]` });
          |             ^
      187 |     }
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 17: version is not read from the record
file: src/sync/validate.ts
-    version,
+    version: 99,
--- result:
Tests:       1 failed, 70 passed, 71 total
--- failing tests:
no field dropped: every field the backend sends is read › record key version reaches the parsed record as version
--- first failure detail:
  ● no field dropped: every field the backend sends is read › record key version reaches the parsed record as version

    expect(received).toEqual(expected) // deep equality

    Expected: 1
    Received: 99

      133 |     const page = parse(body);
      134 |     body.records.forEach((record, index) => {
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 18a: a fifth top-level key appears in the golden page
file: __tests__/fixtures/golden_changes.json
+  "extra_page_key": 1,
--- result:
Tests:       45 failed, 26 passed, 71 total
--- failing tests:
a required record field altered refuses the whole page › a record updated_at in another format is refused
a required record field altered refuses the whole page › deleted altered
a required record field altered refuses the whole page › entity altered
a required record field altered refuses the whole page › fields altered
a required record field altered refuses the whole page › record_id altered
a required record field altered refuses the whole page › tenant_id altered
a required record field altered refuses the whole page › updated_at altered
a required record field altered refuses the whole page › version altered
a required record field removed refuses the whole page › deleted removed
a required record field removed refuses the whole page › entity removed
a required record field removed refuses the whole page › fields removed
a required record field removed refuses the whole page › record_id removed
a required record field removed refuses the whole page › tenant_id removed
a required record field removed refuses the whole page › updated_at removed
a required record field removed refuses the whole page › version removed
cursor format › an offset instead of Z is refused
cursor format › impossible date is refused
cursor format › no microseconds is refused
cursor format › trailing line break is refused
cursor format › trailing text is refused
cursor format › upper case id is refused
cursor format › wrong separator is refused
fixture: the golden copy is the backend file, unedited › matches the recorded SHA-256 (source commit 85a8102)
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
golden page is accepted exactly as the backend sends it › parses without any change
no field dropped: every field the backend sends is read › every entry inside fields keeps its name and its text value
no field dropped: every field the backend sends is read › record key deleted reaches the parsed record as deleted
no field dropped: every field the backend sends is read › record key entity reaches the parsed record as entity
no field dropped: every field the backend sends is read › record key fields reaches the parsed record as fields
no field dropped: every field the backend sends is read › record key record_id reaches the parsed record as recordId
no field dropped: every field the backend sends is read › record key tenant_id reaches the parsed record as tenantId
no field dropped: every field the backend sends is read › record key updated_at reaches the parsed record as updatedAt
no field dropped: every field the backend sends is read › record key version reaches the parsed record as version
no field dropped: every field the backend sends is read › record order is kept as the backend sent it
no field dropped: every field the backend sends is read › the golden page carries exactly the four page keys
no field dropped: every field the backend sends is read › the page level values are read: record count, next_cursor and has_more
schema tag › a pull keeps page one and its cursor when page two has a different schema
the cursor the client saves › equals the golden next_cursor after applying the page
the cursor the client saves › is the cursor of the last record in the page
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
--- first failure detail:
  ● fixture: the golden copy is the backend file, unedited › matches the recorded SHA-256 (source commit 85a8102)

    expect(received).toBe(expected) // Object.is equality

    Expected: "e19406bb097af1eac9ddeb4af2b2e13c858bb70b7c760aaaeedcc107027da59d"
    Received: "4e721a4a6d9f0a7a112d1c4b20d969557527ca82ff2fd2c817cb2e42ede84a53"

      73 |   it('matches the recorded SHA-256 (source commit 85a8102)', () => {
      74 |     const actual = createHash('sha256').update(goldenBytes).digest('hex');
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: 18b: the validator page key list loses has_more
file: src/sync/validate.ts
-const PAGE_KEYS = ['schema', 'records', 'next_cursor', 'has_more'] as const;
+const PAGE_KEYS = ['schema', 'records', 'next_cursor'] as const;
--- result:
Tests:       43 failed, 28 passed, 71 total
--- failing tests:
a required record field altered refuses the whole page › a record updated_at in another format is refused
a required record field altered refuses the whole page › deleted altered
a required record field altered refuses the whole page › entity altered
a required record field altered refuses the whole page › fields altered
a required record field altered refuses the whole page › record_id altered
a required record field altered refuses the whole page › tenant_id altered
a required record field altered refuses the whole page › updated_at altered
a required record field altered refuses the whole page › version altered
a required record field removed refuses the whole page › deleted removed
a required record field removed refuses the whole page › entity removed
a required record field removed refuses the whole page › fields removed
a required record field removed refuses the whole page › record_id removed
a required record field removed refuses the whole page › tenant_id removed
a required record field removed refuses the whole page › updated_at removed
a required record field removed refuses the whole page › version removed
cursor format › an offset instead of Z is refused
cursor format › impossible date is refused
cursor format › no microseconds is refused
cursor format › trailing line break is refused
cursor format › trailing text is refused
cursor format › upper case id is refused
cursor format › wrong separator is refused
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
golden page is accepted exactly as the backend sends it › parses without any change
no field dropped: every field the backend sends is read › every entry inside fields keeps its name and its text value
no field dropped: every field the backend sends is read › record key deleted reaches the parsed record as deleted
no field dropped: every field the backend sends is read › record key entity reaches the parsed record as entity
no field dropped: every field the backend sends is read › record key fields reaches the parsed record as fields
no field dropped: every field the backend sends is read › record key record_id reaches the parsed record as recordId
no field dropped: every field the backend sends is read › record key tenant_id reaches the parsed record as tenantId
no field dropped: every field the backend sends is read › record key updated_at reaches the parsed record as updatedAt
no field dropped: every field the backend sends is read › record key version reaches the parsed record as version
no field dropped: every field the backend sends is read › record order is kept as the backend sent it
no field dropped: every field the backend sends is read › the page level values are read: record count, next_cursor and has_more
schema tag › a pull keeps page one and its cursor when page two has a different schema
the cursor the client saves › equals the golden next_cursor after applying the page
the cursor the client saves › is the cursor of the last record in the page
the deleted record in the golden page › applyPage alone: an older live copy cannot undo the tombstone (second line of defence)
the deleted record in the golden page › arrives as a tombstone on a fresh store and is not listed
the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor
--- first failure detail:
  ● golden page is accepted exactly as the backend sends it › parses without any change

    SyncError: The server sent data in a shape this app does not accept. This page was not applied.

      172 |   // describes a broken server, not a newer one, so it is a plain bad page.
      173 |   if (!hasExactKeys(value, PAGE_KEYS) || value.schema !== SYNC_SCHEMA_TAG) {
    > 174 |     throw new SyncError('INVALID_PAGE');
          |           ^
      175 |   }
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: N1: the schema is no longer read before the other keys
file: src/sync/validate.ts
-  if (typeof value.schema === 'string' && value.schema !== SYNC_SCHEMA_TAG) {
+  if (false) {
--- result:
Tests:       11 failed, 60 passed, 71 total
--- failing tests:
no field dropped: every field the backend sends is read › the schema key is read: changing it gives a schema mismatch
schema tag › a different version is refused as a schema mismatch
schema tag › a pull keeps page one and its cursor when page two has a different schema
schema tag › a pull stops on a schema mismatch, makes one request, and changes nothing
schema tag › a version 2 page that adds a page key is a schema mismatch
schema tag › a version 2 page that drops next_cursor is a schema mismatch
schema tag › a version 2 page that drops records is a schema mismatch
schema tag › a version 2 page that renames has_more is a schema mismatch
schema tag › empty text is refused as a schema mismatch
schema tag › lower case text is refused as a schema mismatch
schema tag › trailing space text is refused as a schema mismatch
--- first failure detail:
  ● no field dropped: every field the backend sends is read › the schema key is read: changing it gives a schema mismatch

    expect(received).toBe(expected) // Object.is equality

    Expected: "SCHEMA_MISMATCH"
    Received: "INVALID_PAGE"

      161 |     const body = golden();
      162 |     body.schema = 'TEMP-SYNTHETIC-v2';
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: N2: a schema that is not text is called a schema mismatch
file: src/sync/validate.ts
-  if (typeof value.schema === 'string' && value.schema !== SYNC_SCHEMA_TAG) {
+  if (value.schema !== undefined && value.schema !== SYNC_SCHEMA_TAG) {
--- result:
Tests:       4 failed, 67 passed, 71 total
--- failing tests:
schema tag › a schema that is a list is a bad page, not a mismatch
schema tag › a schema that is a number is a bad page, not a mismatch
schema tag › a schema that is an object is a bad page, not a mismatch
schema tag › a schema that is null is a bad page, not a mismatch
--- first failure detail:
  ● schema tag › a schema that is a number is a bad page, not a mismatch

    expect(received).toBe(expected) // Object.is equality

    Expected: "INVALID_PAGE"
    Received: "SCHEMA_MISMATCH"

      235 |     const body = golden();
      236 |     body.schema = value;
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: N3: a failed pull throws away the progress of earlier pages
file: src/sync/pull.ts
-    store: state.store,
-    cursor: state.cursor,
+    store: options.store,
+    cursor: options.cursor,
--- result:
Tests:       6 failed, 109 passed, 115 total
--- failing tests:
G11: retry with backoff and a maximum › keeps pages applied before the failure, and the cursor that goes with them
G11: retry with backoff and a maximum › recovers when a later attempt works, and has waited only as often as needed
G1: the cursor only moves after a page is fully applied › keeps the page-1 cursor and page-1 data when page 2 is refused
golden page is accepted exactly as the backend sends it › completes a pull when the server returns it
pullChanges: normal pulls › pulls every page, asks with the saved cursor, and ends on the last cursor
schema tag › a pull keeps page one and its cursor when page two has a different schema
--- first failure detail:
  ● golden page is accepted exactly as the backend sends it › completes a pull when the server returns it

    expect(received).toBe(expected) // Object.is equality

    Expected: 10
    Received: 0

      112 |     expect(result.status).toBe('complete');
      113 |     expect(result.recordsApplied).toBe(GOLDEN_RECORD_COUNT);
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: N4: the schema message claims nothing was changed again
file: src/sync/errors.ts
-    'The server uses a data format this version of the app does not know. Update the app and try again. This page was not applied.',
+    'The server uses a data format this version of the app does not know. Update the app and try again. Nothing was changed.',
--- result:
Tests:       2 failed, 74 passed, 76 total
--- failing tests:
G19: errors are safe to show and stable to test › no message claims that nothing at all was changed (earlier pages of a pull are kept)
schema tag › a pull keeps page one and its cursor when page two has a different schema
--- first failure detail:
  ● schema tag › a pull keeps page one and its cursor when page two has a different schema

    expect(received).not.toMatch(expected)

    Expected pattern: not /nothing was changed/i
    Received string:      "The server uses a data format this version of the app does not know. Update the app and try again. Nothing was changed."

      320 |     expect(result.cursor).toBe(pageOne.next_cursor);
      321 |     // So the message must not claim that nothing at all was changed.
--- restored: 0 changed files in src/__tests__ (expect 0)
######## BREAK: N5: the cursor regression check is removed
file: src/sync/validate.ts
-    if (currentCursor !== null && nextCursor <= currentCursor) {
+    if (currentCursor !== null && nextCursor < "0") {
--- result:
Tests:       2 failed, 196 passed, 198 total
--- failing tests:
parsePage: refused pages (G2, G7, G8) › refuses a next_cursor older than the current cursor
the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor
--- first failure detail:
  ● the deleted record in the golden page › is refused at the page check when an older live copy arrives after the saved cursor

    expect(received).toBe(expected) // Object.is equality

    Expected: "CURSOR_REGRESSION"
    Received: "NO_ERROR"

      452 |     );
      453 |     // This is what a real pull does: it passes the saved cursor, so the old page never reaches the store.
--- restored: 0 changed files in src/__tests__ (expect 0)
```

## 5. Not checked

- CI (GitHub) after the push.
- The Python backend. The golden file is the only link to it.
- Claude's review and the owner's decision.
- A device run, a live backend and real data. None apply: the code has no screen and no network call, and all data is synthetic.
