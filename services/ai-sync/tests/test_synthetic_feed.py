"""Tests for the TEMP synthetic change feed. Standard library only (unittest)."""

from __future__ import annotations

import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from aisync.synthetic.feed import (
    DEFAULT_PAGE_SIZE,
    ENTITIES,
    MAX_PAGE_SIZE,
    FeedError,
    changes_since,
    decode_cursor,
    encode_cursor,
    generate_dataset,
)

START = datetime(2026, 1, 1, tzinfo=timezone.utc)
TENANT_A = "tenant-alpha"
TENANT_B = "tenant-beta"


def _dataset(seed: int = 7, per_entity: int = 40) -> list:
    return generate_dataset(seed, [TENANT_A, TENANT_B], per_entity, START)


MAX_TEST_PAGES = 1_000  # guard: a feed that never ends must fail the test, not hang it


def _pull_all(records: list, tenant: str, page_size: int) -> list:
    collected: list = []
    cursor = None
    for _ in range(MAX_TEST_PAGES):
        page = changes_since(records, tenant, cursor, page_size)
        collected.extend(page.records)
        if not page.has_more:
            return collected
        cursor = page.next_cursor
    raise AssertionError("pull did not finish: the feed keeps returning pages")


class DeterminismTests(unittest.TestCase):
    def test_same_seed_gives_identical_dataset(self) -> None:
        self.assertEqual(_dataset(seed=7), _dataset(seed=7))

    def test_different_seed_gives_different_dataset(self) -> None:
        self.assertNotEqual(_dataset(seed=7), _dataset(seed=8))

    def test_record_ids_are_unique(self) -> None:
        ids = [r.record_id for r in _dataset()]
        self.assertEqual(len(ids), len(set(ids)))

    def test_every_entity_is_generated_for_every_tenant(self) -> None:
        records = _dataset(per_entity=5)
        for tenant in (TENANT_A, TENANT_B):
            for entity in ENTITIES:
                count = sum(1 for r in records if r.tenant_id == tenant and r.entity == entity)
                self.assertEqual(count, 5, f"{tenant}/{entity}")

    def test_tombstones_are_generated(self) -> None:
        records = generate_dataset(11, [TENANT_A], 400, START)
        self.assertTrue(any(r.deleted for r in records))
        self.assertTrue(any(not r.deleted for r in records))


class GeneratedContentTests(unittest.TestCase):
    def test_timestamps_are_utc_with_microseconds(self) -> None:
        for record in _dataset(per_entity=3):
            self.assertRegex(record.updated_at, r"^2026-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$")

    def test_weights_are_exact_decimal_text(self) -> None:
        for record in _dataset(per_entity=20):
            fields = record.field_map()
            if record.entity == "yarn":
                self.assertGreaterEqual(Decimal(fields["stock_kg"]), Decimal("0"))
            if record.entity == "roll":
                net = Decimal(fields["net_kg"])
                gross = Decimal(fields["gross_kg"])
                self.assertLessEqual(net, gross, record.record_id)

    def test_synthetic_codes_say_they_are_synthetic_by_prefix(self) -> None:
        prefixes = {"yarn": "YRN-", "fabric": "FAB-", "roll": "ROL-"}
        for record in _dataset(per_entity=3):
            self.assertTrue(record.field_map()["code"].startswith(prefixes[record.entity]))


class GenerationValidationTests(unittest.TestCase):
    def test_rejects_bool_seed(self) -> None:
        with self.assertRaises(FeedError):
            generate_dataset(True, [TENANT_A], 1, START)  # type: ignore[arg-type]

    def test_rejects_zero_and_too_many_records(self) -> None:
        for bad in (0, 10_001):
            with self.subTest(bad=bad), self.assertRaises(FeedError):
                generate_dataset(1, [TENANT_A], bad, START)

    def test_rejects_empty_tenant_list(self) -> None:
        with self.assertRaises(FeedError):
            generate_dataset(1, [], 1, START)

    def test_rejects_bad_tenant_ids(self) -> None:
        bad_values = ["", " ", "tenant id", "../etc", "a" * 65, "tenant\nx", None, 5]
        for bad in bad_values:
            with self.subTest(bad=bad), self.assertRaises(FeedError):
                generate_dataset(1, [bad], 1, START)  # type: ignore[list-item]

    def test_rejects_naive_or_non_utc_start(self) -> None:
        with self.assertRaises(FeedError):
            generate_dataset(1, [TENANT_A], 1, datetime(2026, 1, 1))
        with self.assertRaises(FeedError):
            generate_dataset(1, [TENANT_A], 1, datetime(2026, 1, 1, tzinfo=timezone(timedelta(hours=5))))


class TenantIsolationTests(unittest.TestCase):
    def test_feed_never_returns_another_tenants_records(self) -> None:
        records = _dataset()
        pulled = _pull_all(records, TENANT_A, page_size=9)
        self.assertTrue(pulled)
        self.assertTrue(all(r.tenant_id == TENANT_A for r in pulled))

    def test_unknown_tenant_gets_an_empty_page(self) -> None:
        page = changes_since(_dataset(), "tenant-unknown")
        self.assertEqual(page.records, ())
        self.assertIsNone(page.next_cursor)
        self.assertFalse(page.has_more)


class PagingTests(unittest.TestCase):
    def test_paging_returns_every_record_exactly_once(self) -> None:
        records = _dataset(per_entity=40)
        expected = sorted(
            (r for r in records if r.tenant_id == TENANT_A), key=lambda r: r.cursor_key()
        )
        for size in (1, 7, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE):
            with self.subTest(page_size=size):
                pulled = _pull_all(records, TENANT_A, page_size=size)
                self.assertEqual([r.record_id for r in pulled], [r.record_id for r in expected])

    def test_pages_respect_page_size(self) -> None:
        records = _dataset(per_entity=40)
        page = changes_since(records, TENANT_A, None, 10)
        self.assertLessEqual(len(page.records), 10)
        self.assertTrue(page.has_more)

    def test_repeated_call_with_same_cursor_is_stable(self) -> None:
        records = _dataset()
        first = changes_since(records, TENANT_A, None, 12)
        again = changes_since(records, TENANT_A, None, 12)
        self.assertEqual(first, again)

    def test_empty_first_page_has_no_cursor(self) -> None:
        page = changes_since([], TENANT_A, None, 5)
        self.assertEqual(page.records, ())
        self.assertIsNone(page.next_cursor)


class IncrementalSyncScenarioTests(unittest.TestCase):
    """Real-world flow: a client syncs, the server changes, the client pulls only the change."""

    def test_client_receives_only_new_changes_and_removals(self) -> None:
        records = _dataset(per_entity=20)

        # First sync: client pulls everything and keeps the last cursor.
        first_pull = _pull_all(records, TENANT_A, page_size=15)
        saved_cursor = encode_cursor(first_pull[-1])

        # Server changes: one new yarn record, and one existing record deleted.
        newer = START + timedelta(days=400)
        new_record = replace(
            records[0],
            record_id="11111111-2222-4333-8444-555555555555",
            updated_at=newer.strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
            tenant_id=TENANT_A,
            entity="yarn",
            fields=(("code", "YRN-NEW"), ("count", "40s"), ("stock_kg", "10.000")),
        )
        target = next(r for r in records if r.tenant_id == TENANT_A)
        tombstone = replace(
            target,
            updated_at=(newer + timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
            deleted=True,
            version=2,
        )
        changed = [r for r in records if r.record_id != target.record_id] + [new_record, tombstone]

        # Second sync: from the saved cursor, the client gets exactly the two changes.
        second = changes_since(changed, TENANT_A, saved_cursor, 100)
        ids = [r.record_id for r in second.records]
        self.assertEqual(ids, [new_record.record_id, tombstone.record_id])
        self.assertTrue(any(r.deleted for r in second.records))

    def test_a_pull_with_no_changes_returns_the_same_cursor(self) -> None:
        records = _dataset(per_entity=3)
        pulled = _pull_all(records, TENANT_A, page_size=50)
        cursor = encode_cursor(pulled[-1])
        page = changes_since(records, TENANT_A, cursor, 50)
        self.assertEqual(page.records, ())
        self.assertEqual(page.next_cursor, cursor)


class CursorValidationTests(unittest.TestCase):
    def test_valid_cursor_round_trips(self) -> None:
        record = _dataset(per_entity=1)[0]
        cursor = encode_cursor(record)
        self.assertEqual(decode_cursor(cursor), record.cursor_key())

    def test_malformed_cursors_fail_closed(self) -> None:
        bad = [
            "",
            "not-a-cursor",
            "2026-01-01T00:00:00Z|abc",
            "2026-01-01T00:00:00.000000Z|11111111-2222-4333-8444-55555555555",
            "2026-01-01T00:00:00.000000Z|11111111-2222-4333-8444-555555555555\n",
            "2026-01-01T00:00:00.000000Z|11111111-2222-4333-8444-555555555555; DROP TABLE x",
            "9999-99-99T00:00:00.000000Z|11111111-2222-4333-8444-555555555555",
            "x" * 500,
        ]
        for cursor in bad:
            with self.subTest(cursor=cursor[:40]), self.assertRaises(FeedError):
                changes_since(_dataset(per_entity=2), TENANT_A, cursor, 10)

    def test_non_string_cursor_fails_closed(self) -> None:
        for bad in (123, b"bytes", ["list"]):
            with self.subTest(cursor=bad), self.assertRaises(FeedError):
                changes_since(_dataset(per_entity=2), TENANT_A, bad, 10)  # type: ignore[arg-type]


class PageSizeValidationTests(unittest.TestCase):
    def test_page_size_bounds(self) -> None:
        records = _dataset(per_entity=2)
        for bad in (0, -1, MAX_PAGE_SIZE + 1, True, "10", 2.5, None):
            with self.subTest(page_size=bad), self.assertRaises(FeedError):
                changes_since(records, TENANT_A, None, bad)  # type: ignore[arg-type]

    def test_page_size_at_limits_is_accepted(self) -> None:
        records = _dataset(per_entity=2)
        changes_since(records, TENANT_A, None, 1)
        changes_since(records, TENANT_A, None, MAX_PAGE_SIZE)


class TenantIdInFeedTests(unittest.TestCase):
    def test_bad_tenant_id_in_feed_is_refused(self) -> None:
        for bad in ("", "tenant id", None):
            with self.subTest(tenant=bad), self.assertRaises(FeedError):
                changes_since(_dataset(per_entity=1), bad, None, 5)  # type: ignore[arg-type]


if __name__ == "__main__":
    unittest.main()
