"""Fleet migration (T06.2, ADR-61): migrate every registered tenant database, one at a time, as the owner.

Runs directly (no pool), names each tenant by site, never prints database credentials. A tenant whose database
lags behind the code's latest migration is refused by the request-time version gate until this has run.
"""

from __future__ import annotations

from typing import Any

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Migrate every provisioning or active tenant database, then grant its runtime role. Idempotent."

    def handle(self, *args: Any, **options: Any) -> None:
        from core import tenancy
        from core.identity.models import Tenant

        failed: list[str] = []
        for tenant in Tenant.objects.exclude(routing_state="suspended").exclude(db_name=None).order_by("site"):
            try:
                tenancy.migrate_tenant(tenant.db_name or "")
            except Exception as exc:  # noqa: BLE001  report per tenant and keep going; the summary fails the run
                failed.append(tenant.site)
                self.stderr.write(f"{tenant.site}: failed ({type(exc).__name__})")
            else:
                self.stdout.write(f"{tenant.site}: ok")
        if failed:
            raise CommandError(f"{len(failed)} tenant database(s) not migrated: {failed}")
