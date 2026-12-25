"""Tests for the TEMP synthetic feed HTTP behaviour. Standard library only (unittest)."""

from __future__ import annotations

import unittest
from datetime import datetime, timezone

from aisync.synthetic.feed import MAX_PAGE_SIZE, generate_dataset
from aisync.synthetic.http import MAX_PARAM_VALUE_LENGTH, handle_changes_request

START = datetime(2026, 1, 1, tzinfo=timezone.utc)
TENANT_A = "tenant-alpha"
TENANT_B = "tenant-beta"
REQUEST_ID = "req-20261225-0001"
PROBLEM_KEYS = {"type", "title", "status", "code", "detail", "request_id", "retryable"}


def _records() -> list:
    return generate_dataset(7, [TENANT_A, TENANT_B], 20, START)


def _q(**params: str) -> dict[str, list[str]]:
    return {name: [value] for name, value in params.items()}


class SuccessResponseTests(unittest.TestCase):
    def test_success_returns_200_with_schema_records_and_cursor(self) -> None:
        status, body = handle_changes_request(_records(), _q(tenant_id=TENANT_A), REQUEST_ID)
        self.assertEqual(status, 200)
        self.assertEqual(body["schema"], "TEMP-SYNTHETIC-v1")
        self.assertIsInstance(body["records"], list)
        self.assertTrue(body["records"])
        self.assertIn("next_cursor", body)
        self.assertIn("has_more", body)

    def test_record_json_has_the_documented_fields(self) -> None:
        _, body = handle_changes_request(_records(), _q(tenant_id=TENANT_A), REQUEST_ID)
        for record in body["records"]:
            self.assertEqual(
                set(record), {"record_id", "tenant_id", "entity", "updated_at", "version", "deleted", "fields"}
            )
            self.assertEqual(record["tenant_id"], TENANT_A)

    def test_unknown_company_gets_200_and_empty_records(self) -> None:
        status, body = handle_changes_request(_records(), _q(tenant_id="tenant-nobody"), REQUEST_ID)
        self.assertEqual(status, 200)
        self.assertEqual(body["records"], [])
        self.assertIsNone(body["next_cursor"])
        self.assertFalse(body["has_more"])

    def test_pages_chain_through_next_cursor_without_gaps(self) -> None:
        records = _records()
        seen: list[str] = []
        params = _q(tenant_id=TENANT_A, page_size="7")
        for _ in range(200):
            status, body = handle_changes_request(records, params, REQUEST_ID)
            self.assertEqual(status, 200)
            seen.extend(r["record_id"] for r in body["records"])
            if not body["has_more"]:
                break
            params = {"tenant_id": [TENANT_A], "page_size": ["7"], "cursor": [body["next_cursor"]]}
        expected = [r.record_id for r in sorted(
            (r for r in records if r.tenant_id == TENANT_A), key=lambda r: r.cursor_key())]
        self.assertEqual(seen, expected)

    def test_tombstones_are_returned_as_deleted(self) -> None:
        records = generate_dataset(11, [TENANT_A], 400, START)
        _, body = handle_changes_request(records, _q(tenant_id=TENANT_A, page_size="500"), REQUEST_ID)
        self.assertTrue(any(r["deleted"] for r in body["records"]))


class TenantIsolationResponseTests(unittest.TestCase):
    def test_response_never_contains_another_company(self) -> None:
        records = _records()
        _, body = handle_changes_request(records, _q(tenant_id=TENANT_A, page_size="500"), REQUEST_ID)
        self.assertTrue(all(r["tenant_id"] == TENANT_A for r in body["records"]))
        other_ids = {r.record_id for r in records if r.tenant_id == TENANT_B}
        returned_ids = {r["record_id"] for r in body["records"]}
        self.assertFalse(other_ids & returned_ids)


class RefusalTests(unittest.TestCase):
    def assert_refused(self, query: dict, request_id: str = REQUEST_ID) -> dict:
        status, body = handle_changes_request(_records(), query, request_id)
        self.assertEqual(status, 400, query)
        self.assertEqual(set(body), PROBLEM_KEYS)
        self.assertEqual(body["code"], "VALIDATION_ERROR")
        self.assertFalse(body["retryable"])
        return body

    def test_missing_tenant_is_refused(self) -> None:
        self.assert_refused({})
        self.assert_refused({"page_size": ["5"]})

    def test_unknown_parameter_is_refused(self) -> None:
        self.assert_refused({"tenant_id": [TENANT_A], "sort": ["name"]})

    def test_repeated_parameter_is_refused(self) -> None:
        self.assert_refused({"tenant_id": [TENANT_A, TENANT_B]})

    def test_empty_value_is_refused(self) -> None:
        self.assert_refused({"tenant_id": [""]})

    def test_control_characters_in_values_are_refused(self) -> None:
        for bad in ("tenant\nx", "tenant\x00", "tenant\x7f"):
            with self.subTest(value=bad):
                self.assert_refused({"tenant_id": [bad]})

    def test_overlong_value_is_refused(self) -> None:
        self.assert_refused({"tenant_id": ["t" * (MAX_PARAM_VALUE_LENGTH + 1)]})

    def test_bad_page_size_is_refused(self) -> None:
        for bad in ("0", str(MAX_PAGE_SIZE + 1), "-1", "ten", "2.5", " 5"):
            with self.subTest(page_size=bad):
                self.assert_refused({"tenant_id": [TENANT_A], "page_size": [bad]})

    def test_bad_cursor_is_refused(self) -> None:
        self.assert_refused({"tenant_id": [TENANT_A], "cursor": ["not-a-cursor"]})
        self.assert_refused({"tenant_id": [TENANT_A], "cursor": ["9999-99-99T00:00:00.000000Z|11111111-2222-4333-8444-555555555555"]})

    def test_refusal_never_echoes_the_input(self) -> None:
        secret_like = "tenant-XYZ-SECRET-VALUE"
        body = self.assert_refused({"tenant_id": [secret_like], "sort": [secret_like]})
        self.assertNotIn(secret_like, str(body))

    def test_bad_request_id_is_replaced_not_echoed(self) -> None:
        body = self.assert_refused({}, request_id="<script>alert(1)</script>")
        self.assertEqual(body["request_id"], "req-invalid")

    def test_valid_request_id_is_echoed(self) -> None:
        body = self.assert_refused({}, request_id=REQUEST_ID)
        self.assertEqual(body["request_id"], REQUEST_ID)

    def test_refusals_never_raise(self) -> None:
        odd_inputs = [{}, {"tenant_id": []}, {"tenant_id": [None]}, {"tenant_id": [TENANT_A, None]}]
        for query in odd_inputs:
            with self.subTest(query=query):
                status, _ = handle_changes_request(_records(), query, REQUEST_ID)  # type: ignore[arg-type]
                self.assertIn(status, (200, 400))


if __name__ == "__main__":
    unittest.main()
