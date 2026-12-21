"""Query-parameter parsing shared by public and admin views (NB-1, NB-9, SS-2, SS-11)."""

import re

from django.conf import settings
from rest_framework import serializers

_NUM = re.compile(r"^-?\d+(\.\d+)?$")


def parse_coord(raw, name, lo, hi):
    if raw is None or raw == "":
        raise serializers.ValidationError({name: ["This parameter is required."]})
    raw = str(raw).strip()
    if not _NUM.match(raw):
        raise serializers.ValidationError({name: ["Use a decimal number with a dot, e.g. 18.5204."]})
    value = round(float(raw), 6)
    if not lo <= value <= hi:
        raise serializers.ValidationError({name: [f"Must be between {lo} and {hi}."]})
    return value


def parse_latlng(params, lat_key="lat", lng_key="lng", required=True):
    if not required and not params.get(lat_key) and not params.get(lng_key):
        return None
    return parse_coord(params.get(lat_key), lat_key, -90, 90), parse_coord(params.get(lng_key), lng_key, -180, 180)


def parse_pair(raw, name):
    if not raw:
        return None
    parts = [p for p in re.split(r"[,\s]+", raw.strip()) if p]
    if len(parts) != 2:
        raise serializers.ValidationError({name: ["Use lat,lng."]})
    return parse_coord(parts[0], name, -90, 90), parse_coord(parts[1], name, -180, 180)


def parse_radius(raw):
    if raw in (None, ""):
        raise serializers.ValidationError({"radius_km": ["This parameter is required."]})
    try:
        value = float(raw)
    except ValueError as exc:
        raise serializers.ValidationError({"radius_km": ["Must be a number."]}) from exc
    if not 0.1 <= value <= settings.MAX_RADIUS_KM:
        raise serializers.ValidationError(
            {"radius_km": [f"Radius must be between 0.1 and {settings.MAX_RADIUS_KM:g} km."]}
        )
    return value


def parse_limit(raw, default, maximum):
    if raw in (None, ""):
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise serializers.ValidationError({"limit": ["Must be a whole number."]}) from exc
    if not 1 <= value <= maximum:
        raise serializers.ValidationError({"limit": [f"Must be between 1 and {maximum}."]})
    return value


def parse_slugs(raw):
    if not raw:
        return []
    return sorted({s.strip() for s in raw.split(",") if s.strip()})


def parse_q(raw):
    if raw is None:
        return None
    q = " ".join(raw.split())
    if not q:
        return None
    if len(q) > 200:
        raise serializers.ValidationError({"q": ["Search is too long (max 200 characters)."]})
    if len(q) < 2:
        raise serializers.ValidationError({"q": ["Type at least 2 characters."]})
    return q
