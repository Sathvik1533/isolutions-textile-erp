from django.urls import path

from core import health
from core.identity import views as identity_views
from core.orgctx import views as context_views
from core.reports import views as report_views

handler404 = "core.problems.not_found"
handler500 = "core.problems.server_error"

urlpatterns = [
    path("healthz", health.healthz),
    path("readyz", health.readyz),
    path("api/v1/me", identity_views.MeView.as_view()),
    path("api/v1/sync-status/", identity_views.SyncStatusView.as_view()),
    path("api/v1/context/options", context_views.ContextOptionsView.as_view()),
    path("api/v1/context", context_views.ContextView.as_view()),
    path("api/v1/reports", report_views.ReportCatalogueView.as_view()),
    path("api/v1/reports/<str:report_id>/manifest", report_views.ReportManifestView.as_view()),
    path("api/v1/reports/<str:report_id>/search", report_views.ReportSearchView.as_view()),
    path("api/v1/reports/<str:report_id>/options", report_views.ReportOptionsView.as_view()),
    path("api/v1/reports/<str:report_id>/preferences", report_views.ReportPreferencesView.as_view()),
    path("api/v1/reports/<str:report_id>/favourite", report_views.ReportFavouriteView.as_view()),
    path("api/v1/reports/<str:report_id>/opened", report_views.ReportOpenedView.as_view()),
    path("api/v1/snapshots/<str:snapshot_id>/page", report_views.SnapshotPageView.as_view()),
    path("api/v1/snapshots/<str:snapshot_id>/group", report_views.SnapshotGroupView.as_view()),
    path("api/v1/snapshots/<str:snapshot_id>/drill", report_views.SnapshotDrillView.as_view()),
    path("internal/v1/identity/resolve", identity_views.IdentityResolveView.as_view()),
    path("internal/v1/identity/users/<uuid:user_id>", identity_views.IdentityStateView.as_view()),
    path("internal/v1/identity/events", identity_views.IdentityEventView.as_view()),
]
