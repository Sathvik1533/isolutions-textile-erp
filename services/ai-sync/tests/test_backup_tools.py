"""Collect lane B's shared backup boundary controls in the existing Python CI job."""

import importlib.util
from pathlib import Path

_PATH = Path(__file__).resolve().parents[3] / "infra/backup/test_backup.py"
_SPEC = importlib.util.spec_from_file_location("backup_boundary_tests", _PATH)
if _SPEC is None or _SPEC.loader is None:
    raise RuntimeError("Backup boundary tests could not be loaded")
_MODULE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_MODULE)
TestBackupBoundary = _MODULE.ArchiveBoundaryTests
