"""Cold-start statistics and bounded health polling, without starting containers."""

import importlib.util
import unittest
from pathlib import Path
from unittest import mock

PATH = Path(__file__).resolve().parents[3] / "infra/compose/verify.py"
SPEC = importlib.util.spec_from_file_location("compose_verify_cx2", PATH)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Could not load Compose verifier")
verify = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(verify)


class ColdStartMetricsTests(unittest.TestCase):
    def test_percentiles_are_nearest_rank_and_do_not_enforce_a_latency_target(self):
        self.assertEqual(verify.latency_summary(list(range(1, 11))), (1, 5.5, 10, 10))
        self.assertEqual(verify.latency_summary([1000000] * 10), (1000000, 1000000, 1000000, 1000000))

    def test_missing_invalid_or_nonfinite_samples_are_rejected(self):
        for values in ([], [-1], [float("nan")], [float("inf")]):
            with self.subTest(values=values), self.assertRaises(ValueError):
                verify.latency_summary(values)

    def test_never_healthy_service_fails_with_a_bounded_clear_error(self):
        ticks = iter([0, 0, 1, 2, 3])
        with self.assertRaisesRegex(TimeoutError, "auth.*healthy"):
            verify.wait_for_health("auth", lambda: False, timeout=2, clock=lambda: next(ticks), sleep=lambda _: None)

    def test_dependency_recovery_is_accepted_without_a_latency_threshold(self):
        ticks = iter([0, 0, 1])
        states = iter([False, True])
        self.assertEqual(
            verify.wait_for_health(
                "auth", lambda: next(states), timeout=2, clock=lambda: next(ticks), sleep=lambda _: None
            ),
            1,
        )

    def test_production_environment_refuses_before_touching_docker(self):
        with (
            mock.patch.dict(verify.os.environ, {"APP_ENV": "production"}),
            mock.patch.object(verify.subprocess, "run", side_effect=RuntimeError("docker reached")) as command,
        ):
            with self.assertRaisesRegex(RuntimeError, "environment"):
                verify.measure_cold_starts()
            command.assert_not_called()

    def test_ci_environment_reaches_the_bounded_docker_command(self):
        with (
            mock.patch.dict(verify.os.environ, {"APP_ENV": "ci"}),
            mock.patch.object(verify.subprocess, "run", side_effect=RuntimeError("docker reached")),
            self.assertRaisesRegex(RuntimeError, "docker reached"),
        ):
            verify.measure_cold_starts()


if __name__ == "__main__":
    unittest.main()


class WorkloadTimingTests(unittest.TestCase):
    def test_private_runner_output_only_accepts_finite_timings(self):
        self.assertEqual(verify.parse_workload_result(b"[1.0, 2.0]"), (1.0, 2.0))
        for bad in (b'["sensitive marker", 2]', b"[NaN, 1]", b"[1, 2, 3]", b"[true, 0]", b"[-1, 2]"):
            with self.subTest(value=bad), self.assertRaisesRegex(RuntimeError, "^Invalid workload timing output$"):
                verify.parse_workload_result(bad)

    def test_production_refuses_before_any_subprocess(self):
        with (
            mock.patch.dict("os.environ", {"APP_ENV": "production"}),
            mock.patch.object(verify.subprocess, "run") as run,
            self.assertRaisesRegex(RuntimeError, "local or ci"),
        ):
            verify.measure_workloads()
        run.assert_not_called()

    def test_private_runner_error_does_not_echo_output(self):
        failure = verify.subprocess.CompletedProcess(
            [], 1, stdout=b"hidden test response", stderr=b"hidden test exception"
        )
        with (
            mock.patch.object(verify.subprocess, "run", return_value=failure),
            self.assertRaisesRegex(RuntimeError, "^Auth workload benchmark failed$"),
        ):
            verify.run_workload_command("Auth", ["test"], timeout=2)
