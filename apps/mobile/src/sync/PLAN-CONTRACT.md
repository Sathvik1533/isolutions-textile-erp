# M-SYNC-CONTRACT plan (STOP 1, no code yet)

Branch `kiro/M-SYNC-CONTRACT`, base `c4e524c` (origin/kiro/M-SYNC-CLIENT).
Backend sources read, all on `origin/feat/synthetic-delta-feed` (now at `9b1bbec`; `feed.py` is unchanged since `6b65be8`):
`aisync/synthetic/http.py`, `aisync/synthetic/feed.py`, `docs/handoff/evidence/backend-synthetic-gaps.md`, and one search for `schema_version`.
**Fixture commit read: none yet.** `services/ai-sync/tests/fixtures/golden_changes.json` is not on that branch. Phase 2 cannot start until it is.

Status of the format: TEMP, schema tag `TEMP-SYNTHETIC-v1`, not an approved contract (D7 open).

## 1. Finding from reading the backend (before any test)

`http.py` builds the response body with **four** keys:

```
{ "schema": "TEMP-SYNTHETIC-v1", "records": [...], "next_cursor": ..., "has_more": ... }
```

My M-SYNC-CLIENT validator accepts exactly three (`records`, `next_cursor`, `has_more`) and refuses any extra key. So **today it would refuse every real page the backend sends.** The M-SYNC-CLIENT tests passed because I wrote the test pages myself, from the Python dataclass, and never saw the HTTP layer. This is the gap this milestone exists to catch. It is a mobile-side bug. The backend is behaving as written.

Everything else I compared matches: the 7 record keys (`record_id`, `tenant_id`, `entity`, `updated_at`, `version`, `deleted`, `fields`), `fields` as an object of text values, the three entities, the tenant pattern, the timestamp format (UTC, six decimals, `Z`), the cursor format `<updated_at>|<lowercase uuid>`, strict ascending order, and the empty-page cursor rule.

## 2. What I will check, and the test for each

All new tests are in `__tests__/syncContract.test.ts`. The golden page is loaded from a byte-for-byte copy at `__tests__/fixtures/golden_changes.json` (see question 1).

| # | Field or rule | Test name (planned) |
|---|---|---|
| C1 | The golden body, parsed from the file with no edits, is accepted | `golden page > is accepted exactly as the backend sends it` |
| C1b | The same body works through the whole pull loop | `golden page > completes a pull when the server returns it` |
| C2 | Every record key the backend sends is read: `record_id`, `tenant_id`, `entity`, `updated_at`, `version`, `deleted`, `fields` | `no field dropped > record key <name> reaches the parsed record` (one per key) |
| C2b | Every entry in `fields` keeps its name and value; record count, `next_cursor`, `has_more` and `schema` are all read | `no field dropped > every field entry is kept`, `> page level keys are read` |
| C2c | The set of record keys the validator expects equals the set in the golden record | `no field dropped > validator key set equals golden key set` |
| C3 | Removing each of the 7 required record keys refuses the page | `required field removed > <name>` (7 tests) |
| C3b | Altering each of the 7 required fields to an invalid value refuses the page | `required field altered > <name>` (7 tests) |
| C4 | Schema tag: changed value, empty, missing, wrong type | `schema tag > ...` (4 tests) |
| C5 | Cursor format: wrong separator, upper-case id, no microseconds, impossible date, trailing text | `cursor format > ...` (5 tests); also a bad `updated_at` format on a record |
| C6 | Unknown field: extra key on the page, extra key on a record | `unknown field > page`, `> record` (2 tests) |
| C6b | An unknown name **inside** `fields` is data and is accepted (by design: `fields` is a free map). Documented so nobody mistakes it for a hole | `unknown field > inside fields is kept as data` |
| C7 | A deleted record in the golden page is removed from the store: applied onto a store that holds an earlier live copy, it ends as a removed record and is skipped by `liveRecords` | `deleted record > is removed from a store that held it` |
| C7b | Applied to an empty store, the deleted record is kept as a tombstone and not listed | `deleted record > arrives as a tombstone on a fresh store` |
| C8 | The cursor the client saves is exactly the golden `next_cursor`, and equals the cursor of its last record | `saved cursor > equals the golden next_cursor` |
| C9 | A backend 400 error body (problem+json) is refused as a page, never mistaken for data | `error body > is refused, not applied` |
| C10 | The fixture copy has not been edited: its SHA-256 and the source commit are recorded in the test | `fixture > copy matches the recorded hash` |

## 3. Gaps and the fix for each

| ID | Severity | What goes wrong | Test that proves it | Fix |
|---|---|---|---|---|
| CT-1 | CRITICAL | The validator refuses every real backend page because of the `schema` key | C1, C1b (fail first, on purpose) | `parsePage` requires the key set `schema`, `records`, `next_cursor`, `has_more`, and `schema` must equal `TEMP-SYNTHETIC-v1`. Test fixtures `rawPage` and `feedChangesSince`, and the literal pages in `syncValidate` and `syncPull`, get the key too |
| CT-2 | HIGH | No test uses backend-shaped bytes, so contract drift goes unseen | C2, C10 | The golden copy and its hash |
| CT-3 | MEDIUM | A server on a different schema version gives the same generic error as garbage, so the app cannot say "update the app" | C4 | New code `SCHEMA_MISMATCH` with a plain message. Not retried |
| CT-4 | MEDIUM | A 400 body might be read as a page | C9 | Expected NO DEFECT REPRODUCED. Test stays as a guard |
| CT-5 | LOW | Unknown field inside `fields` is accepted, which could look like a hole | C6b | No code change. Documented and tested |

C3, C5, C6, C7, C8 are expected to pass on the current code once CT-1 is fixed. Under your rule they are then **NO DEFECT REPRODUCED**, not "closed". I will still break the code on purpose for each, to show the test would catch a regression.

## 4. Deliberate breaks (Phase 2)

For each change: the test is written, then red is shown, then green.
- CT-1: red is natural, because C1 fails on the current validator. I paste that output first.
- Every other check: break the validator on purpose (for example stop reading the `deleted` flag, accept a missing key, drop the `fields` copy, advance the cursor from the wrong place, accept an unknown key), paste the failing output, restore, paste green.

## 5. Questions for the owner

1. **Fixture location.** The golden file lives in the backend lane. My default is to **copy it** into `apps/mobile/__tests__/fixtures/` with its source commit and a SHA-256 recorded in a test. A live read of `services/ai-sync/...` would not work on a mobile-only checkout. The cost of copying is that it can go out of date, so I will tell you the hash to compare with the backend's. OK?
2. **Shape of the golden file.** I assume it is the full response body (`schema`, `records`, `next_cursor`, `has_more`), with at least one `deleted: true` record and a non-null `next_cursor`. If it is a different shape, or has no deleted record, I stop and tell you.
3. **`SCHEMA_MISMATCH` code (CT-3).** Add it, or keep the generic `INVALID_PAGE`? My default is to add it.
4. **Is `schema` required** on every page (my default, because the backend always sends it), or optional?

## 6. Scope

Only `apps/mobile/__tests__/` and `apps/mobile/src/sync/`: `validate.ts`, `constants.ts`, `errors.ts`, this file, and the existing sync tests that build pages. No storage, no network, no screens, no packages, no backend file.

## 7. Owner decisions (answered before Phase 2)

- Fixture is copied into `__tests__/fixtures/`, with a SHA-256 test. Source: backend commit `85a8102`, SHA-256 `e19406bb097af1eac9ddeb4af2b2e13c858bb70b7c760aaaeedcc107027da59d`.
- The fixture is the full response body, with one deleted record and a non-null cursor.
- `SCHEMA_MISMATCH`: added.
- `schema` is required on every page.

## 8. Results (what was run, not an approval)

Gap CT-1 (CRITICAL): the validator refused every real backend page because of the `schema` key. Red first: `golden page is accepted exactly as the backend sends it > parses without any change` and `> completes a pull when the server returns it` failed on the unchanged validator. Fixed in `validate.ts` and `errors.ts`. CLOSED by those two tests.
Gap CT-3 (MEDIUM): `SCHEMA_MISMATCH` code. CLOSED by `schema tag > a different version is refused as a schema mismatch` and `> a pull stops on a schema mismatch, makes one request, and changes nothing`.
Gap CT-2 (HIGH): backend-shaped bytes and drift. Covered by the golden copy, `fixture > matches the recorded SHA-256`, and the `no field dropped` tests.
CT-4 and CT-5: no code change needed (`a backend error body is never read as data`, `a new name inside fields is data by design`).

Deliberate-break runs, each with one change to the code or fixture, all restored from git afterwards:

| # | Break | Tests that failed |
|---|---|---|
| 1 | a `fields` entry is not copied | 3 |
| 2 | `deleted` always false | 4 |
| 3 | a missing required field is allowed | 2 |
| 4 | impossible calendar dates accepted | 2 |
| 5 | schema tag not checked | 9 |
| 6a | cursor parser skips the calendar check | 1 |
| 6b | cursor id may be upper case | 1 |
| 7 | unknown extra keys accepted | 2 |
| 8 | deletions ignored when applying | 4 |
| 9 | saved cursor never advances | 9 (with the pull tests) |
| 10 | page shape check removed | 4 |
| 11a | one value in the fixture edited | 1 (the hash test) |
| 11b | a key added to a golden record | 23 |
| 12 | `fields` names limited to a fixed list | 1 |
| 13 to 17 | `tenantId`, `entity`, `recordId`, `updatedAt`, `version` not read | 8, 1, 19, 19, 1 |

Notes on what the breaks showed:
- Several checks are guarded by two layers. Removing one layer (for example the calendar check for `updated_at`) leaves the page refused by the other, with a different error code. The tests assert the code, so they still fail. A break that left a bad page truly accepted was only possible for `deleted`, the schema tag and unknown keys.
- Removing the key from a record, for the six other fields, is still refused by that field's own type check.
- Not break-tested on its own: `the golden page carries exactly the four page keys` (guards the fixture, not the validator).

Shortcuts (marked in code or already listed): the limits in `constants.ts` stay provisional (SHORTCUT, D7 open).
