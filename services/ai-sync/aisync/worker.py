"""Module the Celery CLI points at (`celery -A aisync.worker ...`). Reads configuration at import: fails fast."""

import os

from aisync.celery_app import make_celery
from aisync.config import read_config

app = make_celery(read_config(os.environ))
