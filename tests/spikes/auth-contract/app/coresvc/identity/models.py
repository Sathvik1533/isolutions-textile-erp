"""Django owns the single user directory (identity projection of ERP users), tenants, memberships and grants.
No passwords here: only the Desktop ERP holds credentials. Temporary schema for the spike only."""
import uuid

from django.db import models


class Tenant(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    site = models.CharField(max_length=64, unique=True)  # ERP site that maps to this tenant
    name = models.CharField(max_length=200)


class IdentityUser(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    site = models.CharField(max_length=64)
    erp_user_ref = models.CharField(max_length=64)
    display_name = models.CharField(max_length=200)
    is_active = models.BooleanField(default=True)
    is_deleted = models.BooleanField(default=False)  # soft delete
    credential_epoch = models.PositiveIntegerField(default=1)  # bumped on ERP password change / deactivation
    permission_epoch = models.PositiveIntegerField(default=1)  # bumped on any grant/workspace change

    class Meta:
        constraints = [models.UniqueConstraint(fields=["site", "erp_user_ref"], name="identity_user_site_ref")]

    @property
    def is_authenticated(self) -> bool:  # lets DRF's IsAuthenticated work with this principal
        return True


class Membership(models.Model):
    user = models.ForeignKey(IdentityUser, on_delete=models.CASCADE)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "tenant"], name="membership_user_tenant")]


class Grant(models.Model):
    user = models.ForeignKey(IdentityUser, on_delete=models.CASCADE)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE)
    permission = models.CharField(max_length=100)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "tenant", "permission"], name="grant_unique")]


class Report(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE)
    name = models.CharField(max_length=200)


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
    delivered_at = models.DateTimeField(null=True)
