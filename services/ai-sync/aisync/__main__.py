"""Entry point: `python -m aisync api` or `python -m aisync worker`. Validates configuration before doing anything."""

import logging
import logging.config
import os
import sys

from aisync.config import Config, ConfigError, read_config
from aisync.jsonlog import logging_config

GRACEFUL_SHUTDOWN_SECONDS = 20  # Compose stop_grace_period must be longer
USAGE = "usage: python -m aisync (api|worker)"
BEAT_SCHEDULE_FILE = "/tmp/aisync-beat-schedule"  # noqa: S108  the container's only writable path (tmpfs)


def worker_args(config: Config, queue: str) -> list[str]:
    return [
        "worker",
        f"--concurrency={config.worker_concurrency}",
        f"--queues={queue}",
        f"--loglevel={config.log_level}",
        "--without-gossip",  # no worker-to-worker chatter: one worker, and less load on the broker
        "--without-mingle",
        # T13d: beat runs inside the single worker (no extra container). A second worker would tick twice, which is
        # harmless: each tenant run takes a non-blocking lock and applying is idempotent.
        "--beat",
        f"--schedule={BEAT_SCHEDULE_FILE}",
    ]


def main(argv: list[str]) -> None:
    logging.config.dictConfig(logging_config(os.environ.get("LOG_LEVEL", "INFO").strip().upper() or "INFO"))
    log = logging.getLogger("aisync.startup")
    if len(argv) != 2 or argv[1] not in {"api", "worker"}:
        print(USAGE, file=sys.stderr)
        sys.exit(2)
    try:
        config = read_config(os.environ)
    except ConfigError as exc:
        log.critical("refusing to start: %s", exc)  # names variables, never values
        sys.exit(1)
    from aisync.db import require_schema_head

    try:
        require_schema_head(config.database_url)
    except Exception as exc:  # noqa: BLE001  fail closed without printing credentials
        log.critical("refusing to start: database migration check failed (%s)", type(exc).__name__)
        sys.exit(1)
    log.info(
        "aisync starting",
        extra={
            "role": argv[1],
            "app_env": config.app_env,
            "ai_mode": config.ai_provider_mode,
        },
    )
    if argv[1] == "api":
        import uvicorn

        from aisync import broker
        from aisync.app import create_app

        uvicorn.run(
            create_app(config, broker.create_client(config.broker_url)),
            host="0.0.0.0",  # noqa: S104  inside the container only; Compose publishes it on 127.0.0.1
            port=8000,
            log_config=logging_config(config.log_level),
            access_log=False,
            server_header=False,
            timeout_graceful_shutdown=GRACEFUL_SHUTDOWN_SECONDS,
        )
    else:
        from aisync.worker import app

        app.worker_main(worker_args(config, app.conf.task_default_queue))


if __name__ == "__main__":
    main(sys.argv)
