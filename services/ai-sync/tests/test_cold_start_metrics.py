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

    def test_expired_fixture_token_fails_without_sending_a_core_request(self):
        import io
        import sys

        source = mock.Mock()
        # The fixture token is intentionally too short to start a bounded /me request.
        source.DEFAULT_SYNTHETIC_USERS = {"clerk": ("fixture-only", "U", "site")}
        response = mock.MagicMock()
        response.__enter__.return_value.read.return_value = b'{"access":"fixture","expires_in":2}'
        with (
            mock.patch.dict(sys.modules, {"authsvc.verifier": source}),
            mock.patch.object(sys, "argv", ["-", "core"]),
            mock.patch.object(sys, "stdin", io.StringIO("go\n")),
            mock.patch.object(sys, "stdout", io.StringIO()) as stdout,
            mock.patch("time.sleep"),
            mock.patch("urllib.request.urlopen", return_value=response) as http,
            self.assertRaisesRegex(SystemExit, "^CX2B_TOKEN_EXPIRED$"),
        ):
            exec(compile(verify._AUTH_WORKLOAD, "cx2b-private-runner", "exec"), {})  # noqa: S102  Execute static owned fixture.
        self.assertEqual(stdout.getvalue(), "CX2B_READY\n")
        http.assert_called_once()

    def test_rate_limit_and_missing_seed_fail_with_fixed_status_only(self):
        import sys
        from email.message import Message
        from urllib.error import HTTPError

        source = mock.Mock()
        source.DEFAULT_SYNTHETIC_USERS = {"clerk": ("fixture-only", "U", "site")}
        for status in (401, 429):
            with (
                self.subTest(status=status),
                mock.patch.dict(sys.modules, {"authsvc.verifier": source}),
                mock.patch.object(sys, "argv", ["-", "auth"]),
                mock.patch("urllib.request.urlopen", side_effect=HTTPError("", status, "", Message(), None)),
                self.assertRaisesRegex(SystemExit, f"^CX2B_LOGIN_{status}$"),
            ):
                exec(compile(verify._AUTH_WORKLOAD, "cx2b-private-runner", "exec"), {})  # noqa: S102
