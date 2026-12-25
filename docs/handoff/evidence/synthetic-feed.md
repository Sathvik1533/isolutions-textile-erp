# Evidence: synthetic delta feed (TEMP), quality audit

Branch: feat/synthetic-delta-feed. Code reviewed at commit 76b4b99. Base: a3cd11d (agent branch).
Summary: deterministic synthetic records (yarn, fabric, roll), a tenant-scoped change feed with a strict cursor and tombstones, and a framework-free HTTP behaviour for it. No Desktop ERP schema is used. No client data.

## Classification
- Feature types: PURE-LOGIC, API-SERVER (behaviour only; no server is running), DATA-LAYER (not applicable: no database).
- Platform tags: SERVER.

## Sections
- Section A (every feature): run. A1 to A7 are covered by feed.py and http.py validation and by the tests named below.
- Section B (UI): skipped: no screen.
- Section C (API client): skipped: this module is a server behaviour, not a client.
- Section D (API server): partly run. D2 (size limits) covered by the query value cap and page-size cap. D4 (content type) and D5 (headers) not applicable until the FastAPI route exists. D6 (error format) covered by problem-shaped bodies. D1 (rate limits), D7 (health), D8 (request logging), D9 (shutdown), D10 (idempotency) deferred to the route wiring.
- Section E (auth): skipped: no credentials or sessions in this module. Tenant isolation is covered under A6 and the tests below.
- Section F (background): skipped: no job.
- Section G (data layer): skipped: no database.
- Section H (real-time): skipped: no connection kept open.
- Section I (file I/O): skipped: no files.
- Section J (integration): skipped: no third-party service.
- Section K (project-wide): TRACKING. The tests are not yet part of the project's CI command (see gaps).
- Section L (beyond the standard): skipped: no money calculation and no business record is written. Synthetic weights are text decimals; no total is computed.

## Gaps
| ID | Severity | Status | Note |
|---|---|---|---|
| Q-1 | HIGH | CLOSED | Cursor accepted impossible dates such as month 99. Test test_malformed_cursors_fail_closed failed before the fix and passes after. |
| Q-2 | MEDIUM | CLOSED | A broken feed made the test loop hang. Page limit added to the test loop; a broken cursor now fails in under a second (break check, see below). |
| Q-3 | MEDIUM | OPEN | The new tests are not in the project's CI command. Upgrade when the feed is merged: add the two test modules to CI. |
| Q-4 | MEDIUM | DEFERRED | No performance test (NFR N03). Trigger: when the feed is served from a database instead of memory. |
| Q-5 | MEDIUM | OPEN | changes_since loads all records of the dataset on each call. Acceptable only for synthetic data. Trigger: database-backed feed. |
| Q-6 | LOW | DEFERRED | FastAPI route not wired. Trigger: framework install approved. |
| Q-7 | LOW | DEFERRED | MESSAGES wording is copied from aisync/problems.py. Trigger: route wiring. |

## Test categories
1. Unit tests: yes (feed and HTTP validation, one behaviour each).
2. Integration tests: not applicable: no database and no server. Route wiring will add them.
3. Automated: the tests run with the standard library on Python 3.13 (command below). Not yet in CI (Q-3).
4. Edge cases: yes (bad seeds, tenant ids, cursors, page sizes, control characters, overlong values, bad request ids, repeated parameters).
5. Real-world scenario: yes. Incremental sync scenario (first full pull, server change, incremental pull from the saved cursor).
6. Non-functional: partly. Determinism and tenant isolation tested. Performance not tested (Q-4).

## Mutation checks (L16)
- Tenant filter removed: 6 tests fail.
- Cursor comparison changed to greater-or-equal: 5 tests fail.
- Unknown parameters accepted: 2 tests fail.
- Request id echoed without the check: 1 test fails.
All four breaks were restored and the tests passed again.

## Command output
Command: cd services/ai-sync && python3.13 -m unittest tests.test_synthetic_feed tests.test_synthetic_http -v
```
test_malformed_cursors_fail_closed (tests.test_synthetic_feed.CursorValidationTests.test_malformed_cursors_fail_closed) ... ok
test_non_string_cursor_fails_closed (tests.test_synthetic_feed.CursorValidationTests.test_non_string_cursor_fails_closed) ... ok
test_valid_cursor_round_trips (tests.test_synthetic_feed.CursorValidationTests.test_valid_cursor_round_trips) ... ok
test_different_seed_gives_different_dataset (tests.test_synthetic_feed.DeterminismTests.test_different_seed_gives_different_dataset) ... ok
test_every_entity_is_generated_for_every_tenant (tests.test_synthetic_feed.DeterminismTests.test_every_entity_is_generated_for_every_tenant) ... ok
test_record_ids_are_unique (tests.test_synthetic_feed.DeterminismTests.test_record_ids_are_unique) ... ok
test_same_seed_gives_identical_dataset (tests.test_synthetic_feed.DeterminismTests.test_same_seed_gives_identical_dataset) ... ok
test_tombstones_are_generated (tests.test_synthetic_feed.DeterminismTests.test_tombstones_are_generated) ... ok
test_synthetic_codes_say_they_are_synthetic_by_prefix (tests.test_synthetic_feed.GeneratedContentTests.test_synthetic_codes_say_they_are_synthetic_by_prefix) ... ok
test_timestamps_are_utc_with_microseconds (tests.test_synthetic_feed.GeneratedContentTests.test_timestamps_are_utc_with_microseconds) ... ok
test_weights_are_exact_decimal_text (tests.test_synthetic_feed.GeneratedContentTests.test_weights_are_exact_decimal_text) ... ok
test_rejects_bad_tenant_ids (tests.test_synthetic_feed.GenerationValidationTests.test_rejects_bad_tenant_ids) ... ok
test_rejects_bool_seed (tests.test_synthetic_feed.GenerationValidationTests.test_rejects_bool_seed) ... ok
test_rejects_empty_tenant_list (tests.test_synthetic_feed.GenerationValidationTests.test_rejects_empty_tenant_list) ... ok
test_rejects_naive_or_non_utc_start (tests.test_synthetic_feed.GenerationValidationTests.test_rejects_naive_or_non_utc_start) ... ok
test_rejects_zero_and_too_many_records (tests.test_synthetic_feed.GenerationValidationTests.test_rejects_zero_and_too_many_records) ... ok
test_a_pull_with_no_changes_returns_the_same_cursor (tests.test_synthetic_feed.IncrementalSyncScenarioTests.test_a_pull_with_no_changes_returns_the_same_cursor) ... ok
test_client_receives_only_new_changes_and_removals (tests.test_synthetic_feed.IncrementalSyncScenarioTests.test_client_receives_only_new_changes_and_removals) ... ok
test_page_size_at_limits_is_accepted (tests.test_synthetic_feed.PageSizeValidationTests.test_page_size_at_limits_is_accepted) ... ok
test_page_size_bounds (tests.test_synthetic_feed.PageSizeValidationTests.test_page_size_bounds) ... ok
test_empty_first_page_has_no_cursor (tests.test_synthetic_feed.PagingTests.test_empty_first_page_has_no_cursor) ... ok
test_pages_respect_page_size (tests.test_synthetic_feed.PagingTests.test_pages_respect_page_size) ... ok
test_paging_returns_every_record_exactly_once (tests.test_synthetic_feed.PagingTests.test_paging_returns_every_record_exactly_once) ... ok
test_repeated_call_with_same_cursor_is_stable (tests.test_synthetic_feed.PagingTests.test_repeated_call_with_same_cursor_is_stable) ... ok
test_bad_tenant_id_in_feed_is_refused (tests.test_synthetic_feed.TenantIdInFeedTests.test_bad_tenant_id_in_feed_is_refused) ... ok
test_feed_never_returns_another_tenants_records (tests.test_synthetic_feed.TenantIsolationTests.test_feed_never_returns_another_tenants_records) ... ok
test_unknown_tenant_gets_an_empty_page (tests.test_synthetic_feed.TenantIsolationTests.test_unknown_tenant_gets_an_empty_page) ... ok
test_bad_cursor_is_refused (tests.test_synthetic_http.RefusalTests.test_bad_cursor_is_refused) ... ok
test_bad_page_size_is_refused (tests.test_synthetic_http.RefusalTests.test_bad_page_size_is_refused) ... ok
test_bad_request_id_is_replaced_not_echoed (tests.test_synthetic_http.RefusalTests.test_bad_request_id_is_replaced_not_echoed) ... ok
test_control_characters_in_values_are_refused (tests.test_synthetic_http.RefusalTests.test_control_characters_in_values_are_refused) ... ok
test_empty_value_is_refused (tests.test_synthetic_http.RefusalTests.test_empty_value_is_refused) ... ok
test_missing_tenant_is_refused (tests.test_synthetic_http.RefusalTests.test_missing_tenant_is_refused) ... ok
test_overlong_value_is_refused (tests.test_synthetic_http.RefusalTests.test_overlong_value_is_refused) ... ok
test_refusal_never_echoes_the_input (tests.test_synthetic_http.RefusalTests.test_refusal_never_echoes_the_input) ... ok
test_refusals_never_raise (tests.test_synthetic_http.RefusalTests.test_refusals_never_raise) ... ok
test_repeated_parameter_is_refused (tests.test_synthetic_http.RefusalTests.test_repeated_parameter_is_refused) ... ok
test_unknown_parameter_is_refused (tests.test_synthetic_http.RefusalTests.test_unknown_parameter_is_refused) ... ok
test_valid_request_id_is_echoed (tests.test_synthetic_http.RefusalTests.test_valid_request_id_is_echoed) ... ok
test_pages_chain_through_next_cursor_without_gaps (tests.test_synthetic_http.SuccessResponseTests.test_pages_chain_through_next_cursor_without_gaps) ... ok
test_record_json_has_the_documented_fields (tests.test_synthetic_http.SuccessResponseTests.test_record_json_has_the_documented_fields) ... ok
test_success_returns_200_with_schema_records_and_cursor (tests.test_synthetic_http.SuccessResponseTests.test_success_returns_200_with_schema_records_and_cursor) ... ok
test_tombstones_are_returned_as_deleted (tests.test_synthetic_http.SuccessResponseTests.test_tombstones_are_returned_as_deleted) ... ok
test_unknown_company_gets_200_and_empty_records (tests.test_synthetic_http.SuccessResponseTests.test_unknown_company_gets_200_and_empty_records) ... ok
test_response_never_contains_another_company (tests.test_synthetic_http.TenantIsolationResponseTests.test_response_never_contains_another_company) ... ok

----------------------------------------------------------------------
Ran 45 tests in 0.112s

OK

```

## Not checked
- Lint and type checks for the new files (the ai-sync project tools need an install, which needs approval).
- Live database, live server, device, real data.

## Shortcuts with upgrade triggers
- SHORTCUT: page limits 50 and 500 are provisional; upgrade when pagination is measured (NFR N03).
- SHORTCUT: error wording copied from aisync/problems.py; upgrade when the FastAPI route is wired.
- SHORTCUT: records are generated in memory; upgrade when the feed reads from a database.
