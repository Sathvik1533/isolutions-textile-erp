"""Celery application factory. Every setting here is a reliability or safety decision, explained on its line.

Verified against a real Valkey only in CI (slice 7 and 9); nothing here proves broker behaviour by itself.
"""

import logging.config

from celery import Celery
from celery.signals import setup_logging

from aisync.config import Config
from aisync.jsonlog import logging_config

QUEUE = "isolutions.aisync"
SOFT_TIME_LIMIT_SECONDS = 60  # the task gets SoftTimeLimitExceeded and can clean up
HARD_TIME_LIMIT_SECONDS = 90  # then the worker process is killed
RETRY_BACKOFF_MAX_SECONDS = 300
MAX_RETRIES = 5
# Redis-type brokers keep an unacknowledged message until visibility_timeout has passed AND a restore sweep runs.
# A killed worker's task therefore comes back after about visibility_timeout plus one sweep.
# Measured in the T01 review (18 Dec 2026): with a 20 s timeout and the throttle removed, a task killed by `kill -9`
# was redelivered after 30 s with exactly one effect. With the library default throttle (10 x 10 s) a sweep only
# scans about every 100 s. The timeout MUST exceed the longest a message can legitimately stay unacknowledged
# (see config.VISIBILITY_TIMEOUT_PROD_MIN), or a healthy task is redelivered and runs twice.
RESTORE_SWEEP_INTERVAL_SECONDS = 10
# tests/test_celery.py asserts this invariant


def make_celery(config: Config) -> Celery:
    app = Celery("isolutions-aisync", broker=config.broker_url, include=["aisync.tasks"])
    app.conf.update(
        task_serializer="json",
        accept_content=["json"],  # never pickle: a poisoned queue message must not execute code on a worker
        result_serializer="json",
        task_ignore_result=True,  # no result backend: prompts and answers are not stored in Valkey
        task_default_queue=QUEUE,
        task_acks_late=True,  # acknowledge after the task finishes: a crash means redelivery, not a lost job
        task_reject_on_worker_lost=True,  # a killed worker (OOM, kill -9) returns the job to the queue
        worker_prefetch_multiplier=1,  # one job at a time per process: fair, and little work lost on a crash
        worker_max_tasks_per_child=100,  # recycle processes to bound memory growth
        task_soft_time_limit=SOFT_TIME_LIMIT_SECONDS,
        task_time_limit=HARD_TIME_LIMIT_SECONDS,
        broker_connection_retry_on_startup=True,  # wait for the broker instead of exiting while Valkey starts
        broker_transport_options={
            "visibility_timeout": config.visibility_timeout_seconds,
            "unacked_restore_interval": RESTORE_SWEEP_INTERVAL_SECONDS,
            # scan on every sweep; the library default only scans every 10th (about 100 s)
            "unacked_restore_throttle": 1,
            "socket_connect_timeout": 2,
            "socket_timeout": 5,
            "health_check_interval": 25,
        },
        worker_hijack_root_logger=False,  # our JSON logging, not Celery's
        worker_redirect_stdouts=False,
        # T13d: apply received ERP changes on a schedule. Ticks expire after one interval, so they never pile up.
        beat_schedule={
            "aisync.sync_due": {
                "task": "aisync.sync_due",
                "schedule": float(config.sync_interval_seconds),
                "options": {"expires": config.sync_interval_seconds},
            },
            # T14 slice 2: raise and clear site-scoped sync alerts on the same beat.
            "aisync.alerts": {
                "task": "aisync.alerts",
                "schedule": float(config.sync_interval_seconds),
                "options": {"expires": config.sync_interval_seconds},
            },
        },
    )
    level = config.log_level

    @setup_logging.connect(weak=False)
    def _configure_logging(
        **_: object,
    ) -> None:  # connecting any receiver stops Celery configuring logging itself
        logging.config.dictConfig(logging_config(level))

    return app
