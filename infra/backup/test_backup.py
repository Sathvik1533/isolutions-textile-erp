"""Safety controls for the local archive boundary."""

import hashlib
import importlib.util
import json
import os
import re
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    "cx3_backup", Path(__file__).with_name("backup.py")
)
backup = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(backup)


class ArchiveBoundaryTests(unittest.TestCase):
    def test_cleanup_removes_owned_anonymous_volume_on_failure(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(backup, "require_local_docker"),
            patch.object(backup, "docker"),
            patch.object(backup.subprocess, "run") as run,
        ):
            run.return_value.returncode = 0
            with (
                self.assertRaisesRegex(RuntimeError, "injected"),
                backup.isolated_postgres("erp_local", Path(directory)),
            ):
                raise RuntimeError("injected failure")
            cleanup = run.call_args.args[0]
            self.assertEqual(cleanup[:4], ["docker", "rm", "-f", "-v"])
            self.assertTrue(cleanup[4].startswith("cx3-"))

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
        for name in ("", "db\n", "db;rm", "\u0661", "a" * 1000):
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

    def test_remote_docker_context_refuses_before_container_creation(self):
        with patch.dict(os.environ, {"APP_ENV": "ci"}):
            with patch.object(backup, "docker", return_value=b"ssh://remote") as docker:
                with (
                    self.assertRaises(backup.Refused),
                    tempfile.TemporaryDirectory() as directory,
                    backup.isolated_postgres("erp_local", Path(directory)),
                ):
                    self.fail("remote container created")
                self.assertEqual(docker.call_count, 1)
                self.assertEqual(docker.call_args.args[0], "context")
            with patch.object(
                backup, "docker", return_value=b"unix:///var/run/docker.sock"
            ):
                backup.require_local_docker()

    def test_oversized_manifest_and_symlink_archives_are_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "manifest.json").write_text(" " * (1024 * 1024 + 1))
            with self.assertRaises(backup.Refused):
                backup.validate_archive(root)
            (root / "manifest.json").unlink()
            (root / "outside").write_text("{}")
            (root / "manifest.json").symlink_to(root / "outside")
            with self.assertRaises(backup.Refused):
                backup.validate_archive(root)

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

    def test_backup_inventory_covers_all_bootstrap_service_schemas(self):
        repo_root = Path(__file__).resolve().parents[2]
        bootstrap_text = (repo_root / "infra/compose/bootstrap.sh").read_text(
            encoding="utf-8"
        )
        services_match = re.search(r"for\s+service\s+in\s+([^;]+);", bootstrap_text)
        self.assertIsNotNone(services_match, "bootstrap.sh must declare service list")
        service_names = services_match.group(1).split()
        overrides = dict(
            re.findall(
                r'if\s+\[\s*"\$\{service\}"\s*=\s*"([^"]+)"\s*\];\s*then\s+schema=([A-Za-z0-9_]+);',
                bootstrap_text,
            )
        )
        expected_schemas = {overrides.get(svc, svc) for svc in service_names}
        self.assertEqual(expected_schemas, {"core", "authsvc", "aisync"})

        def missing_schemas(source_text: str) -> list[set[str]]:
            lists = re.findall(
                r"(?:table_schema|schemaname)\s+IN\s*\(([^)]+)\)", source_text
            )
            self.assertGreaterEqual(
                len(lists), 4, "backup.py must contain all 4 schema inventory lists"
            )
            gaps = []
            for raw in lists:
                present = set(re.findall(r"'([^']+)'", raw))
                missing = expected_schemas - present
                if missing:
                    gaps.append(missing)
            return gaps

        backup_text = Path(__file__).with_name("backup.py").read_text(encoding="utf-8")
        self.assertEqual(
            missing_schemas(backup_text),
            [],
            "One or more backup.py schema lists omit a service schema from bootstrap.sh",
        )

        # Failing control: replacing 'authsvc' with stale 'auth' must be caught.
        broken_text = backup_text.replace("'authsvc'", "'auth'", 1)
        self.assertEqual(missing_schemas(broken_text), [{"authsvc"}])


if __name__ == "__main__":
    unittest.main()
