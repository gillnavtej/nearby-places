"""Place search via Nominatim, within its usage policy:
1 request/second for the whole app, identifying User-Agent, results cached, no autocomplete
(the frontend calls this only on explicit submit), feature flag to switch off."""

import logging
import re
import time

import requests
from django.conf import settings
from django.core.cache import cache

from apps.core.exceptions import GeocoderUnavailable

logger = logging.getLogger(__name__)
SLOT_KEY = "geo:slot"


def normalise(q):
    return re.sub(r"\s+", " ", q.strip().lower())


def _acquire_slot(max_wait=2.0):
    """Global 1 req/s token: SET NX with 1 s expiry; wait up to 2 s (SS-9)."""
    deadline = time.monotonic() + max_wait
    while time.monotonic() < deadline:
        try:
            if cache.add(SLOT_KEY, 1, timeout=1):
                return True
        except Exception:
            return True  # Redis down: proceed, the per-IP throttle still applies
        time.sleep(0.1)
    return False


class GeocodeService:
    @staticmethod
    def search(q):
        if not settings.GEOCODING_ENABLED:
            raise GeocoderUnavailable()
        key = f"geo:{normalise(q)}"
        cached = cache.get(key)
        if cached is not None:
            return cached, True
        if not _acquire_slot():
            raise GeocoderUnavailable("Place search is busy, try again.", code="geocoder_busy")
        params = {"q": q, "format": "jsonv2", "limit": 5, "addressdetails": 0}
        if settings.GEOCODER_COUNTRY_CODES:
            params["countrycodes"] = settings.GEOCODER_COUNTRY_CODES
        try:
            resp = requests.get(
                settings.GEOCODER_URL,
                params=params,
                headers={"User-Agent": settings.GEOCODER_USER_AGENT, "Accept-Language": "en"},
                timeout=settings.GEOCODER_TIMEOUT,
            )
            resp.raise_for_status()
            raw = resp.json()
        except (requests.RequestException, ValueError) as exc:
            logger.warning("geocoder_failed", extra={"data": {"error": str(exc)}})
            raise GeocoderUnavailable() from exc
        results = []
        for item in raw[:5]:
            name = item.get("name") or item.get("display_name", "").split(",")[0]
            address = ", ".join(p.strip() for p in item.get("display_name", "").split(",")[1:4])
            try:
                results.append({"name": name, "address": address, "lat": float(item["lat"]), "lng": float(item["lon"])})
            except (KeyError, ValueError):
                continue
        cache.set(key, results, timeout=settings.CACHE_TTL["geocode"])
        return results, False
