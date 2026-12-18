import pytest
from django.core.exceptions import ImproperlyConfigured

from core.config import read_config

GOOD = {
    "APP_ENV": "local",
    "DJANGO_SECRET_KEY": "change-me-local-only",
    "DJANGO_ALLOWED_HOSTS": "localhost, core",
    "DATABASE_URL": "postgresql://erp_core_app:change-me-local-only@postgres:5432/erp_local",
    "SERVICE_TOKEN_FROM_AUTH": "change-me-local-only",
}
PROD = {
    **GOOD,
    "APP_ENV": "production",
    "DJANGO_SECRET_KEY": "x" * 60,
    "DATABASE_URL": "postgresql://erp_core_app:s3cretvalue@db.internal:5432/erp",
    "SERVICE_TOKEN_FROM_AUTH": "s3cret-service-token-value",
    "SERVICE_TOKEN_FROM_CORE": "s3cret-core-to-auth-token-value",
    "AUTH_BASE_URL": "http://auth:8000",
}


def test_reads_good_config_and_bounds_database_waits():
    cfg = read_config(GOOD)
    assert cfg.allowed_hosts == ["localhost", "core"]
    assert cfg.auth_base_url == "http://auth:8000"
    assert cfg.service_token_from_core == GOOD["SERVICE_TOKEN_FROM_AUTH"]
    db = cfg.database
    assert (db["HOST"], db["PORT"], db["NAME"], db["USER"]) == ("postgres", "5432", "erp_local", "erp_core_app")
    assert db["OPTIONS"]["connect_timeout"] <= 3 and db["OPTIONS"]["pool"]["timeout"] <= 3
    assert db["CONN_MAX_AGE"] == 0


@pytest.mark.parametrize(
    "name",
    ["DJANGO_SECRET_KEY", "DJANGO_ALLOWED_HOSTS", "DATABASE_URL", "APP_ENV", "SERVICE_TOKEN_FROM_AUTH"],
)
def test_missing_required_value_fails_fast(name):
    env = {k: v for k, v in GOOD.items() if k != name}
    with pytest.raises(ImproperlyConfigured, match=name if name != "APP_ENV" else "APP_ENV"):
        read_config(env)


def test_empty_value_counts_as_missing():
    with pytest.raises(ImproperlyConfigured):
        read_config({**GOOD, "DJANGO_SECRET_KEY": "  "})


@pytest.mark.parametrize(
    "key",
    ["DJANGO_SECRET_KEY", "DATABASE_URL", "SERVICE_TOKEN_FROM_AUTH", "SERVICE_TOKEN_FROM_CORE"],
)
def test_placeholder_refused_outside_local_and_ci(key):
    env = dict(PROD)
    env[key] = "change-me-local-only" if key != "DATABASE_URL" else GOOD[key]
    with pytest.raises(ImproperlyConfigured, match="placeholder"):
        read_config(env)


def test_service_token_from_core_required_outside_local_and_ci():
    env = {k: v for k, v in PROD.items() if k != "SERVICE_TOKEN_FROM_CORE"}
    with pytest.raises(ImproperlyConfigured, match="SERVICE_TOKEN_FROM_CORE"):
        read_config(env)
    with pytest.raises(ImproperlyConfigured, match="SERVICE_TOKEN_FROM_CORE"):
        read_config({**PROD, "SERVICE_TOKEN_FROM_CORE": "   "})


def test_service_token_from_core_falls_back_in_local_and_ci():
    for app_env in ("local", "ci"):
        cfg = read_config({**GOOD, "APP_ENV": app_env})
        assert cfg.service_token_from_core == GOOD["SERVICE_TOKEN_FROM_AUTH"]
        custom = read_config({**GOOD, "APP_ENV": app_env, "SERVICE_TOKEN_FROM_CORE": "custom-core-tok"})
        assert custom.service_token_from_core == "custom-core-tok"


def test_placeholder_allowed_in_ci():
    assert read_config({**GOOD, "APP_ENV": "ci"}).app_env == "ci"


def test_production_config_with_real_looking_values_loads():
    assert read_config(PROD).app_env == "production"


@pytest.mark.parametrize("hosts", ["*", "localhost,*"])
def test_wildcard_host_refused(hosts):
    with pytest.raises(ImproperlyConfigured):
        read_config({**GOOD, "DJANGO_ALLOWED_HOSTS": hosts})


@pytest.mark.parametrize("url", ["mysql://u:p@h/db", "postgresql://h/db", "postgresql://u@h/db", "postgresql://u:p@h"])
def test_bad_database_url_refused(url):
    with pytest.raises(ImproperlyConfigured):
        read_config({**GOOD, "DATABASE_URL": url})


@pytest.mark.parametrize("url", ["ftp://auth:8000", "http:///nohost", "auth:8000"])
def test_bad_auth_base_url_refused(url):
    with pytest.raises(ImproperlyConfigured, match="AUTH_BASE_URL"):
        read_config({**GOOD, "AUTH_BASE_URL": url})


def test_auth_base_url_trailing_slash_stripped():
    cfg = read_config({**GOOD, "AUTH_BASE_URL": "http://auth:8000/"})
    assert cfg.auth_base_url == "http://auth:8000"


def test_error_messages_never_contain_secret_values():
    secret = "super-secret-value-123"
    with pytest.raises(ImproperlyConfigured) as exc:
        read_config({**PROD, "DATABASE_URL": f"postgresql://u:{secret}@h", "DJANGO_ALLOWED_HOSTS": "*"})
    assert secret not in str(exc.value)
    with pytest.raises(ImproperlyConfigured) as exc:
        read_config({**GOOD, "APP_ENV": "production", "SERVICE_TOKEN_FROM_CORE": "change-me-local-only"})
    assert "change-me-local-only" not in str(exc.value)


def test_bad_log_level_refused():
    with pytest.raises(ImproperlyConfigured):
        read_config({**GOOD, "LOG_LEVEL": "LOUD"})
