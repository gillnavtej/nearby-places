from django.db.models import Count, Q
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.cache import CacheService
from apps.core.mixins import JSONBodyLimitMixin
from apps.core.permissions import IsStaff
from apps.core.throttles import AdminThrottle, PublicThrottle

from .models import Category
from .serializers import CategoryAdminSerializer, CategoryPublicSerializer
from .services import CategoryService


class PublicCategoryList(APIView):
    """Active categories with counts of active services (optionally within a bbox)."""

    throttle_classes = [PublicThrottle]
    authentication_classes = []

    def get(self, request):
        from apps.services.queries import parse_bbox

        bbox = parse_bbox(request.query_params.get("bbox"))

        def produce():
            svc_filter = Q(service_links__service__is_active=True)
            if bbox is not None:
                svc_filter &= Q(service_links__service__location__intersects=bbox)
            qs = (
                CategoryService.active_qs()
                .annotate(count=Count("service_links__service", filter=svc_filter, distinct=True))
                .select_related("parent")
            )
            data = CategoryPublicSerializer(qs, many=True).data
            # A group's count covers its own services and its children's, each service once.
            from apps.services.models import Service

            for item in data:
                children = [c["slug"] for c in data if c["group"] == item["slug"]]
                if children:
                    svc = Service.objects.active().filter(categories__slug__in=children + [item["slug"]])
                    if bbox is not None:
                        svc = svc.filter(location__intersects=bbox)
                    item["count"] = svc.distinct().count()
            return data

        params = {"bbox": bbox.extent if bbox is not None else None}
        data, hit = CacheService.get_or_set("categories", params, produce)
        resp = Response({"results": data})
        resp["X-Cache"] = "HIT" if hit else "MISS"
        return resp


def admin_category_qs():
    return (
        Category.objects.filter(merged_into__isnull=True)
        .annotate(service_count=Count("service_links", distinct=True))
        .select_related("parent")
    )


class AdminCategoryListCreate(JSONBodyLimitMixin, generics.ListCreateAPIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]
    serializer_class = CategoryAdminSerializer
    pagination_class = None

    def get_queryset(self):
        return admin_category_qs()

    def create(self, request, *args, **kwargs):
        ser = self.get_serializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        cat = CategoryService.create(d["name"], d.get("parent"), d.get("icon", ""), d.get("color", ""))
        return Response(self.get_serializer(admin_category_qs().get(pk=cat.pk)).data, status=status.HTTP_201_CREATED)


class AdminCategoryDetail(JSONBodyLimitMixin, generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]
    serializer_class = CategoryAdminSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return admin_category_qs()

    def update(self, request, *args, **kwargs):
        cat = self.get_object()
        ser = self.get_serializer(cat, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        CategoryService.update(cat, **ser.validated_data)
        return Response(self.get_serializer(admin_category_qs().get(pk=cat.pk)).data)

    def destroy(self, request, *args, **kwargs):
        CategoryService.delete(self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminCategoryMerge(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def post(self, request, slug):
        source = generics.get_object_or_404(Category, slug=slug, merged_into__isnull=True)
        target = generics.get_object_or_404(Category, slug=request.data.get("into", ""), merged_into__isnull=True)
        CategoryService.merge(source, target)
        return Response(CategoryAdminSerializer(admin_category_qs().get(pk=target.pk)).data)
