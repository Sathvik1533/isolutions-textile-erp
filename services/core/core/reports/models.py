"""Reports tables, all in each tenant's own database (ADR-61).

Definitions (T07); pieces and snapshots (T08); grid preferences (T09).

Definitions: one row per published manifest version, soft retire only (retired_at), never deleted.
Links to control-plane rows carry ids only (no database FK).
"""

from __future__ import annotations

import uuid
from typing import ClassVar

from django.contrib.postgres.fields import ArrayField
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


class Piece(models.Model):
    """PROVISIONAL synthetic stock piece (TEMP, DECISIONS #63): the rows behind the `piece_stock` source (T08).

    Not the Desktop ERP schema; T13b maps the synced ERP pieces onto it. Read-only for the runtime role.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    company = models.ForeignKey("orgctx.Company", on_delete=models.CASCADE)
    branch = models.ForeignKey("orgctx.Branch", on_delete=models.CASCADE)
    outlet = models.ForeignKey("orgctx.Outlet", null=True, blank=True, on_delete=models.CASCADE)
    piece_no = models.CharField(max_length=32)  # text: leading zeros are data
    quality = models.CharField(max_length=100)
    design = models.CharField(max_length=100)
    colour = models.CharField(max_length=100)
    lot = models.CharField(max_length=32)
    shade = models.CharField(max_length=32)
    party = models.CharField(max_length=100)
    meters = models.DecimalField(max_digits=12, decimal_places=2)
    received_on = models.DateField()

    class Meta:
        indexes: ClassVar[list[models.Index]] = [
            models.Index(fields=["tenant", "company", "branch", "received_on"], name="piece_scope_received"),
        ]


class Snapshot(models.Model):
    """A successful Search: the ordered result ids, frozen (T08). One per user, device session, report and context
    (T11: each context workspace keeps its own result).

    Context ids are plain values (the snapshot records what was searched, it does not follow later edits).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    user_id = models.UUIDField()
    session_id = models.UUIDField()
    report_id = models.CharField(max_length=64)
    manifest_version = models.PositiveIntegerField()
    search_seq = models.BigIntegerField()
    company_id = models.UUIDField()
    branch_id = models.UUIDField()
    outlet_id = models.UUIDField(null=True)
    financial_year_id = models.UUIDField()
    filters = models.JSONField()
    row_ids = ArrayField(models.UUIDField())
    summary = models.JSONField()
    watermark = models.DateTimeField()
    expires_at = models.DateTimeField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(
                fields=[
                    "user_id",
                    "session_id",
                    "report_id",
                    "company_id",
                    "branch_id",
                    "outlet_id",
                    "financial_year_id",
                ],
                name="snapshot_one_per_report_context",
                nulls_distinct=False,  # no outlet selected is one context, not many
            ),
        ]


class Preference(models.Model):
    """Saved grid preferences, per user and report, the same on every device (T09). Only the parts the user set."""

    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    user_id = models.UUIDField()
    report_id = models.CharField(max_length=64)
    saved = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["user_id", "report_id"], name="preference_one_per_report"),
        ]


class Favourite(models.Model):
    """A starred report, per user and company, the same on every device (T11). Never written to the ERP."""

    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    user_id = models.UUIDField()
    company_id = models.UUIDField()
    report_id = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["user_id", "company_id", "report_id"], name="favourite_once"),
        ]


class Recent(models.Model):
    """A recently opened report, per user and company; only the newest 10 are kept (T11)."""

    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    user_id = models.UUIDField()
    company_id = models.UUIDField()
    report_id = models.CharField(max_length=64)
    opened_at = models.DateTimeField()

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["user_id", "company_id", "report_id"], name="recent_once"),
        ]
