from django.contrib import admin
from django.urls import path

from . import views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/auth/login/", views.LoginView.as_view()),
    path("api/v1/auth/refresh/", views.RefreshView.as_view()),
    path("api/v1/auth/logout/", views.LogoutView.as_view()),
    path("api/v1/ping/", views.PingView.as_view()),
]
