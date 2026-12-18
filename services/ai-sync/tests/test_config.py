import pytest

from aisync.config import ConfigError, read_config

GOOD = {
    "APP_ENV": "local",
    "VALKEY_BROKER_URL": "redis://:change-me-local-only@valkey-broker:6379/0",
    "DATABASE_URL": "postgresql://aisync_app:change-me-local-only@postgres:5432/erp_local",
}
PROD = {
    "APP_ENV": "production",
    "VALKEY_BROKER_URL": "redis://:Real-Pw-9@valkey-broker:6379/0",
    "DATABASE_URL": "postgresql://aisync_app:Real-Db-Pw-9@postgres:5432/erp",
}


def test_defaults_are_mock_mode_zero_spend_one_worker():
    cfg = read_config(GOOD)
    assert (cfg.ai_provider_mode, cfg.ai_spend_cap_inr, cfg.worker_concurrency) == ("mock", 0, 1)


def test_live_provider_mode_is_refused_in_t01():
    with pytest.raises(ConfigError, match="AI_PROVIDER_MODE"):
        read_config({**GOOD, "AI_PROVIDER_MODE": "live"})


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("AISYNC_WORKER_CONCURRENCY", "0"),
        ("AISYNC_WORKER_CONCURRENCY", "5"),
        ("AISYNC_WORKER_CONCURRENCY", "many"),
        ("AI_MONTHLY_SPEND_CAP_INR", "-1"),
        ("AI_MONTHLY_SPEND_CAP_INR", "1000001"),
    ],
)
def test_bounded_values_cannot_be_widened(name, value):
    with pytest.raises(ConfigError, match=name):
        read_config({**GOOD, name: value})


@pytest.mark.parametrize("name", ["VALKEY_BROKER_URL", "DATABASE_URL", "APP_ENV"])
def test_missing_required_value_fails_fast(name):
    with pytest.raises(ConfigError, match=name):
        read_config({k: v for k, v in GOOD.items() if k != name})


@pytest.mark.parametrize(
    "url",
    ["http://:pw@h:6379/0", "redis://h:6379/0", "redis://:@h:6379/0", "redis:///0", "redis://:pw@h:notaport/0", "x"],
)
def test_bad_broker_url_refused(url):
    with pytest.raises(ConfigError, match="VALKEY_BROKER_URL"):
        read_config({**GOOD, "VALKEY_BROKER_URL": url})


@pytest.mark.parametrize("url", ["mysql://u:p@h/db", "postgresql://h/db", "postgresql://u@h/db", "postgresql://u:p@h"])
def test_bad_database_url_refused(url):
    with pytest.raises(ConfigError, match="DATABASE_URL"):
        read_config({**GOOD, "DATABASE_URL": url})


def test_placeholder_refused_in_production_allowed_in_ci():
    with pytest.raises(ConfigError, match="placeholder"):
        read_config({**GOOD, "APP_ENV": "production"})
    with pytest.raises(ConfigError, match="placeholder"):
        read_config({**PROD, "DATABASE_URL": GOOD["DATABASE_URL"]})
    assert read_config({**GOOD, "APP_ENV": "ci"}).app_env == "ci"
    assert read_config(PROD).app_env == "production"


def test_secrets_never_appear_in_errors_or_repr():
    cfg = read_config(PROD)
    assert "Real-Pw-9" not in repr(cfg) and "Real-Pw-9" not in str(cfg)
    with pytest.raises(ConfigError) as exc:
        read_config({**PROD, "VALKEY_BROKER_URL": "redis://:change-me-but-secret@h:6379/0"})
    assert "change-me-but-secret" not in str(exc.value)


@pytest.mark.parametrize("value", ["419", "100", "20", "3601", "abc", "-5"])
def test_production_visibility_timeout_cannot_be_lowered_below_the_safe_floor(value):
    with pytest.raises(ConfigError, match="AISYNC_VISIBILITY_TIMEOUT_SECONDS"):
        read_config({**PROD, "AISYNC_VISIBILITY_TIMEOUT_SECONDS": value})


def test_visibility_timeout_default_and_bounds():
    assert read_config(PROD).visibility_timeout_seconds == 600  # about 10 minutes to recover a crashed worker's task
    assert read_config({**PROD, "AISYNC_VISIBILITY_TIMEOUT_SECONDS": "420"}).visibility_timeout_seconds == 420
    ci = {**GOOD, "APP_ENV": "ci"}
    assert read_config({**ci, "AISYNC_VISIBILITY_TIMEOUT_SECONDS": "45"}).visibility_timeout_seconds == 45
    with pytest.raises(ConfigError, match="AISYNC_VISIBILITY_TIMEOUT_SECONDS"):
        read_config({**ci, "AISYNC_VISIBILITY_TIMEOUT_SECONDS": "14"})  # even ci has a floor
