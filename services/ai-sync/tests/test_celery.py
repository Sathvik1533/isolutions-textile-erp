import logging
import logging.config
from datetime import UTC
from types import SimpleNamespace
from unittest import mock

import pytest
from celery.exceptions import Retry
from celery.utils.time import get_exponential_backoff_interval

from aisync import celery_app, tasks
from aisync.config import (
    VISIBILITY_TIMEOUT_DEFAULT,
    VISIBILITY_TIMEOUT_PROD_MIN,
    read_config,
)
from aisync.idempotency import require_idempotency_key
from aisync.jsonlog import logging_config, request_id_var

CFG = read_config(
    {
        "APP_ENV": "ci",
        "VALKEY_BROKER_URL": "redis://:change-me-test@127.0.0.1:1/0",
        "DATABASE_URL": "postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test",
    }
)


@pytest.fixture
def app():
    app = celery_app.make_celery(CFG)
    app.set_current()
    return app


def test_reliability_and_safety_settings(app):
    c = app.conf
    assert c.task_serializer == "json" and list(c.accept_content) == ["json"] and c.result_serializer == "json"
    assert c.task_acks_late is True and c.task_reject_on_worker_lost is True and c.worker_prefetch_multiplier == 1
    assert c.task_ignore_result is True and not c.result_backend  # prompts and answers are never stored in the broker
    assert c.task_default_queue == "isolutions.aisync" and c.worker_max_tasks_per_child == 100
    assert c.worker_hijack_root_logger is False and c.broker_connection_retry_on_startup is True
    assert c.broker_transport_options["socket_connect_timeout"] <= 3


def test_visibility_timeout_exceeds_the_longest_unacknowledged_period(app):
    # Redis-type brokers redeliver after visibility_timeout. A shorter value makes a healthy long task run twice.
    longest = app.conf.task_time_limit + celery_app.RETRY_BACKOFF_MAX_SECONDS
    assert app.conf.broker_transport_options["visibility_timeout"] == VISIBILITY_TIMEOUT_DEFAULT
    assert app.conf.broker_transport_options["visibility_timeout"] > longest
    assert app.conf.task_soft_time_limit < app.conf.task_time_limit


def test_the_production_floor_covers_the_longest_legitimate_unacknowledged_period():
    # config.py cannot import celery_app (it would be circular), so this test ties the two together.
    assert VISIBILITY_TIMEOUT_PROD_MIN > celery_app.HARD_TIME_LIMIT_SECONDS + celery_app.RETRY_BACKOFF_MAX_SECONDS


def test_crash_recovery_sweep_runs_every_ten_seconds_not_every_hundred(app):
    opts = app.conf.broker_transport_options
    assert opts["unacked_restore_interval"] == celery_app.RESTORE_SWEEP_INTERVAL_SECONDS == 10
    assert opts["unacked_restore_throttle"] == 1  # the library default (10) would delay recovery by about 100 s


def test_a_configured_visibility_timeout_reaches_the_broker_options():
    env = {
        "APP_ENV": "ci",
        "VALKEY_BROKER_URL": "redis://:change-me-test@127.0.0.1:1/0",
        "DATABASE_URL": "postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test",
        "AISYNC_VISIBILITY_TIMEOUT_SECONDS": "45",
    }
    assert celery_app.make_celery(read_config(env)).conf.broker_transport_options["visibility_timeout"] == 45


def test_broker_url_is_not_exposed_through_task_or_log_defaults(app):
    assert "change-me-test" not in repr(CFG)


@pytest.mark.parametrize(
    "key", ["", "short", "x" * 129, "has space in it......", "semi;colon;;;;;;;;;", None, 12345678901234567]
)
def test_bad_idempotency_keys_are_refused(key):
    with pytest.raises(ValueError, match="idempotency_key"):
        require_idempotency_key(key)


def test_good_idempotency_key_is_accepted():
    assert require_idempotency_key("order-7f3a9c1e:post_stock") == "order-7f3a9c1e:post_stock"


def test_mock_ai_task_validates_its_key_and_is_not_retried_on_bad_input(app):
    app.conf.task_always_eager = True
    app.conf.task_eager_propagates = True
    with mock.patch("aisync.tasks.require_idempotency_key", wraps=require_idempotency_key) as check:
        with pytest.raises(ValueError, match="idempotency_key"):
            tasks.mock_ai.apply(kwargs={"idempotency_key": "short", "text": "x", "tenant_id": "tenant-a"}).get()
        check.assert_called_once_with("short")  # ValueError is not in autoretry_for: exactly one attempt
        with mock.patch("aisync.tasks.claim_and_record_effect", return_value=True) as claim:
            with mock.patch.dict(
                "os.environ",
                {
                    "APP_ENV": "ci",
                    "VALKEY_BROKER_URL": "redis://:change-me-test@127.0.0.1:1/0",
                    "DATABASE_URL": "postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test",
                },
            ):
                assert (
                    tasks.mock_ai.apply(
                        kwargs={"idempotency_key": "stock-adjust-0001-abc", "text": "x", "tenant_id": "tenant-a"}
                    ).get()
                    is True
                )
            claim.assert_called_once()


def test_mock_ai_raises_transient_error_when_fail_times_not_reached(app):
    app.conf.task_always_eager = True
    app.conf.task_eager_propagates = True
    with mock.patch("aisync.tasks.claim_and_record_effect") as claim:
        with pytest.raises((tasks.TransientError, Retry)):
            tasks.mock_ai.apply(
                kwargs={
                    "idempotency_key": "stock-adjust-0001-abc",
                    "text": "x",
                    "tenant_id": "tenant-a",
                    "fail_times": 1,
                }
            ).get()
        claim.assert_not_called()


def _flaky_task(app, error: type[Exception]):
    app.conf.task_always_eager = True
    app.conf.task_eager_propagates = True

    @app.task(name=f"test.raises_{error.__name__}", **tasks.RETRY_POLICY)
    def flaky() -> None:
        raise error

    return flaky


def test_transient_errors_are_retried_with_a_capped_jittered_countdown(app):
    # Celery's eager mode raises one Retry and stops, so it cannot show "retry until exhausted".
    # That needs a real worker and broker: slice 7 (CI). Here we prove the arguments our policy hands to retry().
    flaky = _flaky_task(app, tasks.TransientError)
    with mock.patch.object(flaky, "retry", side_effect=Retry()) as retry, pytest.raises(Retry):
        flaky.apply().get()
    kwargs = retry.call_args.kwargs
    assert isinstance(kwargs["exc"], tasks.TransientError)
    assert flaky.max_retries == celery_app.MAX_RETRIES  # the retry budget lives on the task itself
    assert 0 <= kwargs["countdown"] <= celery_app.RETRY_BACKOFF_MAX_SECONDS


def test_non_transient_errors_are_never_retried(app):
    flaky = _flaky_task(app, KeyError)
    with mock.patch.object(flaky, "retry") as retry, pytest.raises(KeyError):
        flaky.apply().get()
    retry.assert_not_called()


def test_backoff_doubles_up_to_the_cap_and_jitter_stays_inside_it():
    p = tasks.RETRY_POLICY
    plain = [get_exponential_backoff_interval(p["retry_backoff"], n, p["retry_backoff_max"], False) for n in range(10)]
    assert plain[:4] == [2, 4, 8, 16] and max(plain) == celery_app.RETRY_BACKOFF_MAX_SECONDS
    jittered = {
        get_exponential_backoff_interval(p["retry_backoff"], 5, p["retry_backoff_max"], True) for _ in range(200)
    }
    assert len(jittered) > 1 and all(0 <= x <= 64 for x in jittered)  # random inside [0, 2*2**5]: retries spread out


def test_retry_policy_has_exponential_backoff_with_jitter_and_a_cap():
    p = tasks.RETRY_POLICY
    assert p["retry_backoff"] and p["retry_jitter"] is True
    assert p["retry_backoff_max"] == celery_app.RETRY_BACKOFF_MAX_SECONDS and p["max_retries"] == celery_app.MAX_RETRIES
    assert p["autoretry_for"] == (tasks.TransientError,)  # only transient errors are retried


@pytest.fixture
def quiet_celery_loggers():
    yield
    for name in ("celery.app.trace", "celery.worker.strategy"):
        logging.getLogger(name).setLevel(logging.NOTSET)


def test_celery_lines_that_print_arguments_and_results_are_switched_off(quiet_celery_loggers):
    logging.config.dictConfig(logging_config("INFO"))
    for name in ("celery.app.trace", "celery.worker.strategy"):
        assert not logging.getLogger(name).isEnabledFor(logging.ERROR)


def test_task_log_lines_carry_request_id_and_never_arguments(caplog):
    task = SimpleNamespace(name="aisync.mock_ai", request=SimpleNamespace(request_id="abcd1234efgh5678"))
    with caplog.at_level(logging.INFO, logger="aisync.task"):
        tasks._on_start(task_id="t-1", task=task)
        assert request_id_var.get() == "abcd1234efgh5678"
        tasks._on_failure(task_id="t-1", exception=ValueError("customer prompt text"), sender=task)
        tasks._on_finish(task_id="t-1", task=task, state="FAILURE")
    assert request_id_var.get() == "-"  # context restored after the task
    lines = [vars(r) for r in caplog.records if r.name == "aisync.task"]
    assert [x["msg"] for x in lines] == ["task started", "task failed", "task finished"]
    assert lines[1]["error"] == "ValueError" and "customer prompt text" not in str(lines)


CI_ENV = {
    "APP_ENV": "ci",
    "VALKEY_BROKER_URL": "redis://:change-me-test@127.0.0.1:1/0",
    "DATABASE_URL": "postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test",
}
PROD_ENV = {
    "APP_ENV": "production",
    "VALKEY_BROKER_URL": "redis://:Real-Pw-9@127.0.0.1:1/0",
    "DATABASE_URL": "postgresql://aisync_app:Real-Pw-9@127.0.0.1:1/erp_test",
}
KEY = "stock-adjust-0001-abc"


def test_tenant_id_is_required_with_no_default_tenant(app):
    # Review finding 1: callers that forgot tenant_id used to share a "default" tenant and suppressed each other.
    app.conf.task_always_eager = True
    app.conf.task_eager_propagates = True
    with pytest.raises(TypeError, match="tenant_id"):
        tasks.mock_ai(KEY, "x")  # called directly: Python refuses the missing argument
    with pytest.raises(TypeError):
        tasks.mock_ai.delay(KEY, "x")  # Celery checks the signature when the task is queued, before any broker I/O


def test_test_only_knobs_are_refused_outside_local_and_ci(app):
    app.conf.task_always_eager = True
    app.conf.task_eager_propagates = True
    with mock.patch.dict("os.environ", PROD_ENV), mock.patch("aisync.tasks.claim_and_record_effect") as claim:
        for knob in ({"fail_times": 1}, {"sleep_seconds": 1.0}):
            with pytest.raises(ValueError, match="test-only"):
                tasks.mock_ai.apply(kwargs={"idempotency_key": KEY, "text": "x", "tenant_id": "tenant-a", **knob}).get()
        claim.assert_not_called()
        # the same call without knobs still works in production
        claim.return_value = True
        assert tasks.mock_ai.apply(kwargs={"idempotency_key": KEY, "text": "x", "tenant_id": "tenant-a"}).get() is True


def test_test_only_knobs_still_work_in_ci(app):
    app.conf.task_always_eager = True
    app.conf.task_eager_propagates = True
    with mock.patch.dict("os.environ", CI_ENV), mock.patch("aisync.tasks.claim_and_record_effect") as claim:
        with pytest.raises((tasks.TransientError, Retry)):
            tasks.mock_ai.apply(
                kwargs={"idempotency_key": KEY, "text": "x", "tenant_id": "tenant-a", "fail_times": 1}
            ).get()
        claim.assert_not_called()


# ---------------------------------------------------------------- T13d: scheduled sync (docs/briefs/T13D.md rows 8, 9)
ENV = {
    "APP_ENV": "ci",
    "VALKEY_BROKER_URL": "redis://:change-me-test@127.0.0.1:1/0",
    "DATABASE_URL": "postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test",
}


def test_beat_schedule_and_worker_args(app):
    from aisync.__main__ import worker_args

    entry = app.conf.beat_schedule["aisync.sync_due"]
    assert entry == {"task": "aisync.sync_due", "schedule": 30.0, "options": {"expires": 30}}
    args = worker_args(CFG, app.conf.task_default_queue)
    assert args[0] == "worker" and "--beat" in args
    assert "--schedule=/tmp/aisync-beat-schedule" in args  # the only writable path in the read-only container
    assert f"--queues={app.conf.task_default_queue}" in args and "--concurrency=1" in args


@pytest.mark.parametrize(("value", "expected"), [(None, 30), ("5", 5), ("3600", 3600)])
def test_sync_interval_bounds(value, expected):
    env = dict(ENV) if value is None else {**ENV, "AISYNC_SYNC_INTERVAL_SECONDS": value}
    cfg = read_config(env)
    assert cfg.sync_interval_seconds == expected
    entry = celery_app.make_celery(cfg).conf.beat_schedule["aisync.sync_due"]
    assert (entry["schedule"], entry["options"]["expires"]) == (float(expected), expected)


@pytest.mark.parametrize("value", ["4", "3601", "soon", "-30"])
def test_sync_interval_out_of_bounds_is_refused(value):
    from aisync.config import ConfigError

    with pytest.raises(ConfigError, match="AISYNC_SYNC_INTERVAL_SECONDS"):
        read_config({**ENV, "AISYNC_SYNC_INTERVAL_SECONDS": value})


def test_sync_due_fans_out(app, monkeypatch):
    from aisync.sync import schedule

    for k, v in {**ENV, "AISYNC_SYNC_INTERVAL_SECONDS": "45"}.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setattr(
        schedule, "due_tenants", lambda url: ["tenant-a", "tenant-b"] if url == ENV["DATABASE_URL"] else []
    )
    sent = []
    monkeypatch.setattr(tasks.sync_tenant, "apply_async", lambda args, **kw: sent.append((args, kw)))
    assert tasks.sync_due() == 2
    assert sent == [(("tenant-a",), {"expires": 45}), (("tenant-b",), {"expires": 45})]


def test_alerts_are_scheduled_and_evaluate_the_configured_database(app, monkeypatch):
    from aisync.sync import alerts

    entry = app.conf.beat_schedule["aisync.alerts"]
    assert entry == {"task": "aisync.alerts", "schedule": 30.0, "options": {"expires": 30}}
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    seen: list[tuple[str, object]] = []
    monkeypatch.setattr(alerts, "evaluate", lambda url, *, now: seen.append((url, now.tzinfo)))
    tasks.check_alerts()
    assert seen == [(ENV["DATABASE_URL"], UTC)]


def test_sync_tenant_uses_live_registry(app, monkeypatch):
    from aisync.sync import schedule

    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    seen: dict[str, object] = {}

    def fake(url, tenant_id, registry):
        seen.update(url=url, tenant=tenant_id, mappers=dict(registry._mappers))
        return schedule.Run(tenant_id, "blocked", error="no mapping")

    monkeypatch.setattr(schedule, "run_tenant", fake)
    assert tasks.sync_tenant("tenant-a") == "blocked"
    assert seen == {"url": ENV["DATABASE_URL"], "tenant": "tenant-a", "mappers": {}}  # empty until T13b
    with pytest.raises(ValueError):
        tasks.sync_tenant("")  # no default tenant (DECISIONS #43)
