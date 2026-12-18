"""Safety controls for the local archive boundary."""

import hashlib
from concurrent.futures import ThreadPoolExecutor
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    "cx3_backup", Path(__file__).with_name("backup.py")
)
backup = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(backup)


class ArchiveBoundaryTests(unittest.TestCase):
    def test_corruption_and_truncation_are_refused_before_any_container(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ("database.dump", "roles.sql"):
                (root / name).write_bytes(b"synthetic fixture")
            manifest = {
                "version": 1,
                "files": {
                    name: hashlib.sha256((root / name).read_bytes()).hexdigest()
                    for name in ("database.dump", "roles.sql")
                },
            }
            (root / "manifest.json").write_text(json.dumps(manifest))
            self.assertEqual(backup.validate_archive(root), manifest)
            for bad in (b"", b"synthetic fixturE"):
                (root / "database.dump").write_bytes(bad)
                with self.assertRaises(backup.Refused):
                    backup.validate_archive(root)

    def test_wrong_environment_and_hostile_names_refuse(self):
        with (
            patch.dict(os.environ, {"APP_ENV": "production"}),
            self.assertRaises(backup.Refused),
        ):
            backup.require_local()
        with patch.dict(os.environ, {"APP_ENV": "ci"}):
            backup.require_local()
        for name in ("", "db\n", "db;rm", "١", "a" * 1000):
            with self.subTest(name=name), self.assertRaises(backup.Refused):
                backup.container_name(name)
        self.assertEqual(
            backup.container_name("isolutions-postgres-1"), "isolutions-postgres-1"
        )

    def test_nonempty_restore_requires_an_explicit_flag(self):
        with self.assertRaises(backup.Refused):
            backup.require_empty(1, False)
        backup.require_empty(0, False)
        backup.require_empty(1, True)

    def test_concurrent_backup_to_same_path_refuses_without_overwriting(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "archive"

            def contender(_):
                try:
                    with backup.archive_lock(target):
                        return False
                except backup.Refused:
                    return True

            with (
                backup.archive_lock(target),
                ThreadPoolExecutor(max_workers=20) as pool,
            ):
                self.assertEqual(list(pool.map(contender, range(20))), [True] * 20)
            with backup.archive_lock(target):
                pass


if __name__ == "__main__":
    unittest.main()
