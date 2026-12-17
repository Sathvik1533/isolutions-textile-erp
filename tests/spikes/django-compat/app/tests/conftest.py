import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient


@pytest.fixture
def user(db):
    return get_user_model().objects.create_user("clerk", password="correct-horse-1")


@pytest.fixture
def api():
    return APIClient()


def login(api, username="clerk", password="correct-horse-1"):
    return api.post("/api/v1/auth/login/", {"username": username, "password": password}, format="json")


def bearer(api, access):
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
