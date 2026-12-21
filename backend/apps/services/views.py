import csv
import uuid
from datetime import timedelta

from django.conf import settings
from django.db.models import Count, Q
from django.http import Http404, StreamingHttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalog.models import Category
from apps.catalog.services import CategoryService
from apps.core.cache import CacheService
from apps.core.mixins import JSONBodyLimitMixin
from apps.core.pagination import encode_cursor
from apps.core.permissions import IsStaff
from apps.core.throttles import AdminThrottle, PublicThrottle, SearchThrottle

from . import params as P
from .models import Service
from .queries import ServiceRepository, parse_bbox, point
from .serializers import (
    AdminServiceSerializer,
    MarkerSerializer,
    ServicePatchSerializer,
    ServiceSerializer,
    ServiceWriteSerializer,
)
from .services import ServiceService


def with_cache_header(data, hit, code=200):
    resp = Response(data, status=code)
    resp["X-Cache"] = "HIT" if hit else "MISS"
    resp["Cache-Control"] = "public, max-age=30"
    return resp


def parse_uuid(value):
    try:
        return uuid.UUID(str(value))
    except ValueError as exc:  # DET-2
        raise Http404 from exc


class PublicServiceList(APIView):
    """GET /services/ — viewport (bbox) markers, name search (q), category filter, cursor paging."""

    authentication_classes = []
    throttle_classes = [PublicThrottle]

    def get(self, request):
        qp = request.query_params
        bbox = parse_bbox(qp.get("bbox"))
        slugs = P.parse_slugs(qp.get("category"))
        q = P.parse_q(qp.get("q"))
        origin = P.parse_pair(qp.get("from"), "from")
        fields = qp.get("fields") or ("marker" if bbox is not None and not q else "full")
        if fields not in ("marker", "full"):
            fields = "full"
        cursor = qp.get("cursor") or None
        limit = P.parse_limit(qp.get("limit"), 50, 200)
        category_ids = CategoryService.expand(slugs) if slugs else None

        def produce():
            origin_pt = point(*origin) if origin else None
            qs = ServiceRepository.in_bbox(bbox, category_ids, q, origin_pt)
            if fields == "marker":
                cap = settings.MAX_MARKERS_PER_VIEW
                rows = list(qs[: cap + 1])
                return {
                    "results": MarkerSerializer(rows[:cap], many=True).data,
                    "truncated": len(rows) > cap,
                    "next_cursor": None,
                }
            rows = ServiceRepository.page_by_name(qs, cursor, limit)
            more = len(rows) > limit
            rows = rows[:limit]
            next_cursor = encode_cursor([rows[-1].name, str(rows[-1].id)]) if more and rows else None
            return {
                "results": ServiceSerializer(rows, many=True).data,
                "truncated": False,
                "next_cursor": next_cursor,
            }

        key = {
            "bbox": bbox.extent if bbox is not None else None,
            "cat": slugs,
            "q": q,
            "from": origin,
            "fields": fields,
            "cursor": cursor,
            "limit": limit,
        }
        data, hit = CacheService.get_or_set("list", key, produce)
        return with_cache_header(data, hit)


class NearbyServices(APIView):
    """GET /services/nearby/ — within radius, nearest first, with distance_km."""

    authentication_classes = []
    throttle_classes = [SearchThrottle]

    def get(self, request):
        qp = request.query_params
        lat, lng = P.parse_latlng(qp)
        radius = P.parse_radius(qp.get("radius_km"))
        slugs = P.parse_slugs(qp.get("category"))
        limit = P.parse_limit(qp.get("limit"), settings.NEARBY_DEFAULT_LIMIT, settings.NEARBY_MAX_LIMIT)
        cursor = qp.get("cursor") or None
        category_ids = CategoryService.expand(slugs) if slugs else None
        # Cache key rounds the point to ~11 m so repeat searches share entries (documented trade-off, F8).
        key_lat, key_lng = round(lat, 4), round(lng, 4)
        key_radius = round(radius, 1)

        def produce():
            qs = ServiceRepository.nearby(key_lat, key_lng, key_radius, category_ids)
            rows = ServiceRepository.page_nearby(qs, cursor, limit)
            more = len(rows) > limit
            rows = rows[:limit]
            next_cursor = encode_cursor([rows[-1].distance.m, str(rows[-1].id)]) if more and rows else None
            count = qs.count() if not cursor else None
            return {
                "count": count,
                "radius_km": key_radius,
                "results": ServiceSerializer(rows, many=True).data,
                "next_cursor": next_cursor,
            }

        key = {"lat": key_lat, "lng": key_lng, "r": key_radius, "cat": slugs, "limit": limit, "cursor": cursor}
        data, hit = CacheService.get_or_set("nearby", key, produce)
        return with_cache_header(data, hit)


class PublicServiceDetail(APIView):
    authentication_classes = []
    throttle_classes = [PublicThrottle]

    def get(self, request, pk):
        pk = parse_uuid(pk)
        origin = P.parse_latlng(request.query_params, required=False)

        def produce():
            svc = ServiceRepository.get_active(pk, point(*origin) if origin else None)
            return ServiceSerializer(svc).data if svc else None

        key = {"id": str(pk), "origin": origin}
        data, hit = CacheService.get_or_set("detail", key, produce)
        if data is None:
            raise Http404
        return with_cache_header(data, hit)


# ---------------------------------------------------------------- admin


class AdminPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100


ORDERINGS = {
    "name": "name",
    "-name": "-name",
    "created": "created_at",
    "-created": "-created_at",
    "updated": "updated_at",
    "-updated": "-updated_at",
    "rating": "rating",
    "-rating": "-rating",
}


def admin_queryset(qp):
    qs = Service.objects.select_related("primary_category").prefetch_related("categories")
    status_ = qp.get("status", "active")
    if status_ == "active":
        qs = qs.filter(is_active=True)
    elif status_ == "deleted":
        qs = qs.filter(is_active=False)
    elif status_ == "needs_category":  # CAT-9
        qs = qs.filter(Q(primary_category__is_active=False) | Q(primary_category__merged_into__isnull=False))
    q = (qp.get("q") or "").strip()
    if q:
        qs = qs.filter(name__icontains=q[:200])
    slugs = P.parse_slugs(qp.get("category"))
    if slugs:
        cats = Category.objects.filter(slug__in=slugs)
        qs = qs.filter(categories__in=cats).distinct()
    return qs.order_by(ORDERINGS.get(qp.get("ordering", "-updated"), "-updated_at"), "id")


class AdminServiceListCreate(JSONBodyLimitMixin, APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get(self, request):
        paginator = AdminPagination()
        page = paginator.paginate_queryset(admin_queryset(request.query_params), request, view=self)
        return paginator.get_paginated_response(AdminServiceSerializer(page, many=True).data)

    def post(self, request):
        ser = ServiceWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        data.pop("version", None)
        service = ServiceService.create(data)
        dup = ServiceService.duplicate_of(
            service.name, service.primary_category, service.latitude, service.longitude, service.pk
        )
        body = AdminServiceSerializer(Service.objects.get(pk=service.pk)).data
        if dup:  # CRUD-3: warning only
            body["warnings"] = [{"code": "possible_duplicate", "id": str(dup.pk), "name": dup.name}]
        return Response(body, status=status.HTTP_201_CREATED)


class AdminServiceDetail(JSONBodyLimitMixin, APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get_object(self, pk):
        try:
            return Service.objects.select_related("primary_category").get(pk=parse_uuid(pk))
        except Service.DoesNotExist as exc:
            raise Http404 from exc

    def get(self, request, pk):
        return Response(AdminServiceSerializer(self.get_object(pk)).data)

    def patch(self, request, pk):
        service = self.get_object(pk)
        ser = ServicePatchSerializer(data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        updated = ServiceService.update(service, dict(ser.validated_data))
        return Response(AdminServiceSerializer(Service.objects.get(pk=updated.pk)).data)

    put = patch

    def delete(self, request, pk):
        ServiceService.soft_delete(self.get_object(pk))
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminServiceRestore(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def post(self, request, pk):
        try:
            service = Service.objects.get(pk=parse_uuid(pk))
        except Service.DoesNotExist as exc:
            raise Http404 from exc
        ServiceService.restore(service)
        return Response(AdminServiceSerializer(Service.objects.get(pk=service.pk)).data)


class _Echo:
    def write(self, value):
        return value


def safe_cell(value):
    """BU-12: stop spreadsheets from evaluating cells as formulas."""
    text = "" if value is None else str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@") else text


EXPORT_HEADER = ["name", "category", "additional_categories", "latitude", "longitude", "rating", "metadata"]


class AdminServiceExport(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get(self, request):
        import json

        qs = admin_queryset(request.query_params)
        writer = csv.writer(_Echo())

        def rows():
            yield writer.writerow(EXPORT_HEADER)
            for s in qs.iterator(chunk_size=500):
                extra = "|".join(sorted(c.slug for c in s.categories.all() if c.pk != s.primary_category_id))
                yield writer.writerow(
                    [
                        safe_cell(s.name),
                        s.primary_category.slug,
                        extra,
                        s.latitude,
                        s.longitude,
                        "" if s.rating is None else s.rating,
                        safe_cell(json.dumps(s.metadata, ensure_ascii=False)) if s.metadata else "",
                    ]
                )

        resp = StreamingHttpResponse(rows(), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="services-export.csv"'
        return resp


class AdminStats(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get(self, request):
        from apps.reports.models import ServiceReport

        active = Service.objects.filter(is_active=True)
        week_ago = timezone.now() - timedelta(days=7)
        per_category = (
            Category.objects.filter(is_active=True, merged_into__isnull=True)
            .annotate(count=Count("service_links", filter=Q(service_links__service__is_active=True), distinct=True))
            .values("slug", "name", "color", "count")
        )
        recent = Service.objects.select_related("primary_category").order_by("-updated_at")[:10]
        return Response(
            {
                "total_active": active.count(),
                "added_last_7_days": active.filter(created_at__gte=week_ago).count(),
                "deleted": Service.objects.filter(is_active=False).count(),
                "open_reports": ServiceReport.objects.filter(status="open").count(),
                "per_category": list(per_category),
                "recent": [
                    {
                        "id": str(s.pk),
                        "name": s.name,
                        "category": s.primary_category.slug,
                        "is_active": s.is_active,
                        "updated_at": s.updated_at,
                    }
                    for s in recent
                ],
            }
        )
