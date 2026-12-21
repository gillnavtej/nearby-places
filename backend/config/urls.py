from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

import config.schema  # noqa: F401  (OpenAPI annotations)
from apps.catalog import views as cat
from apps.core.views import health
from apps.geocoding.views import GeocodeView
from apps.imports import views as imp
from apps.reports import views as rep
from apps.services import views as svc

api = [
    path("health/", health),
    path("auth/", include("apps.accounts.urls")),
    # public
    path("services/", svc.PublicServiceList.as_view()),
    path("services/nearby/", svc.NearbyServices.as_view()),
    path("services/<str:pk>/", svc.PublicServiceDetail.as_view()),
    path("services/<str:pk>/reports/", rep.ReportCreate.as_view()),
    path("categories/", cat.PublicCategoryList.as_view()),
    path("geocode/", GeocodeView.as_view()),
    # admin
    path("admin/stats/", svc.AdminStats.as_view()),
    path("admin/services/", svc.AdminServiceListCreate.as_view()),
    path("admin/services/export/", svc.AdminServiceExport.as_view()),
    path("admin/services/bulk-upload/", imp.BulkUploadView.as_view()),
    path("admin/services/<str:pk>/", svc.AdminServiceDetail.as_view()),
    path("admin/services/<str:pk>/restore/", svc.AdminServiceRestore.as_view()),
    path("admin/bulk-jobs/", imp.JobList.as_view()),
    path("admin/bulk-jobs/<int:pk>/", imp.JobDetail.as_view()),
    path("admin/bulk-jobs/<int:pk>/errors.csv", imp.JobErrorsCSV.as_view()),
    path("admin/categories/", cat.AdminCategoryListCreate.as_view()),
    path("admin/categories/<slug:slug>/", cat.AdminCategoryDetail.as_view()),
    path("admin/categories/<slug:slug>/merge/", cat.AdminCategoryMerge.as_view()),
    path("admin/reports/", rep.AdminReportList.as_view()),
    path("admin/reports/<int:pk>/", rep.AdminReportDetail.as_view()),
    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="schema")),
]

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/v1/", include(api)),
]
