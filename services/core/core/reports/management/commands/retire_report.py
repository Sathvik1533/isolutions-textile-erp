"""Operator command: retire a report (hidden until a higher version is published). Rows are kept (soft retire)."""

from __future__ import annotations

from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from core.reports import repository
from core.reports.management.commands.publish_report import tenant_by_site


class Command(BaseCommand):
    help = "Retire a report for a tenant."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("site")
        parser.add_argument("report_id")

    def handle(self, *args: Any, **options: Any) -> None:
        tenant = tenant_by_site(options["site"])
        try:
            repository.retire(tenant, options["report_id"])
        except repository.UnknownReport:
            raise CommandError("no such report") from None
        self.stdout.write(f"retired {options['report_id']}")
