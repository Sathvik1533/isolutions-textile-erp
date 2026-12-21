"""Credit ledger and reservations (T19), in each tenant's own database (ADR-61). Links to control-plane rows carry ids
only (no database FK). The ledger is append-only for the runtime role (core.tenancy.migrate_tenant)."""

from __future__ import annotations

import uuid
from typing import ClassVar

from django.db import models

GRANT_KINDS = ("trial", "plan", "top_up", "adjustment")
KINDS = (*GRANT_KINDS, "charge")
STATES = ("held", "committed", "released")


class CreditEntry(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    kind = models.CharField(max_length=16)
    credits = models.IntegerField()
    reference = models.CharField(max_length=64)  # grant source or charged task: stored once per tenant and kind
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["tenant", "kind", "reference"], name="credit_entry_once"),
            models.CheckConstraint(condition=models.Q(kind__in=KINDS), name="credit_entry_kind"),
            models.CheckConstraint(
                condition=models.Q(kind="charge", credits__lt=0)
                | (models.Q(kind="adjustment") & ~models.Q(credits=0))
                | models.Q(kind__in=("trial", "plan", "top_up"), credits__gt=0),
                name="credit_entry_sign",
            ),
            models.CheckConstraint(condition=~models.Q(reference=""), name="credit_entry_reference"),
        ]


class Reservation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tenant = models.ForeignKey("identity.Tenant", on_delete=models.DO_NOTHING, db_constraint=False)
    task_id = models.CharField(max_length=64)
    user_id = models.UUIDField()
    credits = models.IntegerField()
    state = models.CharField(max_length=10, default="held")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    settled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["tenant", "task_id"], name="reservation_once_per_task"),
            models.CheckConstraint(condition=models.Q(credits__gte=1, credits__lte=10_000), name="reservation_credits"),
            models.CheckConstraint(condition=models.Q(state__in=STATES), name="reservation_state"),
            models.CheckConstraint(
                condition=models.Q(state="held", settled_at__isnull=True)
                | (~models.Q(state="held") & models.Q(settled_at__isnull=False)),
                name="reservation_settled_when_not_held",
            ),
        ]
        indexes: ClassVar[list[models.Index]] = [
            models.Index(
                fields=["tenant", "expires_at"], name="reservation_held_expiry", condition=models.Q(state="held")
            )
        ]
