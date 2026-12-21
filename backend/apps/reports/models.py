from django.db import models


class ServiceReport(models.Model):
    REASONS = [
        ("closed", "Closed"),
        ("wrong_location", "Wrong location"),
        ("wrong_details", "Wrong details"),
        ("other", "Other"),
    ]
    STATUSES = [("open", "Open"), ("resolved", "Resolved"), ("dismissed", "Dismissed")]

    service = models.ForeignKey("services.Service", on_delete=models.CASCADE, related_name="reports")
    reason = models.CharField(max_length=20, choices=REASONS)
    note = models.CharField(max_length=500, blank=True, default="")
    ip_hash = models.CharField(max_length=64, db_index=True)
    status = models.CharField(max_length=10, choices=STATUSES, default="open", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Report #{self.pk} {self.reason} ({self.status})"
