"""Database access for report definitions. The ONLY module that queries reports tables.

Reads run as the tenant's runtime role inside `tenant_scope` (row-level security, SELECT only). Publishing and
retiring are operator actions on the tenant's admin alias, still with app.tenant_id set so FORCE RLS holds.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from django.db import IntegrityError, connections, transaction
from django.db.models import Max
from django.utils import timezone

from core import tenancy
from core.identity.models import Tenant
from core.orgctx.repository import tenant_scope
from core.reports.models import ReportDefinition


class VersionConflict(Exception):
    pass


class UnknownReport(Exception):
    pass


def current_definitions(tenant_id: uuid.UUID) -> list[dict[str, Any]]:
    """The highest version of every report that is not retired. Bounded by the tenant's report count."""
    with tenant_scope(tenant_id) as db:
        rows = list(
            ReportDefinition.objects.using(db)
            .filter(tenant_id=tenant_id)
            .order_by("report_id", "-version")
            .distinct("report_id")
            .values("report_id", "manifest", "retired_at")
        )
    return [r for r in rows if r["retired_at"] is None]


def current_definition(tenant_id: uuid.UUID, report_id: str) -> dict[str, Any] | None:
    with tenant_scope(tenant_id) as db:
        row = (
            ReportDefinition.objects.using(db)
            .filter(tenant_id=tenant_id, report_id=report_id)
            .order_by("-version")
            .values("report_id", "manifest", "retired_at")
            .first()
        )
    return row if row is not None and row["retired_at"] is None else None


@contextmanager
def _admin_scope(tenant: Tenant) -> Iterator[str]:
    alias = tenancy.admin_alias(str(tenant.db_name))
    try:
        with transaction.atomic(using=alias), connections[alias].cursor() as cursor:
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(tenant.pk)])
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext('reports_publish'))")  # one publisher at a time
            yield alias
    finally:
        connections[alias].close()


def publish(tenant: Tenant, manifest: dict[str, Any]) -> None:
    """Store a validated manifest. The version must be above every existing version of that report, retired or not."""
    with _admin_scope(tenant) as db:
        rows = ReportDefinition.objects.using(db).filter(tenant_id=tenant.pk, report_id=manifest["id"])
        top = rows.aggregate(top=Max("version"))["top"] or 0
        if manifest["version"] <= top:
            raise VersionConflict
        try:
            ReportDefinition.objects.using(db).create(
                tenant_id=tenant.pk,
                report_id=manifest["id"],
                version=manifest["version"],
                permission=manifest["permission"],
                manifest=manifest,
            )
        except IntegrityError:
            raise VersionConflict from None


def retire(tenant: Tenant, report_id: str) -> None:
    with _admin_scope(tenant) as db:
        rows = ReportDefinition.objects.using(db).filter(tenant_id=tenant.pk, report_id=report_id)
        if not rows.exists():
            raise UnknownReport
        rows.filter(retired_at__isnull=True).update(retired_at=timezone.now())
