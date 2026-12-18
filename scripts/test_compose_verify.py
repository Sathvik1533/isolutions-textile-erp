"""Unit and negative safety tests for infra/compose/verify.py.

Run: python3 -m unittest discover -s scripts -v
"""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

REPO_ROOT = Path(__file__).resolve().parents[1]
VERIFY_PATH = REPO_ROOT / "infra" / "compose" / "verify.py"


def _load_verify():
    spec = importlib.util.spec_from_file_location("compose_verify", VERIFY_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load {VERIFY_PATH}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


verify = _load_verify()


class ParseMemMibTests(unittest.TestCase):
    def test_valid_binary_and_si_units(self):
        self.assertAlmostEqual(verify.parse_mem_mib("47.2MiB / 256MiB"), 47.2, places=4)
        self.assertAlmostEqual(verify.parse_mem_mib("1.5GiB / 4GiB"), 1536.0, places=4)
        self.assertAlmostEqual(verify.parse_mem_mib("512KiB / 48MiB"), 0.5, places=4)
        self.assertAlmostEqual(verify.parse_mem_mib("1048576B / 48MiB"), 1.0, places=4)
        self.assertAlmostEqual(verify.parse_mem_mib("0B / 256MiB"), 0.0, places=4)
        self.assertAlmostEqual(
            verify.parse_mem_mib("1048.576kB / 256MB"),
            (1048.576 * 1000.0) / (1024.0 * 1024.0),
            places=4,
        )
        self.assertAlmostEqual(
            verify.parse_mem_mib("100MB / 1GB"),
            (100.0 * 1_000_000.0) / (1024.0 * 1024.0),
            places=4,
        )
        self.assertAlmostEqual(
            verify.parse_mem_mib("1GB / 4GB"),
            1_000_000_000.0 / (1024.0 * 1024.0),
            places=4,
        )

    def test_malformed_inputs_raise_value_error(self):
        for bad in (
            "",
            "   ",
            "-- / --",
            "47.2",
            "47.2TiB / 1TiB",
            "-5MiB / 256MiB",
            "/ 256MiB",
            "47.2MiB / ",
            "10MiB / 20MiB / 30MiB",
            "nanMiB / 256MiB",
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                verify.parse_mem_mib(bad)


class EvaluateMemoryBudgetTests(unittest.TestCase):
    def test_happy_path_within_budget(self):
        rows = [
            ("isolutions-core-1", "120.5MiB / 256MiB"),
            ("isolutions-auth-1", "72.0MiB / 256MiB"),
            ("isolutions-proxy-1", "4.0MiB / 48MiB"),
        ]
        states = {
            "isolutions-core-1": {"RestartCount": 0, "OOMKilled": False},
            "isolutions-auth-1": {"RestartCount": 0, "OOMKilled": False},
            "isolutions-proxy-1": {"RestartCount": 0, "OOMKilled": False},
        }
        result = verify.evaluate_memory_budget(rows, states, budget_mib=4096.0)
        self.assertAlmostEqual(result["isolutions-core-1"], 120.5, places=4)
        self.assertAlmostEqual(result["isolutions-auth-1"], 72.0, places=4)
        self.assertAlmostEqual(result["isolutions-proxy-1"], 4.0, places=4)
        self.assertLessEqual(sum(result.values()), 4096.0)

    def test_negative_exceeds_4096_mib_budget(self):
        rows = [
            ("isolutions-core-1", "2.5GiB / 4GiB"),
            ("isolutions-auth-1", "1.6GiB / 4GiB"),
        ]
        states = {
            "isolutions-core-1": {"RestartCount": 0, "OOMKilled": False},
            "isolutions-auth-1": {"RestartCount": 0, "OOMKilled": False},
        }
        with self.assertRaises(AssertionError):
            verify.evaluate_memory_budget(rows, states, budget_mib=4096.0)

    def test_negative_oom_killed_true(self):
        rows = [("isolutions-worker-1", "128MiB / 256MiB")]
        states = {"isolutions-worker-1": {"RestartCount": 0, "OOMKilled": True}}
        with self.assertRaises(AssertionError):
            verify.evaluate_memory_budget(rows, states)

    def test_negative_restart_count_positive(self):
        rows = [("isolutions-ai-sync-1", "80MiB / 256MiB")]
        states = {"isolutions-ai-sync-1": {"RestartCount": 1, "OOMKilled": False}}
        with self.assertRaises(AssertionError):
            verify.evaluate_memory_budget(rows, states)

    def test_negative_empty_rows(self):
        with self.assertRaises(AssertionError):
            verify.evaluate_memory_budget([], {})


class MeasureMemoryScopingTests(unittest.TestCase):
    def test_measure_memory_scopes_docker_stats_to_compose_ids(self):
        calls: list[tuple[str, ...]] = []

        def fake_output(*args: str) -> str:
            calls.append(args)
            if args[-2:] == ("ps", "-q"):
                return "cid-core\ncid-auth\n"
            if args[:2] == ("docker", "stats"):
                return (
                    "isolutions-core-1\t47.2MiB / 256MiB\t18.44%\t12\n"
                    "isolutions-auth-1\t71.0MiB / 256MiB\t27.73%\t9"
                )
            if args[:2] == ("docker", "inspect"):
                return json.dumps(
                    [
                        {
                            "Name": "/isolutions-core-1",
                            "RestartCount": 0,
                            "State": {"OOMKilled": False},
                        },
                        {
                            "Name": "/isolutions-auth-1",
                            "RestartCount": 0,
                            "State": {"OOMKilled": False},
                        },
                    ]
                )
            raise AssertionError(f"Unexpected command: {args}")

        buf = io.StringIO()
        with (
            patch.object(verify, "output", side_effect=fake_output),
            contextlib.redirect_stdout(buf),
        ):
            usage = verify.measure_memory("idle")

        self.assertAlmostEqual(usage["isolutions-core-1"], 47.2, places=4)
        self.assertAlmostEqual(usage["isolutions-auth-1"], 71.0, places=4)

        stats_calls = [c for c in calls if c[:2] == ("docker", "stats")]
        self.assertEqual(len(stats_calls), 1)
        self.assertEqual(
            stats_calls[0],
            (
                "docker",
                "stats",
                "--no-stream",
                "--format",
                r"{{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.PIDs}}",
                "cid-core",
                "cid-auth",
            ),
        )
        inspect_calls = [c for c in calls if c[:2] == ("docker", "inspect")]
        self.assertEqual(inspect_calls, [("docker", "inspect", "cid-core", "cid-auth")])

        printed = buf.getvalue()
        self.assertIn("Compose memory (idle)", printed)
        self.assertIn("118.20 MiB / 4096.0 MiB budget", printed)

    def test_measure_memory_fails_when_no_project_containers(self):
        with (
            patch.object(verify, "output", return_value=""),
            self.assertRaises(AssertionError),
        ):
            verify.measure_memory("idle")


class CheckStackAllServicesTests(unittest.TestCase):
    def test_check_stack_enforces_restart_and_oom_on_non_proxy_service(self):
        inspect_payload = [
            {
                "Config": {"StopTimeout": 40},
                "Mounts": [
                    {"Destination": "/run/secrets/db_password", "RW": False},
                    {"Destination": "/run/secrets/django_key", "RW": False},
                    {
                        "Destination": "/run/secrets/service_token_from_auth",
                        "RW": False,
                    },
                ],
                "HostConfig": {
                    "Memory": 268435456,
                    "NanoCpus": 500000000,
                    "PidsLimit": 128,
                    "ReadonlyRootfs": True,
                    "CapDrop": ["ALL"],
                    "SecurityOpt": ["no-new-privileges:true"],
                    "PortBindings": {},
                },
                "RestartCount": 1,
                "State": {"OOMKilled": False, "Health": {"Status": "healthy"}},
                "NetworkSettings": {"Networks": {"isolutions_default": {}}},
            }
        ]

        def fake_output(*args: str) -> str:
            if args[-2:] == ("config", "--services"):
                return "core"
            if args[-3:] == ("ps", "-aq", "core"):
                return "cid-core"
            if args[:2] == ("docker", "inspect"):
                return json.dumps(inspect_payload)
            raise AssertionError(f"Unexpected command: {args}")

        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            (root / "secrets").mkdir()
            with (
                patch.object(verify, "ROOT", root),
                patch.object(verify, "output", side_effect=fake_output),
                self.assertRaises(AssertionError),
            ):
                verify.check_stack()


if __name__ == "__main__":
    unittest.main()
