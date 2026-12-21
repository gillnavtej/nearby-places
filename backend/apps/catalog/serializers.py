from rest_framework import serializers

from .models import Category


class CategoryMiniSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["slug", "name", "icon", "color"]


class CategoryPublicSerializer(serializers.ModelSerializer):
    group = serializers.SlugRelatedField(source="parent", slug_field="slug", read_only=True)
    count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ["slug", "name", "icon", "color", "group", "count"]


class CategoryAdminSerializer(serializers.ModelSerializer):
    group = serializers.SlugRelatedField(
        source="parent", slug_field="slug", queryset=Category.objects.all(), required=False, allow_null=True
    )
    service_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = [
            "id",
            "slug",
            "name",
            "group",
            "icon",
            "color",
            "sort_order",
            "is_active",
            "aliases",
            "created_from_import",
            "service_count",
            "created_at",
        ]
        read_only_fields = ["id", "slug", "aliases", "created_from_import", "created_at"]

    def validate_name(self, value):
        value = value.strip()
        if not 2 <= len(value) <= 100:
            raise serializers.ValidationError("Use 2\u2013100 characters.")
        return value
