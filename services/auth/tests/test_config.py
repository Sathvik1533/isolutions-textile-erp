import pytest

from authsvc.config import ConfigError, read_config

GOOD = {
    "APP_ENV": "local",
    "DATABASE_URL": "postgresql://erp_auth_app:change-me-local-only@postgres:5432/erp_local",
    "AUTH_SIGNING_KEY_FILE": "/run/secrets/auth_signing_key.pem",
    "AUTH_SIGNING_KID": "local-1",
    "SERVICE_TOKEN_FROM_AUTH": "change-me-local-only",
}
PROD = {
    **GOOD,
    "APP_ENV": "production",
    "DATABASE_URL": "postgresql://erp_auth_app:Real-Pw-9@db.internal:5432/erp",
    "SERVICE_TOKEN_FROM_AUTH": "Real-Service-Token-9",
}


def test_defaults_are_the_approved_lifetimes():
    cfg = read_config(GOOD)
    assert (cfg.access_lifetime_seconds, cfg.idle_timeout_seconds, cfg.absolute_lifetime_seconds) == (300, 900, 43200)
    assert cfg.database_url.drivername == "postgresql+psycopg"


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("AUTH_ACCESS_LIFETIME_SECONDS", "301"),  # D11/D13: 300 s is a ceiling, not a default
        ("AUTH_ACCESS_LIFETIME_SECONDS", "86400"),
        ("AUTH_ACCESS_LIFETIME_SECONDS", "59"),
        ("AUTH_SESSION_IDLE_TIMEOUT_SECONDS", "901"),  # 15-minute inactivity logout is mandatory
        ("AUTH_SESSION_ABSOLUTE_LIFETIME_SECONDS", "43201"),  # 12 h maximum
        ("AUTH_ACCESS_LIFETIME_SECONDS", "five"),
        ("AUTH_ACCESS_LIFETIME_SECONDS", "-1"),
    ],
)
def test_security_invariants_cannot_be_widened_by_configuration(name, value):
    with pytest.raises(ConfigError, match=name):
        read_config({**GOOD, name: value})


def test_tighter_values_inside_the_bounds_are_allowed():
    cfg = read_config({**GOOD, "AUTH_ACCESS_LIFETIME_SECONDS": "120", "AUTH_SESSION_IDLE_TIMEOUT_SECONDS": "600"})
    assert (cfg.access_lifetime_seconds, cfg.idle_timeout_seconds) == (120, 600)


def test_absolute_lifetime_can_never_be_shorter_than_the_longest_idle_timeout():
    # The floor of the absolute lifetime equals the idle ceiling, so "absolute < idle" is impossible by construction.
    with pytest.raises(ConfigError, match="AUTH_SESSION_ABSOLUTE_LIFETIME_SECONDS must be between 900"):
        read_config({**GOOD, "AUTH_SESSION_ABSOLUTE_LIFETIME_SECONDS": "899"})


@pytest.mark.parametrize(
    "name",
    ["DATABASE_URL", "AUTH_SIGNING_KEY_FILE", "AUTH_SIGNING_KID", "APP_ENV", "SERVICE_TOKEN_FROM_AUTH"],
)
def test_missing_required_value_fails_fast(name):
    with pytest.raises(ConfigError, match=name):
        read_config({k: v for k, v in GOOD.items() if k != name})


@pytest.mark.parametrize("key", ["DATABASE_URL", "AUTH_SIGNING_KID", "SERVICE_TOKEN_FROM_AUTH"])
def test_placeholder_refused_in_production(key):
    env = dict(PROD)
    env[key] = "change-me-local-only" if key != "DATABASE_URL" else GOOD["DATABASE_URL"]
    with pytest.raises(ConfigError, match="placeholder"):
        read_config(env)


@pytest.mark.parametrize("kid", ["has space", "a" * 65, "semi;colon", "slash/kid"])
def test_unsafe_kid_refused(kid):
    with pytest.raises(ConfigError, match="AUTH_SIGNING_KID"):
        read_config({**GOOD, "AUTH_SIGNING_KID": kid})


@pytest.mark.parametrize("url", ["mysql://u:p@h/db", "postgresql://u@h/db", "postgresql://h/db", "not a url"])
def test_bad_database_url_refused(url):
    with pytest.raises(ConfigError, match="DATABASE_URL"):
        read_config({**GOOD, "DATABASE_URL": url})


def test_error_messages_never_contain_secret_values():
    with pytest.raises(ConfigError) as exc:
        read_config({**PROD, "DATABASE_URL": "postgresql://u:change-me-but-secret@h/db"})
    assert "change-me-but-secret" not in str(exc.value)


def test_production_with_real_looking_values_loads():
    assert read_config(PROD).app_env == "production"
