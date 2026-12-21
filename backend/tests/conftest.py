import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.catalog.models import Category
from apps.services.models import Service, ServiceCategory
from apps.services.queries import point

ORIGIN = (18.5204, 73.8567)  # Pune centre
KM_LAT = 1 / 110.574  # degrees latitude per km


@pytest.fixture(autouse=True)
def _clean_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def staff(db):
    return get_user_model().objects.create_user("admin", password="secret-pass-123", is_staff=True)


@pytest.fixture
def admin_api(staff):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(staff).access_token}")
    return client


@pytest.fixture
def cats(db):
    return {c.slug: c for c in Category.objects.all()}


@pytest.fixture
def make_service(cats):
    def _make(name, km_north=0.0, category="hospital", extra=(), rating=None, active=True, lat=None, lng=None):
        lat = lat if lat is not None else ORIGIN[0] + km_north * KM_LAT
        lng = lng if lng is not None else ORIGIN[1]
        s = Service.objects.create(
            name=name, location=point(lat, lng), primary_category=cats[category], rating=rating, is_active=active
        )
        ServiceCategory.objects.create(service=s, category=cats[category], is_primary=True)
        for e in extra:
            ServiceCategory.objects.create(service=s, category=cats[e])
        return s

    return _make


@pytest.fixture(autouse=True)
def _run_on_commit_immediately(monkeypatch):
    """Tests run inside a transaction, so on_commit hooks (cache bump, job enqueue) would never fire."""
    from django.db import transaction

    monkeypatch.setattr(transaction, "on_commit", lambda fn, using=None, robust=False: fn())
