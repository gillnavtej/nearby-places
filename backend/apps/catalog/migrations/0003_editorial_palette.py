"""Move categories still on the original default colours to the coordinated palette.
Colours an admin picked by hand are left alone."""
from django.db import migrations

OLD_TO_NEW = {
    "#E11D48": "#D2465A", "#0D9488": "#1F8A7A", "#7C3AED": "#6E56CF", "#64748B": "#7A7F87",
    "#D97706": "#C9822B", "#0284C7": "#2F7FB5", "#65A30D": "#5E9442", "#C026D3": "#B04AA8",
    "#EA580C": "#D2693A", "#4F46E5": "#4E5FC8", "#DB2777": "#C2477F",
}


def forwards(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    for old, new in OLD_TO_NEW.items():
        Category.objects.filter(color__iexact=old).update(color=new)
    _expire_cache()


def _expire_cache():
    try:  # cached category lists would otherwise keep the old colours for up to an hour
        from apps.core.cache import CacheService

        CacheService.bump_version()
    except Exception:
        pass


def backwards(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    for old, new in OLD_TO_NEW.items():
        Category.objects.filter(color__iexact=new).update(color=old)


class Migration(migrations.Migration):
    dependencies = [("catalog", "0002_seed_categories")]
    operations = [migrations.RunPython(forwards, backwards)]
