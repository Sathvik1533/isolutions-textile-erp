from django.urls import path

from core import health, internal

handler404 = "core.problems.not_found"
handler500 = "core.problems.server_error"

urlpatterns = [
    path("healthz", health.healthz),
    path("readyz", health.readyz),
    path("internal/v1/service-check", internal.ServiceCheckView.as_view()),
]
