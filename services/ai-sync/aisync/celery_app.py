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
# Redis-type brokers redeliver an unacknowledged message after this long. It MUST exceed the longest a message can
# legitimately stay unacknowledged (a running task plus its longest retry delay), or a healthy task runs twice.
VISIBILITY_TIMEOUT_SECONDS = 1800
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
            "visibility_timeout": VISIBILITY_TIMEOUT_SECONDS,
            "socket_connect_timeout": 2,
            "socket_timeout": 5,
            "health_check_interval": 25,
        },
        worker_hijack_root_logger=False,  # our JSON logging, not Celery's
        worker_redirect_stdouts=False,
    )
    level = config.log_level

    @setup_logging.connect(weak=False)
    def _configure_logging(
        **_: object,
    ) -> None:  # connecting any receiver stops Celery configuring logging itself
        logging.config.dictConfig(logging_config(level))

    return app
