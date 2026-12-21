from django.conf import settings
from django.db import models


class BulkUploadJob(models.Model):
    STATUSES = [
        ("queued", "Queued"),
        ("processing", "Processing"),
        ("completed", "Completed"),
        ("failed", "Failed"),
    ]
    file_name = models.CharField(max_length=255)
    file_format = models.CharField(max_length=4)  # csv | json
    file_hash = models.CharField(max_length=64, db_index=True)
    payload = models.TextField()
    unknown_categories = models.CharField(max_length=10, default="create")  # create | reject
    status = models.CharField(max_length=12, choices=STATUSES, default="queued", db_index=True)
    total = models.PositiveIntegerField(default=0)
    processed = models.PositiveIntegerField(default=0)
    imported = models.PositiveIntegerField(default=0)
    duplicates = models.PositiveIntegerField(default=0)
    failed = models.PositiveIntegerField(default=0)
    errors = models.JSONField(default=list, blank=True)
    warnings = models.JSONField(default=list, blank=True)
    categories_created = models.JSONField(default=list, blank=True)
    error_message = models.TextField(blank=True, default="")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Import #{self.pk} {self.file_name} ({self.status})"
