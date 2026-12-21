from django.core.management.base import BaseCommand
from django.db import transaction

from apps.catalog.models import Category
from apps.core.cache import CacheService
from apps.services.demo_data import generate
from apps.services.models import Service, ServiceCategory
from apps.services.queries import point


class Command(BaseCommand):
    help = "Seed demo services for Pune and Nashik (idempotent with --reset)."

    def add_arguments(self, parser):
        parser.add_argument("--cities", default="pune,nashik")
        parser.add_argument("--count", type=int, default=1500)
        parser.add_argument("--reset", action="store_true", help="Delete all services first.")
        parser.add_argument("--if-empty", action="store_true", help="Do nothing when services already exist.")

    @transaction.atomic
    def handle(self, *args, **opts):
        if opts["if_empty"] and Service.objects.exists():
            self.stdout.write("Services already exist; skipping seed.")
            return
        if opts["reset"]:
            ServiceCategory.objects.all().delete()
            Service.objects.all().delete()
        health, _ = Category.objects.get_or_create(
            slug="health", defaults={"name": "Health", "icon": "heart-pulse", "color": "#C2477F", "sort_order": 10}
        )
        Category.objects.filter(slug="hospital").update(parent=health)
        Category.objects.get_or_create(
            slug="pharmacies",
            defaults={
                "name": "Pharmacies",
                "icon": "pill",
                "color": "#C9822B",
                "parent": health,
                "sort_order": 11,
                "aliases": ["pharmacy", "chemist", "medical store"],
            },
        )
        Category.objects.get_or_create(
            slug="petrol-pumps",
            defaults={
                "name": "Petrol Pumps",
                "icon": "fuel",
                "color": "#2F7FB5",
                "sort_order": 12,
                "aliases": ["petrol pump", "fuel station", "gas station"],
            },
        )
        cats = {c.slug: c for c in Category.objects.all()}
        rows = generate(tuple(c.strip() for c in opts["cities"].split(",") if c.strip()), opts["count"])
        services = Service.objects.bulk_create(
            [
                Service(
                    name=r["name"],
                    location=point(r["latitude"], r["longitude"]),
                    primary_category=cats[r["category"]],
                    rating=r["rating"],
                    metadata=r["metadata"],
                )
                for r in rows
            ]
        )
        links = []
        for svc, r in zip(services, rows, strict=True):
            links.append(ServiceCategory(service=svc, category=cats[r["category"]], is_primary=True))
            links.extend(ServiceCategory(service=svc, category=cats[e]) for e in r["additional_categories"])
        ServiceCategory.objects.bulk_create(links)
        CacheService.bump_version()
        self.stdout.write(self.style.SUCCESS(f"Seeded {len(services)} services."))
