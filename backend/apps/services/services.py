"""Business rules for services: create, update with version check, soft delete, restore."""

import logging

from django.db import transaction
from django.db.models import F

from apps.catalog.services import CategoryService
from apps.core.cache import CacheService
from apps.core.exceptions import Conflict, InvalidCategory

from .models import Service, ServiceCategory
from .queries import ServiceRepository, point

logger = logging.getLogger(__name__)


class ServiceService:
    @staticmethod
    def resolve_categories(primary_value, additional_values, table=None):
        table = table if table is not None else CategoryService.lookup_table()
        primary = CategoryService.resolve(primary_value, table)
        if not primary or not primary.is_active:
            raise InvalidCategory(details={"field": "primary_category", "value": primary_value})
        extra = []
        for value in additional_values or []:
            cat = CategoryService.resolve(value, table)
            if not cat or not cat.is_active:
                raise InvalidCategory(details={"field": "additional_categories", "value": value})
            if cat.pk != primary.pk and cat not in extra:  # CRUD-10
                extra.append(cat)
        return primary, extra

    @staticmethod
    def _set_links(service, primary, extra):
        ServiceCategory.objects.filter(service=service).delete()
        ServiceCategory.objects.bulk_create(
            [ServiceCategory(service=service, category=primary, is_primary=True)]
            + [ServiceCategory(service=service, category=c, is_primary=False) for c in extra]
        )

    @classmethod
    @transaction.atomic
    def create(cls, data):
        primary, extra = cls.resolve_categories(data["primary_category"], data.get("additional_categories"))
        service = Service.objects.create(
            name=data["name"],
            location=point(data["latitude"], data["longitude"]),
            primary_category=primary,
            rating=data.get("rating"),
            metadata=data.get("metadata") or {},
        )
        cls._set_links(service, primary, extra)
        CacheService.bump_version()
        return service

    @classmethod
    @transaction.atomic
    def update(cls, service, data):
        expected = data.pop("version", None)
        locked = Service.objects.select_for_update().get(pk=service.pk)
        if expected is not None and expected != locked.version:  # CRUD-1
            raise Conflict(details={"current_version": locked.version})
        if "primary_category" in data or "additional_categories" in data:
            current_extra = [c.slug for c in locked.categories.all() if c.pk != locked.primary_category_id]
            primary, extra = cls.resolve_categories(
                data.get("primary_category", locked.primary_category.slug),
                data.get("additional_categories", current_extra),
            )
            locked.primary_category = primary
            cls._set_links(locked, primary, extra)
        for field in ("name", "rating", "metadata"):
            if field in data:
                setattr(locked, field, data[field])
        if "latitude" in data:
            locked.location = point(data["latitude"], data["longitude"])
        locked.version = F("version") + 1
        locked.save()
        locked.refresh_from_db()
        CacheService.bump_version()
        return locked

    @staticmethod
    @transaction.atomic
    def soft_delete(service):
        Service.objects.filter(pk=service.pk).update(is_active=False, version=F("version") + 1)
        CacheService.bump_version()

    @staticmethod
    @transaction.atomic
    def restore(service):
        Service.objects.filter(pk=service.pk).update(is_active=True, version=F("version") + 1)
        CacheService.bump_version()

    @staticmethod
    def duplicate_of(name, primary, lat, lng, exclude_pk=None):
        probe = Service(name=name, primary_category=primary, location=point(lat, lng))
        if exclude_pk:
            probe.pk = exclude_pk
        return ServiceRepository.similar_nearby(probe)
