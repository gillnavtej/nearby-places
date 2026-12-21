import uuid

from django.contrib.gis.db import models as gis
from django.contrib.postgres.indexes import GinIndex
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class ServiceQuerySet(models.QuerySet):
    def active(self):
        return self.filter(is_active=True, primary_category__is_active=True, primary_category__merged_into__isnull=True)


class Service(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    location = gis.PointField(geography=True, srid=4326, spatial_index=True)
    primary_category = models.ForeignKey("catalog.Category", on_delete=models.PROTECT, related_name="primary_services")
    categories = models.ManyToManyField("catalog.Category", through="ServiceCategory", related_name="services")
    rating = models.DecimalField(
        max_digits=2,
        decimal_places=1,
        null=True,
        blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(5)],
    )
    metadata = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = ServiceQuerySet.as_manager()

    class Meta:
        ordering = ["name", "id"]
        indexes = [
            GinIndex(name="service_name_trgm", fields=["name"], opclasses=["gin_trgm_ops"]),
            models.Index(fields=["is_active", "primary_category"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(rating__isnull=True) | (models.Q(rating__gte=0) & models.Q(rating__lte=5)),
                name="service_rating_0_5",
            )
        ]

    def __str__(self):
        return self.name

    @property
    def latitude(self):
        return round(self.location.y, 6)

    @property
    def longitude(self):
        return round(self.location.x, 6)


class ServiceCategory(models.Model):
    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name="category_links")
    category = models.ForeignKey("catalog.Category", on_delete=models.PROTECT, related_name="service_links")
    is_primary = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["service", "category"], name="service_category_unique"),
            models.UniqueConstraint(
                fields=["service"], condition=models.Q(is_primary=True), name="service_one_primary"
            ),
        ]
        indexes = [models.Index(fields=["category", "service"])]

    def __str__(self):
        return f"{self.service_id} → {self.category_id}{' (primary)' if self.is_primary else ''}"
