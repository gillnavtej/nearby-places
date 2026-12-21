from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models.functions import Lower

# Coordinated, slightly muted set: equal visual weight on the map, readable white icons on top.
PALETTE = [
    "#D2465A",
    "#1F8A7A",
    "#6E56CF",
    "#7A7F87",
    "#C9822B",
    "#2F7FB5",
    "#5E9442",
    "#B04AA8",
    "#D2693A",
    "#4E5FC8",
]


class Category(models.Model):
    slug = models.SlugField(max_length=60, unique=True)
    name = models.CharField(max_length=100)
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="children")
    icon = models.CharField(max_length=40, blank=True, default="")
    color = models.CharField(max_length=7, blank=True, default="")
    sort_order = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)
    aliases = ArrayField(models.CharField(max_length=100), default=list, blank=True)
    merged_into = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_from_import = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["sort_order", "name"]
        constraints = [
            models.UniqueConstraint(Lower("name"), name="category_name_ci_unique"),
        ]

    def __str__(self):
        return self.name
