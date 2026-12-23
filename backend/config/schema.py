"""OpenAPI annotations for the APIViews (kept here so view code stays readable)."""

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter as P
from drf_spectacular.utils import extend_schema, extend_schema_view, inline_serializer
from rest_framework import serializers as s

from apps.accounts import views as acc
from apps.catalog import views as cat
from apps.catalog.serializers import CategoryAdminSerializer, CategoryPublicSerializer
from apps.core import views as core
from apps.geocoding.views import GeocodeView
from apps.imports import views as imp
from apps.reports import views as rep
from apps.services import serializers as ss
from apps.services import views as svc

Q = OpenApiTypes
error = inline_serializer("Error", {"error": s.DictField(), "request_id": s.CharField()})
cats = P("category", str, description="Comma-separated category or group slugs; union; groups include children.")


def page(name, item):
    return inline_serializer(
        name,
        {
            "count": s.IntegerField(allow_null=True),
            "next_cursor": s.CharField(allow_null=True),
            "results": item(many=True),
        },
    )


def T(tag, **kw):
    return extend_schema(tags=[tag], responses=kw.pop("responses", None), **kw)


extend_schema_view(
    get=T(
        "public",
        operation_id="services_list",
        summary="List services (viewport, name search)",
        parameters=[
            P("bbox", str, description="minLng,minLat,maxLng,maxLat"),
            cats,
            P("q", str, description="Name contains (2\u2013200 chars, all words)"),
            P("from", str, description="lat,lng \u2014 adds distance_km"),
            P("fields", str, enum=["marker", "full"]),
            P("cursor", str),
            P("limit", int),
        ],
        responses={200: page("ServiceList", ss.ServiceSerializer), 400: error},
    )
)(svc.PublicServiceList)
extend_schema_view(
    get=T(
        "public",
        operation_id="services_nearby",
        summary="Nearby search: within radius, nearest first",
        parameters=[
            P("lat", float, required=True),
            P("lng", float, required=True),
            P("radius_km", float, required=True, description="0.1\u201350"),
            cats,
            P("limit", int),
            P("cursor", str),
        ],
        responses={200: page("NearbyList", ss.ServiceSerializer), 400: error, 429: error},
    )
)(svc.NearbyServices)
extend_schema_view(
    get=T(
        "public",
        operation_id="services_detail",
        summary="Service details",
        parameters=[P("lat", float), P("lng", float)],
        responses={200: ss.ServiceSerializer, 404: error},
    )
)(svc.PublicServiceDetail)
extend_schema_view(
    get=T(
        "public",
        summary="Categories with counts",
        parameters=[P("bbox", str)],
        responses={200: inline_serializer("CategoryList", {"results": CategoryPublicSerializer(many=True)})},
    )
)(cat.PublicCategoryList)
extend_schema_view(
    get=T(
        "public",
        summary="Place search (Nominatim proxy, cached, 1 req/s globally)",
        parameters=[P("q", str, required=True)],
        responses={
            200: inline_serializer(
                "Geocode", {"results": s.ListField(child=s.DictField()), "attribution": s.CharField()}
            ),
            503: error,
        },
    )
)(GeocodeView)
extend_schema_view(
    post=T(
        "public",
        summary="Report an issue with a listing",
        request=rep.ReportCreateSerializer,
        responses={201: OpenApiTypes.OBJECT, 404: error, 429: error},
    )
)(rep.ReportCreate)
extend_schema_view(get=T("public", summary="Health check", responses={200: OpenApiTypes.OBJECT}))(core.health.cls)

extend_schema_view(
    post=T(
        "auth",
        summary="Admin login",
        request=acc.LoginSerializer,
        responses={200: OpenApiTypes.OBJECT, 401: error, 429: error},
    )
)(acc.LoginView)
extend_schema_view(
    post=T(
        "auth",
        summary="Refresh tokens (rotating)",
        request=inline_serializer("Refresh", {"refresh": s.CharField()}),
        responses={200: OpenApiTypes.OBJECT, 401: error},
    )
)(acc.RefreshView)
extend_schema_view(
    post=T(
        "auth",
        summary="Logout (blacklist refresh)",
        request=inline_serializer("Logout", {"refresh": s.CharField()}),
        responses={204: None},
    )
)(acc.LogoutView)
extend_schema_view(get=T("auth", summary="Current admin", responses={200: OpenApiTypes.OBJECT}))(acc.MeView)

extend_schema_view(
    get=T(
        "admin",
        operation_id="admin_services_list",
        parameters=[
            P("q", str),
            cats,
            P("status", str, enum=["active", "deleted", "needs_category", "all"]),
            P("ordering", str),
            P("page", int),
        ],
        responses={200: ss.AdminServiceSerializer(many=True)},
    ),
    post=T(
        "admin",
        operation_id="admin_services_create",
        request=ss.ServiceWriteSerializer,
        responses={201: ss.AdminServiceSerializer, 400: error},
    ),
)(svc.AdminServiceListCreate)
extend_schema_view(
    get=T("admin", operation_id="admin_services_detail", responses={200: ss.AdminServiceSerializer}),
    patch=T("admin", request=ss.ServicePatchSerializer, responses={200: ss.AdminServiceSerializer, 409: error}),
    put=T("admin", request=ss.ServicePatchSerializer, responses={200: ss.AdminServiceSerializer, 409: error}),
    delete=T("admin", summary="Soft delete", responses={204: None}),
)(svc.AdminServiceDetail)
extend_schema_view(
    post=T("admin", summary="Restore a deleted service", request=None, responses={200: ss.AdminServiceSerializer})
)(svc.AdminServiceRestore)
extend_schema_view(
    get=T("admin", summary="Export CSV (import format)", responses={(200, "text/csv"): OpenApiTypes.STR})
)(svc.AdminServiceExport)
extend_schema_view(get=T("admin", summary="Dashboard stats", responses={200: OpenApiTypes.OBJECT}))(svc.AdminStats)
extend_schema_view(
    post=T(
        "admin",
        summary="Bulk upload CSV / JSON (async job)",
        request={
            "multipart/form-data": inline_serializer(
                "BulkUpload",
                {"file": s.FileField(), "unknown_categories": s.ChoiceField(["create", "reject"], required=False)},
            )
        },
        responses={202: imp.JobSummarySerializer, 400: error, 413: error},
    )
)(imp.BulkUploadView)
extend_schema_view(
    get=T(
        "admin",
        operation_id="admin_bulk_jobs_list",
        summary="Last 20 import jobs",
        responses={200: imp.JobSummarySerializer(many=True)},
    )
)(imp.JobList)
extend_schema_view(get=T("admin", operation_id="admin_bulk_jobs_detail", responses={200: imp.JobSerializer}))(
    imp.JobDetail
)
extend_schema_view(get=T("admin", summary="Failed rows as CSV", responses={(200, "text/csv"): OpenApiTypes.STR}))(
    imp.JobErrorsCSV
)
extend_schema_view(
    post=T(
        "admin",
        summary="Merge category into another",
        request=inline_serializer("Merge", {"into": s.SlugField()}),
        responses={200: CategoryAdminSerializer},
    )
)(cat.AdminCategoryMerge)
extend_schema_view(
    get=T(
        "admin",
        parameters=[P("status", str, enum=["open", "resolved", "dismissed"])],
        responses={200: rep.ReportSerializer(many=True)},
    )
)(rep.AdminReportList)
extend_schema_view(
    patch=T(
        "admin",
        request=inline_serializer("ReportStatus", {"status": s.ChoiceField(["open", "resolved", "dismissed"])}),
        responses={200: rep.ReportSerializer},
    )
)(rep.AdminReportDetail)
for view in (cat.AdminCategoryListCreate, cat.AdminCategoryDetail):
    extend_schema(tags=["admin"])(view)

extend_schema_view(
    post=T(
        "auth",
        summary="Change password (signs out every other session; returns a fresh token pair)",
        request=acc.ChangePasswordSerializer,
        responses={200: OpenApiTypes.OBJECT, 400: error, 401: error},
    )
)(acc.ChangePasswordView)
extend_schema_view(
    post=T(
        "auth",
        summary="Request a password reset email (same answer whether or not the email exists)",
        request=acc.PasswordResetRequestSerializer,
        responses={200: OpenApiTypes.OBJECT, 429: error},
    )
)(acc.PasswordResetRequestView)
extend_schema_view(
    post=T(
        "auth",
        summary="Set a new password from a reset link",
        request=acc.PasswordResetConfirmSerializer,
        responses={200: OpenApiTypes.OBJECT, 400: error, 429: error},
    )
)(acc.PasswordResetConfirmView)
