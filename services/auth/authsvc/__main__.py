"""Entry point: `python -m authsvc`. Validates configuration and the signing key before binding a port."""

import logging
import logging.config
import os
import sys

import uvicorn

from authsvc.app import create_app
from authsvc.config import ConfigError, read_config
from authsvc.db import create_engine
from authsvc.jsonlog import logging_config
from authsvc.keys import SigningKeyError, load_signing_key

GRACEFUL_SHUTDOWN_SECONDS = 20  # Compose stop_grace_period must be longer


def main() -> None:
    logging.config.dictConfig(logging_config(os.environ.get("LOG_LEVEL", "INFO").strip().upper() or "INFO"))
    log = logging.getLogger("auth.startup")
    try:
        config = read_config(os.environ)
        signing_key = load_signing_key(config.signing_key_file, config.signing_kid)
    except (ConfigError, SigningKeyError) as exc:
        log.critical("refusing to start: %s", exc)  # messages name variables, never values or key bytes
        sys.exit(1)
    log.info(
        "auth service starting",
        extra={"app_env": config.app_env, "kid": signing_key.kid, "access_ttl": config.access_lifetime_seconds},
    )
    app = create_app(config, signing_key, create_engine(config.database_url))
    uvicorn.run(
        app,
        host="0.0.0.0",  # noqa: S104  inside the container only; Compose publishes it on 127.0.0.1
        port=8000,
        log_config=logging_config(config.log_level),
        access_log=False,  # the request middleware writes one JSON line per request instead
        server_header=False,  # do not advertise the server software
        timeout_graceful_shutdown=GRACEFUL_SHUTDOWN_SECONDS,
    )


if __name__ == "__main__":
    main()
