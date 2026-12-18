"""Environment loading that fails fast. Same contract as services/core, written separately (no cross-service imports).

A missing or empty required value stops the process. "change-me" placeholders are accepted only in local and ci.
Security invariants are hard bounds that configuration cannot widen (DECISIONS #42, D11/D13):
access tokens live at most 300 s, idle logout is at most 15 minutes, a session lasts at most 12 hours.
Error messages name the variable and the allowed range, never the value.
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import urlsplit

from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

LOCAL_ENVS = frozenset({"local", "ci"})
APP_ENVS = LOCAL_ENVS | {"staging", "production"}
LOG_LEVELS = frozenset({"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"})
PLACEHOLDER_PREFIX = "change-me"
KID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

# Security invariants: (default, minimum, maximum). Code, not configuration, owns these ceilings.
ACCESS_LIFETIME = (300, 60, 300)
IDLE_TIMEOUT = (900, 60, 900)
ABSOLUTE_LIFETIME = (43200, 900, 43200)  # its floor equals the idle ceiling, so absolute >= idle always holds


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Config:
    app_env: str
    log_level: str
    database_url: URL
    access_lifetime_seconds: int
    idle_timeout_seconds: int
    absolute_lifetime_seconds: int
    signing_key_file: str
    signing_kid: str
    service_token_from_auth: str
    core_base_url: str

    @property
    def is_local(self) -> bool:
        return self.app_env in LOCAL_ENVS


def _require(environ: Mapping[str, str], name: str, app_env: str) -> str:
    value = environ.get(name, "").strip()
    if not value:
        raise ConfigError(f"{name} is required and was missing or empty")
    if value.startswith(PLACEHOLDER_PREFIX) and app_env not in LOCAL_ENVS:
        raise ConfigError(f"{name} still holds a template placeholder, which {app_env} refuses")
    return value


def _bounded_int(environ: Mapping[str, str], name: str, bounds: tuple[int, int, int]) -> int:
    default, low, high = bounds
    raw = environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        raise ConfigError(f"{name} must be a whole number of seconds") from None
    if not low <= value <= high:
        raise ConfigError(f"{name} must be between {low} and {high} seconds")
    return value


def _database_url(raw: str, app_env: str) -> URL:
    try:
        url = make_url(raw)
    except ArgumentError:
        raise ConfigError("DATABASE_URL is not a valid database URL") from None
    if url.get_backend_name() != "postgresql" or not (url.host and url.username and url.database):
        raise ConfigError("DATABASE_URL must look like postgresql://user:password@host:port/dbname")
    if not url.password:
        raise ConfigError("DATABASE_URL must include a password")
    if str(url.password).startswith(PLACEHOLDER_PREFIX) and app_env not in LOCAL_ENVS:
        raise ConfigError(f"DATABASE_URL still holds a template placeholder, which {app_env} refuses")
    return url.set(drivername="postgresql+psycopg")  # psycopg 3, async-capable


def _core_base_url(raw: str) -> str:
    value = (raw or "http://core:8000").strip().rstrip("/")
    parts = urlsplit(value)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        raise ConfigError("CORE_BASE_URL must be an http:// or https:// URL with a hostname")
    return value


def read_config(environ: Mapping[str, str]) -> Config:
    app_env = environ.get("APP_ENV", "").strip()
    if app_env not in APP_ENVS:
        raise ConfigError(f"APP_ENV must be one of {sorted(APP_ENVS)}")
    log_level = environ.get("LOG_LEVEL", "INFO").strip().upper()
    if log_level not in LOG_LEVELS:
        raise ConfigError(f"LOG_LEVEL must be one of {sorted(LOG_LEVELS)}")
    kid = _require(environ, "AUTH_SIGNING_KID", app_env)
    if not KID_PATTERN.match(kid):
        raise ConfigError("AUTH_SIGNING_KID must be 1-64 characters of letters, digits, dot, dash or underscore")
    return Config(
        app_env=app_env,
        log_level=log_level,
        database_url=_database_url(_require(environ, "DATABASE_URL", app_env), app_env),
        access_lifetime_seconds=_bounded_int(environ, "AUTH_ACCESS_LIFETIME_SECONDS", ACCESS_LIFETIME),
        idle_timeout_seconds=_bounded_int(environ, "AUTH_SESSION_IDLE_TIMEOUT_SECONDS", IDLE_TIMEOUT),
        absolute_lifetime_seconds=_bounded_int(environ, "AUTH_SESSION_ABSOLUTE_LIFETIME_SECONDS", ABSOLUTE_LIFETIME),
        signing_key_file=_require(environ, "AUTH_SIGNING_KEY_FILE", app_env),
        signing_kid=kid,
        service_token_from_auth=_require(environ, "SERVICE_TOKEN_FROM_AUTH", app_env),
        core_base_url=_core_base_url(environ.get("CORE_BASE_URL", "")),
    )
