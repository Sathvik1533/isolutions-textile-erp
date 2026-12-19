"""Operator command: validate a report manifest file and publish it for one tenant (T07). No HTTP route exists."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from core.reports import repository
from core.reports.manifest import MAX_BYTES, ManifestError, validate


def tenant_by_site(site: str) -> Any:
    from core.identity.models import Tenant

    tenant = Tenant.objects.filter(site=site).exclude(db_name__isnull=True).first()
    if tenant is None:
        raise CommandError("unknown tenant site, or it has no database yet")
    return tenant


class Command(BaseCommand):
    help = "Publish a report manifest (JSON file) for a tenant. Versions only go up."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("site")
        parser.add_argument("file")

    def handle(self, *args: Any, **options: Any) -> None:
        tenant = tenant_by_site(options["site"])
        path = Path(options["file"])
        try:
            if path.stat().st_size > MAX_BYTES:
                raise CommandError("manifest file is too large")
            manifest = validate(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, ValueError) as exc:  # ManifestError and JSON errors are ValueErrors
            raise CommandError(str(exc) if isinstance(exc, ManifestError) else "manifest file unreadable") from None
        try:
            repository.publish(tenant, manifest)
        except repository.VersionConflict:
            raise CommandError("version must be higher than every published version of this report") from None
        self.stdout.write(f"published {manifest['id']} v{manifest['version']}")
