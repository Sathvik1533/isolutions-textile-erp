"""Django identity directory: tenants, identity users, memberships, grants, event dedupe, and outbox.

No passwords or password hashes ever live here (ADR-37). Business/report tables arrive in later milestones.
"""

from __future__ import annotations

import uuid
from typing import ClassVar

from django.db import models


class Tenant(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    site = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=200)
    # Organization setting (DECISIONS #64): whether the outlet level applies to this organization.
    outlets_enabled = models.BooleanField(default=True)
    # Routing registry (T06.2, ADR-61): the tenant's own database on the shared server. Validated again on every use;
    # credentials are never stored here (one file per database under TENANT_ROUTING["SECRETS_DIR"]).
    db_name = models.CharField(max_length=64, unique=True, null=True, blank=True)
    routing_state = models.CharField(
        max_length=16,
        default="provisioning",
        choices=[("provisioning", "provisioning"), ("active", "active"), ("suspended", "suspended")],
    )


class IdentityUser(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    site = models.CharField(max_length=64)
    erp_user_ref = models.CharField(max_length=64)
    display_name = models.CharField(max_length=200)
    is_active = models.BooleanField(default=True)
    is_deleted = models.BooleanField(default=False)
    credential_epoch = models.PositiveIntegerField(default=1)
    permission_epoch = models.PositiveIntegerField(default=1)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["site", "erp_user_ref"], name="identity_user_site_ref"),
        ]

    @property
    def is_authenticated(self) -> bool:
        return True


class Membership(models.Model):
    user = models.ForeignKey(IdentityUser, on_delete=models.CASCADE)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["user", "tenant"], name="membership_user_tenant"),
        ]


class Grant(models.Model):
    user = models.ForeignKey(IdentityUser, on_delete=models.CASCADE)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE)
    permission = models.CharField(max_length=100)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["user", "tenant", "permission"], name="grant_unique"),
        ]


class ProcessedEvent(models.Model):
    """Idempotency: each ERP identity event is applied once."""

    event_id = models.CharField(max_length=100, primary_key=True)
    processed_at = models.DateTimeField(auto_now_add=True)


class IdentityOutbox(models.Model):
    """Transactional outbox: revoke-all requests for the auth service, retried until delivered."""

    user_id = models.UUIDField()
    reason = models.CharField(max_length=50)
    event_id = models.CharField(max_length=100)
    attempts = models.PositiveIntegerField(default=0)
    delivered_at = models.DateTimeField(null=True, blank=True)
