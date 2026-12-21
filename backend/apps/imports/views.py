import csv
import hashlib
import io
import logging
import threading

from django.conf import settings
from django.db import close_old_connections, transaction
from django.http import Http404, HttpResponse
from rest_framework import serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.exceptions import DomainError, PayloadTooLarge
from apps.core.permissions import IsStaff
from apps.core.throttles import AdminThrottle, BulkThrottle
from apps.services.views import safe_cell

from .models import BulkUploadJob
from .parsers import FileProblem, decode, detect_format, parse

logger = logging.getLogger(__name__)


class JobSerializer(serializers.ModelSerializer):
    uploaded_by = serializers.CharField(source="uploaded_by.username", default=None, read_only=True)

    class Meta:
        model = BulkUploadJob
        exclude = ["payload"]


class JobSummarySerializer(JobSerializer):
    class Meta(JobSerializer.Meta):
        exclude = ["payload", "errors"]


def _run_in_thread(job_id):
    from .processor import run_job

    def target():
        close_old_connections()
        try:
            run_job(job_id)
        finally:
            close_old_connections()

    threading.Thread(target=target, daemon=True).start()


def enqueue(job_id):
    if settings.CELERY_TASK_ALWAYS_EAGER:
        from .processor import run_job

        run_job(job_id)
        return
    if settings.IMPORTS_RUN_INLINE:
        _run_in_thread(job_id)
        return
    try:
        from .tasks import run_import_job

        run_import_job.apply_async(args=[job_id], retry=False)
    except Exception:  # broker down: run in-process so the upload still completes
        logger.warning("celery_unavailable_running_inline")
        _run_in_thread(job_id)


class BulkUploadView(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [BulkThrottle]
    parser_classes = [MultiPartParser]

    def post(self, request):
        upload = request.FILES.get("file")
        if not upload:
            raise serializers.ValidationError({"file": ["Choose a CSV or JSON file."]})
        if upload.size > settings.BULK_MAX_BYTES:
            raise PayloadTooLarge("File is larger than 5 MB.", details={"max_bytes": settings.BULK_MAX_BYTES})
        raw = upload.read()
        try:
            text = decode(raw)
            fmt = detect_format(upload.name, text)
            rows, warnings = parse(text, fmt)
        except FileProblem as exc:
            raise DomainError(exc.message, code=exc.code, details=exc.details) from exc
        if len(rows) > settings.BULK_MAX_ROWS:
            raise PayloadTooLarge(f"File has {len(rows)} rows; the limit is {settings.BULK_MAX_ROWS:,}.")
        option = request.data.get("unknown_categories", "create")
        if option not in ("create", "reject"):
            option = "create"
        digest = hashlib.sha256(raw).hexdigest()
        previous = BulkUploadJob.objects.filter(file_hash=digest, status="completed").first()
        if previous:  # BU-7
            warnings.append({"code": "already_imported", "job_id": previous.pk, "at": previous.created_at.isoformat()})
        job = BulkUploadJob.objects.create(
            file_name=upload.name[:255],
            file_format=fmt,
            file_hash=digest,
            payload=text,
            unknown_categories=option,
            total=len(rows),
            warnings=warnings,
            uploaded_by=request.user,
        )
        transaction.on_commit(lambda: enqueue(job.pk))
        return Response(JobSummarySerializer(job).data, status=status.HTTP_202_ACCEPTED)


class JobList(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get(self, request):
        jobs = BulkUploadJob.objects.select_related("uploaded_by").defer("payload")[:20]
        return Response({"results": JobSummarySerializer(jobs, many=True).data})


class JobDetail(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get(self, request, pk):
        job = BulkUploadJob.objects.select_related("uploaded_by").defer("payload").filter(pk=pk).first()
        if not job:
            raise Http404
        return Response(JobSerializer(job).data)


class JobErrorsCSV(APIView):
    permission_classes = [IsStaff]
    throttle_classes = [AdminThrottle]

    def get(self, request, pk):
        job = BulkUploadJob.objects.filter(pk=pk).first()
        if not job:
            raise Http404
        rows, _ = parse(job.payload, job.file_format)
        by_line = {r["line"]: r for r in rows}
        out = io.StringIO()
        writer = csv.writer(out)
        cols = ["name", "category", "additional_categories", "latitude", "longitude", "rating", "metadata"]
        writer.writerow(["line", *cols, "error"])
        for err in job.errors:
            row = by_line.get(err["line"], {})
            writer.writerow(
                [err["line"], *[safe_cell(row.get(c, "")) for c in cols], f"{err['column']}: {err['reason']}"]
            )
        resp = HttpResponse(out.getvalue(), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="import-{job.pk}-errors.csv"'
        return resp
