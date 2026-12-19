"""Organization context: Company, Branch, Outlet, Financial Year, scope grants and per-session selection.

PROVISIONAL (DECISIONS #63, #64): synthetic-schema entities for the dynamic report engine, NOT the Desktop ERP schema.
Every row carries `tenant` so it can move into a per-tenant database later (ADR-61) without changing its shape.
Since T06.2 these tables live in each tenant database (core.tenancy.TenantRouter); links to control-plane rows
(identity.Tenant, identity.IdentityUser) carry ids only: no database foreign key and no cross-database cascade.
"""

from __future__ import annotations

import uuid
from typing import ClassVar

from django.db import models


class Company(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey(
        "identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False, related_name="companies"
    )
    code = models.CharField(max_length=64)
    name = models.CharField(max_length=200)
    # The financial-year definition is data (DECISIONS #64): the month a year starts, 1 to 12, no default on purpose.
    fy_start_month = models.PositiveSmallIntegerField()
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["tenant", "code"], name="company_tenant_code"),
            models.CheckConstraint(
                condition=models.Q(fy_start_month__gte=1) & models.Q(fy_start_month__lte=12),
                name="company_fy_start_month_range",
            ),
        ]


class Branch(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey(
        "identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False, related_name="branches"
    )
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="branches")
    code = models.CharField(max_length=64)
    name = models.CharField(max_length=200)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["company", "code"], name="branch_company_code"),
        ]


class Outlet(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey(
        "identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False, related_name="outlets"
    )
    branch = models.ForeignKey(Branch, on_delete=models.CASCADE, related_name="outlets")
    code = models.CharField(max_length=64)
    name = models.CharField(max_length=200)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["branch", "code"], name="outlet_branch_code"),
        ]


class FinancialYear(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey(
        "identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False, related_name="financial_years"
    )
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="financial_years")
    label = models.CharField(max_length=32)
    start_date = models.DateField()
    end_date = models.DateField()

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["company", "label"], name="financial_year_company_label"),
            models.CheckConstraint(
                condition=models.Q(start_date__lt=models.F("end_date")), name="financial_year_order"
            ),
        ]


class ContextGrant(models.Model):
    """Provisional scope grant (DECISIONS #64): what part of the organization a user may use.

    branch NULL = every branch of the company; outlet NULL = every outlet of the branch. Reconciled with the real ERP
    permission contract later; report permissions are a separate, later concern (T06).
    """

    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    user = models.ForeignKey("identity.IdentityUser", on_delete=models.DO_NOTHING, db_constraint=False)
    company = models.ForeignKey(Company, on_delete=models.CASCADE)
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.CASCADE)
    outlet = models.ForeignKey(Outlet, null=True, blank=True, on_delete=models.CASCADE)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(
                fields=["user", "company", "branch", "outlet"], nulls_distinct=False, name="context_grant_unique"
            ),
            models.CheckConstraint(
                condition=models.Q(outlet__isnull=True) | models.Q(branch__isnull=False),
                name="context_grant_outlet_needs_branch",
            ),
        ]


class ContextSelection(models.Model):
    """One stored selection per user and device session (token `sid`), revalidated live on every use."""

    user = models.ForeignKey("identity.IdentityUser", on_delete=models.DO_NOTHING, db_constraint=False)
    session_id = models.UUIDField()
    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    company = models.ForeignKey(Company, on_delete=models.CASCADE)
    branch = models.ForeignKey(Branch, on_delete=models.CASCADE)
    outlet = models.ForeignKey(Outlet, null=True, on_delete=models.CASCADE)
    financial_year = models.ForeignKey(FinancialYear, on_delete=models.CASCADE)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["user", "session_id"], name="context_selection_user_session"),
        ]
