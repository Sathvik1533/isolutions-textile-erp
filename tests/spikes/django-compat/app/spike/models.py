import uuid

from django.conf import settings
from django.db import models


class UserAccessState(models.Model):
    """One row per user. Bumping permission_epoch invalidates every issued token."""
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="access_state")
    permission_epoch = models.PositiveIntegerField(default=1)


class DeviceSession(models.Model):
    """Server-side, revocable session per device (mirrors docs/SECURITY.md)."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="device_sessions")
    created_at = models.DateTimeField(auto_now_add=True)
    last_activity = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
