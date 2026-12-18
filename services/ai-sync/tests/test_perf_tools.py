"""Run lane B's shared performance boundary tests in the existing Python CI job."""

import importlib.util
from pathlib import Path

_PATH = Path(__file__).resolve().parents[3] / "scripts/perf/test_baseline.py"
_SPEC = importlib.util.spec_from_file_location("perf_boundary_tests", _PATH)
if _SPEC is None or _SPEC.loader is None:
    raise RuntimeError("Performance boundary tests could not be loaded")
_MODULE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_MODULE)
TestPerformanceBoundary = _MODULE.BaselineBoundaryTests
