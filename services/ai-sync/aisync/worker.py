"""Module the Celery CLI points at (`celery -A aisync.worker ...`). Reads configuration at import: fails fast."""

import os

from aisync.celery_app import make_celery
from aisync.config import read_config
from aisync.db import require_schema_head

config = read_config(os.environ)
require_schema_head(config.database_url)
app = make_celery(config)
