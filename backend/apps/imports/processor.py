"""Validates and imports rows in batches of 500; one bad row never blocks the others."""

import json
import logging
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils import timezone

from apps.catalog.services import CategoryService, normalise
from apps.core.cache import CacheService
from apps.services.models import Service, ServiceCategory
from apps.services.queries import point

from .models import BulkUploadJob
from .parsers import parse

logger = logging.getLogger(__name__)
BATCH = 500
MAX_STORED_ERRORS = 2000


def _err(row, column, reason):
    return {"line": row.get("line"), "column": column, "reason": reason, "name": str(row.get("name", ""))[:200]}


def _coord(value, lo, hi):
    if isinstance(value, (int, float)):
        v = float(value)
    else:
        s = str(value or "").strip()
        if not s or "," in s:
            raise ValueError
        v = float(s)
    if not lo <= v <= hi:
        raise ValueError
    return round(v, 6)


def _additional(value):
    if value in (None, ""):
        return []
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    return [v.strip() for v in str(value).split("|") if v.strip()]


def validate_row(row, table, job, created):
    """Returns (clean dict, error) for one row."""
    if row.get("_invalid"):
        return None, _err(row, "", row["_invalid"])
    name = " ".join(str(row.get("name") or "").split())
    if not 2 <= len(name) <= 200:
        return None, _err(row, "name", "Name must be 2\u2013200 characters.")
    try:
        lat = _coord(row.get("latitude"), -90, 90)
    except (TypeError, ValueError):
        return None, _err(row, "latitude", f"latitude {row.get('latitude')!r} is not between -90 and 90")
    try:
        lng = _coord(row.get("longitude"), -180, 180)
    except (TypeError, ValueError):
        return None, _err(row, "longitude", f"longitude {row.get('longitude')!r} is not between -180 and 180")

    def resolve(value, column):
        cat = CategoryService.resolve(value, table)
        if cat and cat.is_active:
            return cat, None
        if not str(value or "").strip():
            return None, _err(row, column, "Category is required.")
        if job.unknown_categories == "reject":
            return None, _err(row, column, f"Unknown category {value!r}.")
        cat = CategoryService.create(str(value).strip().title(), from_import=True)
        for key in (cat.slug, cat.name):
            table[normalise(key)] = cat
        created.append(cat.slug)
        return cat, None

    primary, error = resolve(row.get("category"), "category")
    if error:
        return None, error
    extra = []
    for value in _additional(row.get("additional_categories")):
        cat, error = resolve(value, "additional_categories")
        if error:
            return None, error
        if cat.pk != primary.pk and cat not in extra:
            extra.append(cat)
    rating = row.get("rating")
    if rating in (None, ""):
        rating = None
    else:
        try:
            rating = Decimal(str(rating))
            if rating < 0 or rating > 5 or rating.as_tuple().exponent < -1:
                raise InvalidOperation
        except InvalidOperation:
            return None, _err(row, "rating", f"rating {row.get('rating')!r} must be 0\u20135 with one decimal")
    metadata = row.get("metadata") or {}
    if isinstance(metadata, str):
        try:
            metadata = json.loads(metadata) if metadata.strip() else {}
        except json.JSONDecodeError:
            return None, _err(row, "metadata", "metadata is not valid JSON")
    if not isinstance(metadata, dict):
        return None, _err(row, "metadata", "metadata must be a JSON object")
    if len(json.dumps(metadata)) > 10 * 1024:
        return None, _err(row, "metadata", "metadata is larger than 10 KB")
    return {
        "name": name,
        "lat": lat,
        "lng": lng,
        "primary": primary,
        "extra": extra,
        "rating": rating,
        "metadata": metadata,
    }, None


def dup_key(name, category_id, lat, lng):
    return (name.lower(), category_id, round(lat, 5), round(lng, 5))


def existing_keys(clean_rows):
    """Duplicates against existing active services (BU-6/F4): name + primary + coords to 5 dp."""
    names = {c["name"] for c in clean_rows}
    keys = set()
    for s in Service.objects.filter(is_active=True, name__in=names).only("name", "primary_category_id", "location"):
        keys.add(dup_key(s.name, s.primary_category_id, s.location.y, s.location.x))
    return keys


def run_job(job_id):
    job = BulkUploadJob.objects.get(pk=job_id)
    if job.status in ("completed", "failed"):
        return
    job.status = "processing"
    job.save(update_fields=["status"])
    try:
        rows, _ = parse(job.payload, job.file_format)
        job.total = len(rows)
        job.save(update_fields=["total"])
        table = CategoryService.lookup_table()
        created, errors = [], []
        for start in range(0, len(rows), BATCH):
            batch = rows[start : start + BATCH]
            clean = []
            for row in batch:
                c, error = validate_row(row, table, job, created)
                if error:
                    errors.append(error)
                else:
                    clean.append(c)
            seen = existing_keys(clean)
            to_create = []
            for c in clean:
                key = dup_key(c["name"], c["primary"].pk, c["lat"], c["lng"])
                if key in seen:
                    job.duplicates += 1
                    continue
                seen.add(key)
                to_create.append(c)
            with transaction.atomic():
                services = Service.objects.bulk_create(
                    [
                        Service(
                            name=c["name"],
                            location=point(c["lat"], c["lng"]),
                            primary_category=c["primary"],
                            rating=c["rating"],
                            metadata=c["metadata"],
                        )
                        for c in to_create
                    ]
                )
                links = []
                for svc, c in zip(services, to_create, strict=True):
                    links.append(ServiceCategory(service=svc, category=c["primary"], is_primary=True))
                    links.extend(ServiceCategory(service=svc, category=e, is_primary=False) for e in c["extra"])
                ServiceCategory.objects.bulk_create(links)
            job.imported += len(services)
            job.processed = min(start + BATCH, len(rows))
            job.failed = len(errors)
            job.errors = errors[:MAX_STORED_ERRORS]
            job.categories_created = sorted(set(created))
            job.save(update_fields=["imported", "duplicates", "processed", "failed", "errors", "categories_created"])
        job.status = "completed"
    except Exception as exc:  # BU-11: rows already imported stay
        logger.exception("bulk_job_failed")
        job.status = "failed"
        job.error_message = str(exc)[:500]
    job.finished_at = timezone.now()
    job.save()
    CacheService.bump_version()  # invalidate once, at the end
