"""The indexed source must return exactly what the reference feed function returns."""

from __future__ import annotations

import random
import unittest
from datetime import datetime, timezone

from aisync.sources.synthetic import InMemorySource
from aisync.synthetic.feed import FeedError, changes_since, encode_cursor, generate_dataset

START = datetime(2026, 1, 1, tzinfo=timezone.utc)


class EquivalenceTests(unittest.TestCase):
    def test_every_page_matches_the_reference_function(self) -> None:
        records = generate_dataset(21, ["tenant-a", "tenant-b"], 60, START)
        source = InMemorySource(records)
        for size in (1, 3, 17, 50, 500):
            cursor = None
            for _ in range(10_000):
                expected = changes_since(records, "tenant-a", cursor, size)
                got = source.changes_since("tenant-a", cursor, size)
                self.assertEqual(got, expected, f"size={size} cursor={cursor}")
                if not expected.has_more:
                    break
                cursor = expected.next_cursor

    def test_random_cursors_match_the_reference_function(self) -> None:
        records = generate_dataset(5, ["tenant-a"], 80, START)
        source = InMemorySource(records)
        rng = random.Random(3)
        for _ in range(200):
            chosen = rng.choice(records)
            cursor = encode_cursor(chosen)
            size = rng.randint(1, 60)
            self.assertEqual(
                source.changes_since("tenant-a", cursor, size),
                changes_since(records, "tenant-a", cursor, size),
            )

    def test_unknown_tenant_and_bad_input_behave_like_the_reference(self) -> None:
        records = generate_dataset(5, ["tenant-a"], 5, START)
        source = InMemorySource(records)
        self.assertEqual(source.changes_since("nobody", None, 5), changes_since(records, "nobody", None, 5))
        with self.assertRaises(FeedError):
            source.changes_since("tenant-a", "garbage", 5)
        with self.assertRaises(FeedError):
            source.changes_since("tenant-a", None, 0)


if __name__ == "__main__":
    unittest.main()
