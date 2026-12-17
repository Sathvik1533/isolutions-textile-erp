"""Auth behaviour we rely on (docs/SECURITY.md): per-device sessions, revocation, idle timeout, epochs."""
from datetime import timedelta
from unittest import mock

from django.utils import timezone
from rest_framework.test import APIClient

from spike.models import UserAccessState

from .conftest import bearer, login


def test_login_ping_and_missing_token(api, user):
    assert api.get("/api/v1/ping/").status_code == 401
    r = login(api)
    assert r.status_code == 200 and {"access", "refresh"} <= set(r.data)
    bearer(api, r.data["access"])
    assert api.get("/api/v1/ping/").data == {"user": "clerk"}


def test_wrong_password_is_generic_401(api, user):
    r = login(api, password="nope")
    assert r.status_code == 401


def test_logout_revokes_only_current_device(user):
    a, b = APIClient(), APIClient()
    ta, tb = login(a).data, login(b).data
    bearer(a, ta["access"]); bearer(b, tb["access"])
    assert a.post("/api/v1/auth/logout/").status_code == 204
    assert a.get("/api/v1/ping/").status_code == 401
    assert b.get("/api/v1/ping/").status_code == 200
    # a revoked device cannot mint new tokens either
    assert APIClient().post("/api/v1/auth/refresh/", {"refresh": ta["refresh"]}, format="json").status_code == 401


def test_deactivated_user_is_rejected(api, user):
    t = login(api).data
    bearer(api, t["access"])
    user.is_active = False
    user.save()
    assert api.get("/api/v1/ping/").status_code == 401


def test_permission_epoch_bump_invalidates_tokens(api, user):
    t = login(api).data
    bearer(api, t["access"])
    assert api.get("/api/v1/ping/").status_code == 200
    UserAccessState.objects.filter(user=user).update(permission_epoch=2)
    assert api.get("/api/v1/ping/").status_code == 401


def test_idle_15_minutes_logs_out(api, user):
    t = login(api).data
    bearer(api, t["access"])
    later = timezone.now() + timedelta(minutes=16)
    with mock.patch("spike.auth.timezone.now", return_value=later):
        assert api.get("/api/v1/ping/").status_code == 401
    assert api.get("/api/v1/ping/").status_code == 401  # stays revoked


def test_refresh_rotates_and_reuse_is_rejected(user):
    c = APIClient()
    t = login(c).data
    r1 = c.post("/api/v1/auth/refresh/", {"refresh": t["refresh"]}, format="json")
    assert r1.status_code == 200 and r1.data["refresh"] != t["refresh"]
    reuse = c.post("/api/v1/auth/refresh/", {"refresh": t["refresh"]}, format="json")
    assert reuse.status_code == 401  # blacklisted after rotation
    bearer(c, r1.data["access"])
    assert c.get("/api/v1/ping/").status_code == 200  # new pair keeps the same session


def test_refresh_rejected_for_deactivated_user(user):
    refresh = login(APIClient()).data["refresh"]
    user.is_active = False
    user.save()
    response = APIClient().post("/api/v1/auth/refresh/", {"refresh": refresh}, format="json")
    assert response.status_code == 401


def test_refresh_for_deleted_user_is_401_not_500(user):
    refresh = login(APIClient()).data["refresh"]
    user.delete()
    response = APIClient().post("/api/v1/auth/refresh/", {"refresh": refresh}, format="json")
    assert response.status_code == 401
