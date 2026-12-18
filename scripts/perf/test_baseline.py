"""Failing controls for tenant-scoped, bounded synthetic performance tooling."""

import argparse
import importlib.util
import math
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import nullcontext
from pathlib import Path
from threading import Event
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    "cx4_baseline", Path(__file__).with_name("baseline.py")
)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class BaselineBoundaryTests(unittest.TestCase):
    def test_wrong_environment_and_remote_context_fail_before_work(self):
        with (
            patch.dict(MODULE.os.environ, {"APP_ENV": "production"}),
            patch.object(MODULE, "docker") as docker,
        ):
            with self.assertRaises(ValueError):
                MODULE.local_only()
            docker.assert_not_called()
        with patch.dict(
            MODULE.os.environ, {"APP_ENV": "local", "DOCKER_HOST": "unix://local"}
        ):
            with (
                patch.object(MODULE, "docker", return_value=b"ssh://remote"),
                self.assertRaises(ValueError),
            ):
                MODULE.local_only()
            with patch.object(MODULE, "docker", return_value=b"unix://local"):
                MODULE.local_only()

    def test_concurrent_output_and_failed_run_recovery(self):
        with tempfile.TemporaryDirectory() as directory:
            args = argparse.Namespace(
                runs=30,
                tenant="ten_syn_0001",
                image="fixture",
                output=Path(directory) / "result.json",
            )
            entered, release = Event(), Event()

            def hold(*_):
                entered.set()
                if not release.wait(5):
                    raise RuntimeError("Control timed out")
                return []

            with (
                patch.object(MODULE, "local_only"),
                patch.object(MODULE, "verify_runtime_controls", return_value=[]),
                patch.object(MODULE, "docker", return_value=b'[{"Id":"fixture"}]'),
                patch.object(
                    MODULE, "fixture", side_effect=lambda *_: nullcontext("owned")
                ),
                patch.object(MODULE, "measure", side_effect=hold),
                ThreadPoolExecutor(max_workers=20) as pool,
            ):
                first = pool.submit(MODULE.run, args)
                self.assertTrue(entered.wait(2))
                try:
                    contenders = [pool.submit(MODULE.run, args) for _ in range(19)]
                    for future in as_completed(contenders, timeout=3):
                        with self.assertRaises(FileExistsError):
                            future.result()
                finally:
                    release.set()
                first.result(timeout=2)
            self.assertTrue(args.output.exists())
            args.output.unlink()
            with (
                patch.object(MODULE, "local_only"),
                patch.object(MODULE, "verify_runtime_controls", return_value=[]),
                patch.object(MODULE, "docker", return_value=b'[{"Id":"fixture"}]'),
                patch.object(
                    MODULE, "fixture", side_effect=lambda *_: nullcontext("owned")
                ),
                patch.object(MODULE, "measure", return_value=[]),
                patch.object(
                    MODULE.json, "dump", side_effect=OSError("injected disk full")
                ),
                self.assertRaises(OSError),
            ):
                MODULE.run(args)
            self.assertFalse(args.output.exists())
            with (
                patch.object(MODULE, "local_only"),
                patch.object(MODULE, "verify_runtime_controls", return_value=[]),
                patch.object(MODULE, "docker", return_value=b'[{"Id":"fixture"}]'),
                patch.object(
                    MODULE, "fixture", side_effect=lambda *_: nullcontext("owned")
                ),
                patch.object(MODULE, "measure", return_value=[]),
            ):
                MODULE.run(args)
            self.assertTrue(args.output.exists())

    def test_missing_or_forged_tenant_filter_is_rejected(self):
        for name, query in MODULE.QUERIES.items():
            MODULE.validate_query(name, query, "ten_syn_0001")
            for broken in (
                query.replace("tenant_id = :'tenant'", "true"),
                query + "; SELECT * FROM temp_synthetic.temp_piece",  # noqa: S608  Deliberately hostile input, never executed.
                query.replace("cx4_copy.temp_piece", "core.actual_piece"),
            ):
                with self.subTest(name=name), self.assertRaises(ValueError):
                    MODULE.validate_query(name, broken, "ten_syn_0001")
        with self.assertRaises(ValueError):
            MODULE.validate_query("unknown", "SELECT 1", "ten_syn_0001")

    def test_awkward_tenant_and_run_inputs(self):
        for tenant in (
            "",
            "ten_syn_0001\n",
            "ten_syn_0001 ",
            "ten_syn_0001' OR true--",
            "a" * 10000,
            "ten_१२३४",
            "ten_١٢٣٤",
            "ten_૧૨૩૪",
        ):
            with self.subTest(tenant=tenant[:20]), self.assertRaises(ValueError):
                MODULE.validate_query("group", MODULE.QUERIES["group"], tenant)
        for runs in (0, -1, 29, 1000000):
            with self.assertRaises(ValueError):
                MODULE.validate_runs(runs)
        MODULE.validate_runs(30)

    def test_percentiles_do_not_hide_outliers_or_accept_invalid_samples(self):
        result = MODULE.summarize([1.0] * 28 + [99.0, 100.0])
        self.assertEqual(result["p50_ms"], 1.0)
        self.assertEqual(result["p95_ms"], 99.0)
        for sample in ([], [-1.0], [math.inf], [math.nan]):
            with self.assertRaises(ValueError):
                MODULE.summarize(sample)

    def test_plan_counts_scans_without_double_counting_parent_rows(self):
        plan = {
            "Actual Rows": 1,
            "Actual Loops": 1,
            "Node Type": "Aggregate",
            "Plans": [
                {
                    "Actual Rows": 10,
                    "Actual Loops": 2,
                    "Rows Removed by Filter": 3,
                    "Node Type": "Seq Scan",
                }
            ],
        }
        self.assertEqual(MODULE.scan_rows(plan), 26)


if __name__ == "__main__":
    unittest.main()
