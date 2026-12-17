from datetime import timedelta

from django.core.exceptions import ValidationError
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from .models import DeviceSession, UserAccessState

IDLE_LIMIT = timedelta(minutes=15)


def load_active_session(session_id, epoch, user):
    """Single place that decides whether a token's session is still allowed. Fails closed."""
    now = timezone.now()
    try:
        session = DeviceSession.objects.get(pk=session_id, user=user)
    except (DeviceSession.DoesNotExist, ValidationError, ValueError):
        raise AuthenticationFailed("Session is not valid.")
    if session.revoked_at is not None:
        raise AuthenticationFailed("Session is not valid.")
    if now - session.last_activity > IDLE_LIMIT:
        session.revoked_at = now
        session.save(update_fields=["revoked_at"])
        raise AuthenticationFailed("Session is not valid.")
    state, _ = UserAccessState.objects.get_or_create(user=user)
    if epoch != state.permission_epoch:
        raise AuthenticationFailed("Session is not valid.")
    return session, now


class SessionBoundJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)  # signature, expiry, user exists and is active
        if result is None:
            return None
        user, token = result
        session, now = load_active_session(token.get("sid"), token.get("epoch"), user)
        session.last_activity = now  # real API activity extends the idle window
        session.save(update_fields=["last_activity"])
        return user, token
