import json
from decimal import Decimal, InvalidOperation

from rest_framework import serializers

from apps.catalog.serializers import CategoryMiniSerializer

from .models import Service


def round_km(distance):
    return round(distance.km, 2) if distance is not None else None


class MarkerSerializer(serializers.ModelSerializer):
    """Slim payload for map markers (G5)."""

    primary_category = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    lat = serializers.FloatField(source="latitude")
    lng = serializers.FloatField(source="longitude")
    rating = serializers.FloatField(allow_null=True)

    class Meta:
        model = Service
        fields = ["id", "name", "primary_category", "lat", "lng", "rating"]


class ServiceSerializer(serializers.ModelSerializer):
    primary_category = CategoryMiniSerializer(read_only=True)
    categories = serializers.SerializerMethodField()
    latitude = serializers.FloatField()
    longitude = serializers.FloatField()
    rating = serializers.FloatField(allow_null=True)
    distance_km = serializers.SerializerMethodField()

    class Meta:
        model = Service
        fields = [
            "id",
            "name",
            "latitude",
            "longitude",
            "primary_category",
            "categories",
            "rating",
            "metadata",
            "distance_km",
            "created_at",
            "updated_at",
        ]

    def get_categories(self, obj) -> list[str]:
        return sorted(c.slug for c in obj.categories.all())

    def get_distance_km(self, obj) -> float | None:
        return round_km(getattr(obj, "distance", None))


class AdminServiceSerializer(ServiceSerializer):
    class Meta(ServiceSerializer.Meta):
        fields = ServiceSerializer.Meta.fields + ["is_active", "version"]


def validate_rating(value):
    if value in (None, ""):
        return None
    try:
        dec = Decimal(str(value))
    except InvalidOperation as exc:
        raise serializers.ValidationError("Use one decimal between 0 and 5.") from exc
    if dec < 0 or dec > 5 or dec.as_tuple().exponent < -1:
        raise serializers.ValidationError("Use one decimal between 0 and 5.")
    return dec


class ServiceWriteSerializer(serializers.Serializer):
    """Read-only fields (id, created_at, version, is_active) are simply not accepted (SEC-1)."""

    name = serializers.CharField(max_length=250, trim_whitespace=True)
    primary_category = serializers.CharField(max_length=100)
    additional_categories = serializers.ListField(
        child=serializers.CharField(max_length=100), required=False, default=list
    )
    latitude = serializers.FloatField(min_value=-90, max_value=90)
    longitude = serializers.FloatField(min_value=-180, max_value=180)
    rating = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    metadata = serializers.JSONField(required=False, default=dict)
    version = serializers.IntegerField(required=False)

    def validate_name(self, value):
        value = " ".join(value.split())
        if not 2 <= len(value) <= 200:
            raise serializers.ValidationError("Use 2\u2013200 characters.")
        return value

    def validate_rating(self, value):
        return validate_rating(value)

    def validate_metadata(self, value):
        if value in (None, ""):
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError("Metadata must be a JSON object.")
        if len(json.dumps(value)) > 10 * 1024:
            raise serializers.ValidationError("Metadata is larger than 10 KB.")
        return value

    def validate(self, attrs):
        attrs["latitude"] = round(attrs["latitude"], 6)
        attrs["longitude"] = round(attrs["longitude"], 6)
        return attrs


class ServicePatchSerializer(ServiceWriteSerializer):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in self.fields.values():
            field.required = False

    def validate(self, attrs):
        if ("latitude" in attrs) != ("longitude" in attrs):
            raise serializers.ValidationError("Send latitude and longitude together.")
        if "latitude" in attrs:
            attrs = super().validate(attrs)
        return attrs
