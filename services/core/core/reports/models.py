"""Report definitions (T07): one row per published manifest version, in each tenant's own database (ADR-61).

Soft retire only (retired_at); rows are never deleted. Links to control-plane rows carry ids only (no database FK).
"""

from __future__ import annotations

from typing import ClassVar

from django.db import models


class ReportDefinition(models.Model):
    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    report_id = models.CharField(max_length=64)
    version = models.PositiveIntegerField()
    permission = models.CharField(max_length=100)
    manifest = models.JSONField()
    published_at = models.DateTimeField(auto_now_add=True)
    retired_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["tenant", "report_id", "version"], name="report_definition_version"),
            models.CheckConstraint(condition=models.Q(version__gte=1), name="report_definition_version_positive"),
        ]
