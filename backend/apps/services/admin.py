from django.contrib.gis import admin

from .models import Service


@admin.register(Service)
class ServiceAdmin(admin.GISModelAdmin):
    list_display = ["name", "primary_category", "rating", "is_active", "updated_at"]
    list_filter = ["is_active", "primary_category"]
    search_fields = ["name"]
