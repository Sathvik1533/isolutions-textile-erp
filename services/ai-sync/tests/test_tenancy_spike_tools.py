"""Collect CX5's prototype tests in the existing Python CI workflow."""

import importlib.util
import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[3] / "infra/tenancy-spike"
_SPEC = importlib.util.spec_from_file_location("cx5_routing_tests", _ROOT / "test_routing.py")
if _SPEC is None or _SPEC.loader is None:
    raise RuntimeError("Could not load CX5 tests")
_MODULE = importlib.util.module_from_spec(_SPEC)
sys.path.insert(0, str(_ROOT))
try:
    _SPEC.loader.exec_module(_MODULE)
finally:
    sys.path.pop(0)
TestTenancySpike = _MODULE.RoutingTests
