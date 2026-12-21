import hashlib
from datetime import timedelta

from django.conf import settings
from django.db.models import Count
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.mixins import JSONBodyLimitMixin
from apps.core.permissions import IsStaff
from apps.core.throttles import AdminThrottle, ReportThrottle
from apps.services.models import Service
from apps.services.views import parse_uuid

from .models import ServiceReport


class ReportCreateSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(choices=[r[0] for r in ServiceReport.REASONS])
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class ReportSerializer(serializers.ModelSerializer):
    service_id = serializers.UUIDField(source="service.id", read_only=True)
    service_name = serializers.CharField(source="service.name", read_only=True)
    service_active = serializers.BooleanField(source="service.is_active", read_only=True)
    reports_for_service = serializers.IntegerField(read_only=True, default=1)

    class Meta:
        model = ServiceReport
        fields = [
            "id",
            "service_id",
            "service_name",
            "service_active",
            "reason",
            "note",
            "status",
            "created_at",
            "resolved_at",
            "reports_for_service",
        ]


def ip_hash(request, service_id):
    from rest_framework.throttling import BaseThrottle

    ident = BaseThrottle().get_ident(request)
    raw = f"{settings.REPORT_IP_SALT}:{ident}:{service_id}"
    return hashlib.sha256(raw.encode()).hexdigest()


class ReportCreate(JSONBodyLimitMixin, APIView):
    authentication_classes = []
    throttle_classes = [ReportThrottle]

    def post(self, request, pk):
        service = Service.objects.filter(pk=parse_uuid(pk), is_active=True).first()
        if not service:  # REP-1
            raise Http404
        ser = ReportCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        digest = ip_hash(request, service.pk)
        since = timezone.now() - timedelta(hours=24)
        if ServiceReport.objects.filter(service=service, ip_hash=digest, created_at__gte=since).exists():
            return Response({"status": "already_reported", "message": "Already reported \u2014 thanks."})  # REP-3
        ServiceReport.objects.create(service=service, ip_hash=digest, **ser.validated_data)
        return Response(
            {"status": "received", "message": "Thanks \u2014 we'll check this listing."},
            status=status.HTTP_201_CREATED,
        )


class AdminReportList(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get(self, request):
        st = request.query_params.get("status", "open")
        qs = ServiceReport.objects.select_related("service")
        if st in ("open", "resolved", "dismissed"):
            qs = qs.filter(status=st)
        counts = dict(ServiceReport.objects.filter(status="open").values_list("service_id").annotate(n=Count("id")))
        paginator = PageNumberPagination()
        paginator.page_size = 25
        page = paginator.paginate_queryset(qs, request, view=self)
        for r in page:
            r.reports_for_service = counts.get(r.service_id, 1)  # REP-5
        return paginator.get_paginated_response(ReportSerializer(page, many=True).data)


class AdminReportDetail(JSONBodyLimitMixin, APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def patch(self, request, pk):
        report = ServiceReport.objects.filter(pk=pk).select_related("service").first()
        if not report:
            raise Http404
        new_status = request.data.get("status")
        if new_status not in ("open", "resolved", "dismissed"):
            raise serializers.ValidationError({"status": ["Use open, resolved or dismissed."]})
        report.status = new_status
        report.resolved_at = None if new_status == "open" else timezone.now()
        report.save(update_fields=["status", "resolved_at"])
        return Response(ReportSerializer(report).data)


def dismiss_reports_for(service_id):
    ServiceReport.objects.filter(service_id=service_id, status="open").update(
        status="dismissed", resolved_at=timezone.now()
    )
