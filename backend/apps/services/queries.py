"""Repository layer: the only place that builds ORM / spatial queries for services."""

from django.contrib.gis.db.models.functions import Distance
from django.contrib.gis.geos import Point, Polygon
from django.contrib.gis.measure import D
from django.db.models import Exists, OuterRef, Q
from rest_framework import serializers

from apps.core.pagination import decode_cursor

from .models import Service, ServiceCategory


def parse_bbox(raw):
    if not raw:
        return None
    try:
        min_lng, min_lat, max_lng, max_lat = (float(x) for x in raw.split(","))
    except ValueError as exc:
        raise serializers.ValidationError({"bbox": ["Use minLng,minLat,maxLng,maxLat."]}) from exc
    # LOC-7: clamp to valid ranges; no antimeridian crossing.
    min_lng, max_lng = max(min_lng, -180), min(max_lng, 180)
    min_lat, max_lat = max(min_lat, -90), min(max_lat, 90)
    if min_lng >= max_lng or min_lat >= max_lat:
        raise serializers.ValidationError({"bbox": ["Box has no area."]})
    return Polygon.from_bbox((min_lng, min_lat, max_lng, max_lat))


def point(lat, lng):
    return Point(float(lng), float(lat), srid=4326)


def filter_categories(qs, category_ids):
    if category_ids:
        qs = qs.filter(Exists(ServiceCategory.objects.filter(service_id=OuterRef("pk"), category_id__in=category_ids)))
    return qs


def base_qs():
    return Service.objects.active().select_related("primary_category").prefetch_related("categories")


class ServiceRepository:
    @staticmethod
    def nearby(lat, lng, radius_km, category_ids=None):
        origin = point(lat, lng)
        qs = base_qs().filter(location__dwithin=(origin, D(km=radius_km)))
        qs = filter_categories(qs, category_ids)
        return qs.annotate(distance=Distance("location", origin)).order_by("distance", "id")

    @staticmethod
    def page_nearby(qs, cursor, limit):
        values = decode_cursor(cursor)
        if values:
            try:
                last_m, last_id = float(values[0]), str(values[1])
            except (ValueError, IndexError, TypeError) as exc:
                raise serializers.ValidationError({"cursor": ["Invalid cursor."]}) from exc
            qs = qs.filter(Q(distance__gt=D(m=last_m)) | Q(distance=D(m=last_m), id__gt=last_id))
        return list(qs[: limit + 1])

    @staticmethod
    def in_bbox(bbox, category_ids=None, q=None, origin=None):
        qs = base_qs()
        if bbox is not None:
            qs = qs.filter(location__intersects=bbox)
        qs = filter_categories(qs, category_ids)
        for token in (q or "").split()[:8]:  # every word must match: "city hosp"
            qs = qs.filter(name__icontains=token)
        if origin is not None:
            qs = qs.annotate(distance=Distance("location", origin))
        return qs.order_by("name", "id")

    @staticmethod
    def page_by_name(qs, cursor, limit):
        values = decode_cursor(cursor)
        if values:
            try:
                last_name, last_id = str(values[0]), str(values[1])
            except (IndexError, TypeError) as exc:
                raise serializers.ValidationError({"cursor": ["Invalid cursor."]}) from exc
            qs = qs.filter(Q(name__gt=last_name) | Q(name=last_name, id__gt=last_id))
        return list(qs[: limit + 1])

    @staticmethod
    def get_active(pk, origin=None):
        qs = base_qs().filter(pk=pk)
        if origin is not None:
            qs = qs.annotate(distance=Distance("location", origin))
        return qs.first()

    @staticmethod
    def similar_nearby(service, radius_m=50):
        return (
            Service.objects.filter(
                is_active=True,
                primary_category=service.primary_category,
                name__iexact=service.name.strip(),
                location__dwithin=(service.location, D(m=radius_m)),
            )
            .exclude(pk=service.pk)
            .first()
        )
