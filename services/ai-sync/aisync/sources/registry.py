"""Pick the change source from configuration. Fails closed.

SYNC_SOURCE selects a registered source. Only registered names are accepted. Synthetic
data is refused outside local and CI environments, so generated data can never be served
as if it were real. When the real ERP source exists, it is added here as one builder.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping

from aisync.sources.base import ChangeSource

SOURCE_ENV = "SYNC_SOURCE"
DEFAULT_SOURCE = "synthetic"
LOCAL_ENVS = frozenset({"local", "ci"})


class SourceConfigError(RuntimeError):
    """Raised when the configured source is unknown or not allowed in this environment."""


def select_source(
    environ: Mapping[str, str],
    app_env: str,
    builders: Mapping[str, Callable[[], ChangeSource]],
) -> ChangeSource:
    # An unset variable means the default. An empty or padded value is refused, not guessed.
    raw = environ.get(SOURCE_ENV, DEFAULT_SOURCE)
    if raw != raw.strip() or raw not in builders:
        raise SourceConfigError(f"{SOURCE_ENV} must be one of {sorted(builders)}")
    if raw == "synthetic" and app_env not in LOCAL_ENVS:
        raise SourceConfigError(f"the synthetic source is refused in {app_env}")
    return builders[raw]()
