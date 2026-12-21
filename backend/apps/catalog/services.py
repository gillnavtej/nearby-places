"""Category business rules: open-ended list, one optional grouping level, merge, slug stability."""

import re

from django.db import IntegrityError, transaction
from django.utils.text import slugify

from apps.core.cache import CacheService
from apps.core.exceptions import Conflict, DomainError, InvalidCategory

from .models import PALETTE, Category


def normalise(value: str) -> str:
    """'ATMs ' -> 'atm', 'Cash Machines' -> 'cashmachine' (case, spaces, trailing s ignored)."""
    v = re.sub(r"[\s_\-]+", "", (value or "").strip().lower())
    return v[:-1] if len(v) > 3 and v.endswith("s") else v


class CategoryService:
    @staticmethod
    def active_qs():
        return Category.objects.filter(is_active=True, merged_into__isnull=True)

    @classmethod
    def lookup_table(cls):
        """normalised name/slug/alias -> Category (active or merged, resolved to target)."""
        table = {}
        for cat in Category.objects.select_related("merged_into").all():
            target = cat.merged_into or cat
            for key in [cat.slug, cat.name, *cat.aliases]:
                table.setdefault(normalise(key), target)
        return table

    @classmethod
    def resolve(cls, value, table=None):
        table = table if table is not None else cls.lookup_table()
        return table.get(normalise(value))

    @classmethod
    def expand(cls, slugs):
        """Slugs (groups, merged or renamed) -> set of active category ids including children."""
        if not slugs:
            return None
        table = cls.lookup_table()
        ids, unknown = set(), []
        for slug in slugs:
            cat = table.get(normalise(slug))
            if not cat or not cat.is_active:
                unknown.append(slug)
                continue
            ids.add(cat.id)
            ids.update(cat.children.filter(is_active=True).values_list("id", flat=True))
        if unknown:
            valid = list(cls.active_qs().values_list("slug", flat=True))
            raise InvalidCategory(details={"unknown": unknown, "valid": valid})
        return ids

    @staticmethod
    def next_color():
        used = Category.objects.count()
        return PALETTE[used % len(PALETTE)]

    @classmethod
    def unique_slug(cls, name):
        base = slugify(name)[:50] or "category"
        slug, n = base, 2
        while Category.objects.filter(slug=slug).exists():
            slug, n = f"{base}-{n}", n + 1
        return slug

    @classmethod
    def validate_parent(cls, category, parent):
        if parent is None:
            return
        if parent.parent_id is not None:
            raise DomainError("Groups can only be one level deep.", code="invalid_group")
        if category and category.pk:
            if parent.pk == category.pk:
                raise DomainError("A category cannot be its own group.", code="invalid_group")
            if category.children.exists():
                raise DomainError("Groups can only be one level deep.", code="invalid_group")

    @classmethod
    @transaction.atomic
    def create(cls, name, parent=None, icon="", color="", from_import=False):
        name = (name or "").strip()
        if len(name) < 2:
            raise DomainError("Category name must be at least 2 characters.", code="validation_error")
        cls.validate_parent(None, parent)
        try:
            with transaction.atomic():
                cat = Category.objects.create(
                    name=name,
                    slug=cls.unique_slug(name),
                    parent=parent,
                    icon=icon or "map-pin",
                    color=color or cls.next_color(),
                    created_from_import=from_import,
                )
        except IntegrityError as exc:  # CAT-8
            raise Conflict("A category with this name already exists.", code="category_exists") from exc
        CacheService.bump_version()
        return cat

    @classmethod
    @transaction.atomic
    def update(cls, cat, **fields):
        if "parent" in fields:
            cls.validate_parent(cat, fields["parent"])
        for key, value in fields.items():
            setattr(cat, key, value)
        if "name" in fields:
            cat.name = cat.name.strip()
        try:
            with transaction.atomic():
                cat.save()
        except IntegrityError as exc:
            raise Conflict("A category with this name already exists.", code="category_exists") from exc
        CacheService.bump_version()
        return cat

    @classmethod
    @transaction.atomic
    def merge(cls, source, target):
        from apps.services.models import Service, ServiceCategory

        if source.pk == target.pk:
            raise DomainError("Choose a different category to merge into.", code="invalid_merge")
        if source.children.exists():
            raise DomainError("Move this group's categories first.", code="invalid_merge")
        # Re-point links, avoiding duplicates where a service already has the target.
        for link in ServiceCategory.objects.filter(category=source):
            existing = ServiceCategory.objects.filter(service_id=link.service_id, category=target).first()
            if existing:
                if link.is_primary and not existing.is_primary:
                    existing.is_primary = True
                    existing.save(update_fields=["is_primary"])
                link.delete()
            else:
                link.category = target
                link.save(update_fields=["category"])
        Service.objects.filter(primary_category=source).update(primary_category=target)
        target.aliases = list({*target.aliases, source.slug, source.name})
        target.save(update_fields=["aliases"])
        source.is_active = False
        source.merged_into = target
        source.save(update_fields=["is_active", "merged_into"])
        CacheService.bump_version()
        return target

    @classmethod
    @transaction.atomic
    def delete(cls, cat):
        from apps.services.models import ServiceCategory

        count = ServiceCategory.objects.filter(category=cat).count()
        if count or cat.children.exists():
            raise Conflict(
                f"This category has {count} services. Merge or deactivate it instead.",
                code="category_in_use",
            )
        cat.delete()
        CacheService.bump_version()
