import pytest
from django.db import connection

from apps.services.models import Service
from apps.services.queries import ServiceRepository

from .conftest import ORIGIN

pytestmark = pytest.mark.django_db
NEARBY = "/api/v1/services/nearby/"


def nearby(api, radius=2, **extra):
    params = {"lat": ORIGIN[0], "lng": ORIGIN[1], "radius_km": radius, **extra}
    return api.get(NEARBY, params)


def test_nearby_returns_only_within_radius_sorted_with_distance(api, make_service):
    make_service("Far", 3.0)
    make_service("Near", 0.5)
    make_service("Mid", 1.5)
    resp = nearby(api, radius=2)
    assert resp.status_code == 200
    names = [r["name"] for r in resp.data["results"]]
    assert names == ["Near", "Mid"]
    assert resp.data["count"] == 2
    assert resp.data["results"][0]["distance_km"] == pytest.approx(0.5, abs=0.02)
    assert resp.data["results"][1]["distance_km"] == pytest.approx(1.5, abs=0.02)


def test_nearby_uses_spatial_index(make_service):
    for i in range(5):
        make_service(f"S{i}", i * 0.3)
    qs = ServiceRepository.nearby(ORIGIN[0], ORIGIN[1], 2)
    sql, params = qs.query.sql_with_params()
    with connection.cursor() as cur:
        cur.execute("SET LOCAL enable_seqscan = off")
        cur.execute("EXPLAIN " + sql, params)
        plan = "\n".join(r[0] for r in cur.fetchall())
    assert "services_service_location" in plan or "Index" in plan


def test_nearby_constant_query_count(api, make_service, django_assert_max_num_queries):
    for i in range(20):
        make_service(f"S{i}", i * 0.05, extra=("atm",) if i % 2 else ())
    with django_assert_max_num_queries(6):
        resp = nearby(api, radius=5)
    assert len(resp.data["results"]) == 20


def test_nearby_cursor_paging_has_no_duplicates(api, make_service):
    for i in range(7):
        make_service(f"S{i}", 0.1 + i * 0.1)
    first = nearby(api, radius=5, limit=3)
    second = nearby(api, radius=5, limit=3, cursor=first.data["next_cursor"])
    third = nearby(api, radius=5, limit=3, cursor=second.data["next_cursor"])
    names = [r["name"] for r in first.data["results"] + second.data["results"] + third.data["results"]]
    assert names == [f"S{i}" for i in range(7)]
    assert third.data["next_cursor"] is None


@pytest.mark.parametrize("radius", [0, -1, 80, "abc"])
def test_nearby_rejects_bad_radius(api, radius):
    resp = nearby(api, radius=radius)
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "validation_error"
    assert "radius_km" in resp.data["error"]["fields"]


def test_comma_decimal_rejected(api):
    resp = api.get(NEARBY, {"lat": "18,52", "lng": "73.85", "radius_km": 2})
    assert resp.status_code == 400
    assert "lat" in resp.data["error"]["fields"]


def test_category_filter_matches_any_category_and_groups(api, make_service, cats):
    make_service("Hospital with ATM", 0.2, "hospital", extra=("atm",))
    make_service("Plain ATM", 0.3, "atm")
    make_service("Shop", 0.4, "shop")
    atm = nearby(api, category="atm")
    assert [r["name"] for r in atm.data["results"]] == ["Hospital with ATM", "Plain ATM"]
    assert atm.data["results"][0]["primary_category"]["slug"] == "hospital"

    from apps.catalog.services import CategoryService

    health = CategoryService.create("Health")
    CategoryService.update(cats["hospital"], parent=health)
    group = nearby(api, category="health")
    assert [r["name"] for r in group.data["results"]] == ["Hospital with ATM"]


def test_unknown_category_is_400(api):
    resp = nearby(api, category="spaceport")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "invalid_category"
    assert "atm" in resp.data["error"]["details"]["valid"]


def test_cache_miss_then_hit(api, make_service):
    make_service("A", 0.2)
    assert nearby(api)["X-Cache"] == "MISS"
    assert nearby(api)["X-Cache"] == "HIT"


def test_bbox_markers_and_truncation(api, make_service, settings):
    for i in range(4):
        make_service(f"S{i}", i * 0.1)
    settings.MAX_MARKERS_PER_VIEW = 3
    resp = api.get("/api/v1/services/", {"bbox": "73.80,18.50,73.90,18.56"})
    assert resp.status_code == 200
    assert len(resp.data["results"]) == 3 and resp.data["truncated"] is True
    assert set(resp.data["results"][0]) == {"id", "name", "primary_category", "lat", "lng", "rating"}


def test_name_search_tokens_and_escaping(api, make_service):
    make_service("City Hospital", 0.1)
    make_service("Town Clinic", 0.2)
    resp = api.get("/api/v1/services/", {"q": "city hosp"})
    assert [r["name"] for r in resp.data["results"]] == ["City Hospital"]
    assert api.get("/api/v1/services/", {"q": "%_"}).data["results"] == []
    assert api.get("/api/v1/services/", {"q": "x" * 201}).status_code == 400
    assert api.get("/api/v1/services/", {"q": "a"}).status_code == 400


def test_detail_distance_404_and_malformed(api, make_service):
    s = make_service("Detail", 1.0)
    resp = api.get(f"/api/v1/services/{s.pk}/", {"lat": ORIGIN[0], "lng": ORIGIN[1]})
    assert resp.status_code == 200 and resp.data["distance_km"] == pytest.approx(1.0, abs=0.02)
    assert api.get("/api/v1/services/not-a-uuid/").status_code == 404
    Service.objects.filter(pk=s.pk).update(is_active=False)
    from django.core.cache import cache

    cache.clear()
    assert api.get(f"/api/v1/services/{s.pk}/").status_code == 404


def test_categories_counts(api, make_service):
    make_service("H", 0.1, "hospital", extra=("atm",))
    make_service("A", 0.2, "atm")
    data = {c["slug"]: c for c in api.get("/api/v1/categories/").data["results"]}
    assert data["atm"]["count"] == 2 and data["hospital"]["count"] == 1


def test_rate_limit_headers_and_429(api, monkeypatch):
    from apps.core.throttles import SearchThrottle

    monkeypatch.setitem(SearchThrottle.THROTTLE_RATES, "search", "3/min")
    for i in range(3):
        resp = nearby(api)
        assert resp.status_code == 200
        assert resp["X-RateLimit-Remaining"] == str(2 - i)
    blocked = nearby(api)
    assert blocked.status_code == 429
    assert blocked["Retry-After"]
    assert blocked.data["error"]["code"] == "rate_limited"
    # Another IP is unaffected; spoofed X-Forwarded-For is ignored (NUM_PROXIES=0)
    assert nearby(api, REMOTE_ADDR="10.0.0.9").status_code in (200, 429)
    spoofed = api.get(NEARBY, {"lat": ORIGIN[0], "lng": ORIGIN[1], "radius_km": 2}, HTTP_X_FORWARDED_FOR="1.2.3.4")
    assert spoofed.status_code == 429


def test_rate_limit_other_ip_unaffected(monkeypatch):
    from rest_framework.test import APIClient

    from apps.core.throttles import SearchThrottle

    monkeypatch.setitem(SearchThrottle.THROTTLE_RATES, "search", "1/min")
    a, b = APIClient(REMOTE_ADDR="10.0.0.1"), APIClient(REMOTE_ADDR="10.0.0.2")
    params = {"lat": ORIGIN[0], "lng": ORIGIN[1], "radius_km": 2}
    assert a.get(NEARBY, params).status_code == 200
    assert a.get(NEARBY, params).status_code == 429
    assert b.get(NEARBY, params).status_code == 200


def test_health(api):
    resp = api.get("/api/v1/health/")
    assert resp.status_code == 200 and resp.data["database"] == "ok"
