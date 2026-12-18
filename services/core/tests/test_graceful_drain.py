"""Graceful shutdown drain tests for core under real Gunicorn (WSGI)."""

import http.client
import json
import os
import signal
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[1]

TEST_WSGI_APP = """
import json
import time
from pathlib import Path

MARKER = Path({marker!r})


def application(environ, start_response):
    path = environ.get("PATH_INFO", "/")
    if path == "/healthz":
        body = json.dumps({{"status": "ok"}}).encode("utf-8")
        start_response("200 OK", [("Content-Type", "application/json"), ("Content-Length", str(len(body)))])
        return [body]
    if path == "/slow":
        MARKER.write_text("entered", encoding="utf-8")
        time.sleep(0.5)
        body = json.dumps({{"status": "drained"}}).encode("utf-8")
        start_response("200 OK", [("Content-Type", "application/json"), ("Content-Length", str(len(body)))])
        return [body]
    body = b'{{"status": "not_found"}}'
    start_response("404 Not Found", [("Content-Type", "application/json"), ("Content-Length", str(len(body)))])
    return [body]
"""


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _start_gunicorn(tmp_path: Path, port: int, marker: Path) -> subprocess.Popen[str]:
    (tmp_path / "drain_app.py").write_text(TEST_WSGI_APP.format(marker=str(marker)), encoding="utf-8")
    env = os.environ.copy()
    env["PYTHONPATH"] = f"{tmp_path}{os.pathsep}{SERVICE_ROOT}"
    cmd = [
        sys.executable,
        "-m",
        "gunicorn",
        "-c",
        "gunicorn.conf.py",
        "--bind",
        f"127.0.0.1:{port}",
        "--workers",
        "1",
    ]
    if not Path("/dev/shm").is_dir():  # noqa: S108  use Linux /dev/shm from gunicorn.conf.py when present
        cmd.extend(["--worker-tmp-dir", str(tmp_path)])
    cmd.append("drain_app:application")
    return subprocess.Popen(  # noqa: S603  fixed test-only WSGI app under gunicorn
        cmd,
        cwd=str(SERVICE_ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )


def _wait_healthy(port: int, proc: subprocess.Popen[str]) -> None:
    deadline = time.monotonic() + 10.0
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            _, stderr = proc.communicate(timeout=2)
            raise AssertionError(f"gunicorn exited prematurely ({proc.returncode}): {stderr}")
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=1.0)
            try:
                conn.request("GET", "/healthz")
                resp = conn.getresponse()
                resp.read()
                if resp.status == 200:
                    return
            finally:
                conn.close()
        except OSError:
            time.sleep(0.05)
    raise AssertionError("Timed out waiting for gunicorn /healthz == 200")


def _cleanup_proc(proc: subprocess.Popen[str]) -> None:
    if proc.poll() is None:
        proc.kill()
        proc.wait(timeout=5)


def test_sigterm_drains_inflight_request_and_refuses_new_connection(tmp_path: Path) -> None:
    port = _free_port()
    marker = tmp_path / "entered.flag"
    proc = _start_gunicorn(tmp_path, port, marker)
    try:
        _wait_healthy(port, proc)

        result: dict[str, object] = {}

        def _send_slow() -> None:
            try:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10.0)
                try:
                    conn.request("GET", "/slow")
                    resp = conn.getresponse()
                    result["status"] = resp.status
                    result["body"] = json.loads(resp.read().decode("utf-8"))
                finally:
                    conn.close()
            except Exception as exc:  # noqa: BLE001
                result["error"] = exc

        thread = threading.Thread(target=_send_slow, daemon=True)
        thread.start()

        deadline = time.monotonic() + 5.0
        while not marker.exists():
            if time.monotonic() >= deadline:
                raise AssertionError("In-flight /slow request never entered handler")
            time.sleep(0.01)

        proc.send_signal(signal.SIGTERM)

        # Negative test: after SIGTERM takes effect (while /slow is still in-flight),
        # a new connection must be refused/closed, not served 200 and not allowed to hang.
        time.sleep(0.2)
        second_rejected = False
        try:
            conn2 = http.client.HTTPConnection("127.0.0.1", port, timeout=1.5)
            try:
                conn2.request("GET", "/healthz")
                resp2 = conn2.getresponse()
                resp2.read()
                raise AssertionError(f"Post-SIGTERM connection unexpectedly served HTTP {resp2.status}")
            finally:
                conn2.close()
        except TimeoutError as exc:
            raise AssertionError("Post-SIGTERM connection hung until timeout instead of being refused/closed") from exc
        except (OSError, http.client.HTTPException):
            second_rejected = True

        assert second_rejected

        thread.join(timeout=10.0)
        assert not thread.is_alive(), "In-flight request thread did not finish"
        assert "error" not in result, f"In-flight request failed: {result.get('error')!r}"
        assert result.get("status") == 200
        assert result.get("body") == {"status": "drained"}

        exit_code = proc.wait(timeout=10.0)
        assert exit_code == 0
    finally:
        _cleanup_proc(proc)
