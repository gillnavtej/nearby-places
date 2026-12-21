from django.db import migrations

SEED = [
    ("hospital", "Hospitals", "cross", "#E11D48", ["hospital", "clinic hospital"]),
    ("atm", "ATMs", "banknote", "#0D9488", ["atm", "cash machine", "cash point"]),
    ("shop", "Shops", "shopping-bag", "#7C3AED", ["shop", "store"]),
    ("other", "Others", "map-pin", "#64748B", ["other"]),
]


def seed(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    for order, (slug, name, icon, color, aliases) in enumerate(SEED):
        Category.objects.get_or_create(
            slug=slug,
            defaults={"name": name, "icon": icon, "color": color, "sort_order": order, "aliases": aliases},
        )


class Migration(migrations.Migration):
    dependencies = [("catalog", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
