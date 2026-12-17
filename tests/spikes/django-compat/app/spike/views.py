from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import (
    TokenObtainPairSerializer,
    TokenObtainSerializer,
    TokenRefreshSerializer,
)
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .auth import load_active_session
from .models import DeviceSession, UserAccessState


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        TokenObtainSerializer.validate(self, attrs)  # authenticates, sets self.user (generic error on failure)
        state, _ = UserAccessState.objects.get_or_create(user=self.user)
        session = DeviceSession.objects.create(user=self.user, last_activity=timezone.now())
        refresh = RefreshToken.for_user(self.user)
        refresh["sid"] = str(session.id)
        refresh["epoch"] = state.permission_epoch
        return {"refresh": str(refresh), "access": str(refresh.access_token)}


class RefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        token = RefreshToken(attrs["refresh"])  # raises TokenError if bad, expired or blacklisted
        # Fail closed with a generic 401: deleted or deactivated users must not refresh (never a 500).
        user = get_user_model().objects.filter(pk=token.get("user_id"), is_active=True).first()
        if user is None:
            raise AuthenticationFailed("Session is not valid.")
        load_active_session(token.get("sid"), token.get("epoch"), user)
        return super().validate(attrs)


class LoginView(TokenObtainPairView):
    permission_classes = []
    authentication_classes = []
    serializer_class = LoginSerializer


class RefreshView(TokenRefreshView):
    permission_classes = []
    authentication_classes = []
    serializer_class = RefreshSerializer


class LogoutView(APIView):
    def post(self, request):
        DeviceSession.objects.filter(pk=request.auth["sid"]).update(revoked_at=timezone.now())
        return Response(status=204)


class PingView(APIView):
    def get(self, request):
        return Response({"user": request.user.get_username()})
