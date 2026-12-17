from django.contrib import admin
from django.urls import path

from coresvc.identity import views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/reports/", views.ReportList.as_view()),
    path("api/v1/tenants/<uuid:tenant_id>/reports/", views.TenantReportList.as_view()),
    path("api/v1/sync-status/", views.SyncStatus.as_view()),
    path("internal/v1/identity/resolve", views.IdentityResolve.as_view()),
    path("internal/v1/identity/users/<uuid:user_id>", views.IdentityState.as_view()),
    path("internal/v1/identity/events", views.IdentityEvent.as_view()),
]
