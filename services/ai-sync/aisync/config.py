"""Environment loading that fails fast. Same contract as services/core and services/auth, written separately.

This service holds NO signing key and NO session access: it reads only the broker Valkey instance.
Live AI providers are refused in T01 (needs approval, consent and cost caps, DECISIONS/PRD); mock mode only.
Error messages name the variable and never its value.
"""

from collections.abc import Mapping
from dataclasses import dataclass, field
from urllib.parse import unquote, urlsplit

LOCAL_ENVS = frozenset({"local", "ci"})
APP_ENVS = LOCAL_ENVS | {"staging", "production"}
LOG_LEVELS = frozenset({"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"})
PLACEHOLDER_PREFIX = "change-me"
AI_MODES = frozenset({"mock"})  # "live" arrives with its own approved task
SPEND_CAP_INR = (0, 0, 1_000_000)  # (default, min, max); 0 = no AI spend allowed
WORKER_CONCURRENCY = (
    1,
    1,
    4,
)  # one process by default: the whole stack shares a 4 GB budget


# How long a crashed worker's task waits before the broker hands it to another worker (default 600 s, about 10 minutes).
# The floor outside local/ci must exceed the longest legitimate unacknowledged period: hard task limit 90 s plus the
# longest retry delay 300 s, plus a margin. Lower than that and a healthy long task is redelivered and runs twice.
# tests/test_celery.py asserts the floor against the real constants. local and ci may go lower so tests run fast.
VISIBILITY_TIMEOUT_PROD_MIN = 420
VISIBILITY_TIMEOUT_LOCAL_MIN = 15
VISIBILITY_TIMEOUT_MAX = 3600
VISIBILITY_TIMEOUT_DEFAULT = 600
SYNC_INTERVAL = (30, 5, 3600)  # (default, min, max) seconds between scheduled sync ticks (T13d)


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Config:
    app_env: str
    log_level: str
    broker_url: str = field(repr=False)  # contains the broker password: never printed
    database_url: str = field(repr=False)  # contains the DB password: never printed
    ai_provider_mode: str
    ai_spend_cap_inr: int
    worker_concurrency: int
    visibility_timeout_seconds: int
    sync_interval_seconds: int


def _bounded_int(environ: Mapping[str, str], name: str, bounds: tuple[int, int, int]) -> int:
    default, low, high = bounds
    raw = environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        raise ConfigError(f"{name} must be a whole number") from None
    if not low <= value <= high:
        raise ConfigError(f"{name} must be between {low} and {high}")
    return value


def _broker_url(environ: Mapping[str, str], app_env: str) -> str:
    raw = environ.get("VALKEY_BROKER_URL", "").strip()
    if not raw:
        raise ConfigError("VALKEY_BROKER_URL is required and was missing or empty")
    try:
        parts = urlsplit(raw)
        _ = parts.port  # raises ValueError on a bad port
    except ValueError:
        raise ConfigError("VALKEY_BROKER_URL is not a valid URL") from None
    if parts.scheme not in {"redis", "rediss"} or not parts.hostname:
        raise ConfigError("VALKEY_BROKER_URL must look like redis://:password@host:port/0")
    password = unquote(parts.password or "")
    if not password:
        raise ConfigError("VALKEY_BROKER_URL must include a password")
    if password.startswith(PLACEHOLDER_PREFIX) and app_env not in LOCAL_ENVS:
        raise ConfigError(f"VALKEY_BROKER_URL still holds a template placeholder, which {app_env} refuses")
    return raw


def _database_url(environ: Mapping[str, str], app_env: str) -> str:
    raw = environ.get("DATABASE_URL", "").strip()
    if not raw:
        raise ConfigError("DATABASE_URL is required and was missing or empty")
    try:
        parts = urlsplit(raw)
        _ = parts.port
    except ValueError:
        raise ConfigError("DATABASE_URL is not a valid URL") from None
    name = parts.path.lstrip("/")
    if parts.scheme not in {"postgres", "postgresql"} or not (parts.hostname and parts.username and name):
        raise ConfigError("DATABASE_URL must look like postgresql://user:password@host:port/dbname")
    password = unquote(parts.password or "")
    if not password:
        raise ConfigError("DATABASE_URL must include a password")
    if password.startswith(PLACEHOLDER_PREFIX) and app_env not in LOCAL_ENVS:
        raise ConfigError(f"DATABASE_URL still holds a template placeholder, which {app_env} refuses")
    return raw


def read_config(environ: Mapping[str, str]) -> Config:
    app_env = environ.get("APP_ENV", "").strip()
    if app_env not in APP_ENVS:
        raise ConfigError(f"APP_ENV must be one of {sorted(APP_ENVS)}")
    log_level = environ.get("LOG_LEVEL", "INFO").strip().upper()
    if log_level not in LOG_LEVELS:
        raise ConfigError(f"LOG_LEVEL must be one of {sorted(LOG_LEVELS)}")
    mode = environ.get("AI_PROVIDER_MODE", "mock").strip().lower()
    if mode not in AI_MODES:
        raise ConfigError("AI_PROVIDER_MODE must be 'mock' (live providers are not enabled in T01)")
    return Config(
        app_env=app_env,
        log_level=log_level,
        broker_url=_broker_url(environ, app_env),
        database_url=_database_url(environ, app_env),
        ai_provider_mode=mode,
        ai_spend_cap_inr=_bounded_int(environ, "AI_MONTHLY_SPEND_CAP_INR", SPEND_CAP_INR),
        worker_concurrency=_bounded_int(environ, "AISYNC_WORKER_CONCURRENCY", WORKER_CONCURRENCY),
        visibility_timeout_seconds=_bounded_int(
            environ,
            "AISYNC_VISIBILITY_TIMEOUT_SECONDS",
            (
                VISIBILITY_TIMEOUT_DEFAULT,
                VISIBILITY_TIMEOUT_LOCAL_MIN if app_env in LOCAL_ENVS else VISIBILITY_TIMEOUT_PROD_MIN,
                VISIBILITY_TIMEOUT_MAX,
            ),
        ),
        sync_interval_seconds=_bounded_int(environ, "AISYNC_SYNC_INTERVAL_SECONDS", SYNC_INTERVAL),
    )
