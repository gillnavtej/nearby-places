import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.catalog.models import Category
from apps.services.models import Service

from .conftest import ORIGIN

pytestmark = pytest.mark.django_db
SVC = "/api/v1/admin/services/"


def payload(**over):
    data = {
        "name": "New Clinic",
        "primary_category": "hospital",
        "latitude": 18.53,
        "longitude": 73.85,
        "rating": "4.5",
        "metadata": {"phone": "+91 20 1234 5678"},
    }
    data.update(over)
    return data


def test_admin_requires_staff(api, db):
    assert api.get(SVC).status_code == 401
    user = get_user_model().objects.create_user("visitor", password="x-pass-1234")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}")
    resp = client.get(SVC)
    assert resp.status_code == 403 and resp.data["error"]["code"] == "permission_denied"


def test_create_appears_publicly_and_invalidates_cache(api, admin_api, make_service):
    make_service("Existing", 0.1)
    near = {"lat": ORIGIN[0], "lng": ORIGIN[1], "radius_km": 5}
    assert api.get("/api/v1/services/nearby/", near).data["count"] == 1
    assert api.get("/api/v1/services/nearby/", near)["X-Cache"] == "HIT"
    resp = admin_api.post(SVC, payload(additional_categories=["atm", "hospital"]), format="json")
    assert resp.status_code == 201, resp.data
    assert resp.data["categories"] == ["atm", "hospital"]  # duplicate primary removed (CRUD-10)
    after = api.get("/api/v1/services/nearby/", near)
    assert after["X-Cache"] == "MISS" and after.data["count"] == 2


def test_validation_errors(admin_api):
    resp = admin_api.post(SVC, payload(latitude=95, rating="7", metadata=[1]), format="json")
    assert resp.status_code == 400
    assert {"latitude", "rating", "metadata"} <= set(resp.data["error"]["fields"])
    resp = admin_api.post(SVC, payload(rating="4.55"), format="json")
    assert "rating" in resp.data["error"]["fields"]
    resp = admin_api.post(SVC, payload(primary_category="spaceport"), format="json")
    assert resp.data["error"]["code"] == "invalid_category"


def test_read_only_fields_ignored(admin_api):
    resp = admin_api.post(
        SVC,
        payload(
            id="00000000-0000-0000-0000-000000000000", version=99, is_active=False, created_at="2000-01-01T00:00:00Z"
        ),
        format="json",
    )
    assert resp.status_code == 201
    assert resp.data["id"] != "00000000-0000-0000-0000-000000000000"
    assert resp.data["is_active"] is True and resp.data["version"] == 1


def test_version_conflict(admin_api, make_service):
    s = make_service("Edit me", 0.1)
    ok = admin_api.patch(f"{SVC}{s.pk}/", {"name": "Edited", "version": 1}, format="json")
    assert ok.status_code == 200 and ok.data["version"] == 2
    stale = admin_api.patch(f"{SVC}{s.pk}/", {"name": "Stale", "version": 1}, format="json")
    assert stale.status_code == 409 and stale.data["error"]["code"] == "conflict"


def test_soft_delete_and_restore(api, admin_api, make_service):
    s = make_service("Temp", 0.1)
    assert admin_api.delete(f"{SVC}{s.pk}/").status_code == 204
    assert api.get(f"/api/v1/services/{s.pk}/").status_code == 404
    assert admin_api.get(SVC, {"status": "deleted"}).data["count"] == 1
    assert admin_api.post(f"{SVC}{s.pk}/restore/").status_code == 200
    assert api.get(f"/api/v1/services/{s.pk}/").status_code == 200


def test_duplicate_warning(admin_api, make_service):
    make_service("Twin", lat=18.53, lng=73.85)
    resp = admin_api.post(SVC, payload(name="Twin"), format="json")
    assert resp.status_code == 201 and resp.data["warnings"][0]["code"] == "possible_duplicate"


def test_body_too_large(admin_api):
    resp = admin_api.post(SVC, payload(metadata={"x": "a" * 120_000}), format="json")
    assert resp.status_code == 413


def test_export_escapes_formulas(admin_api, make_service):
    make_service("=HYPERLINK(1)", 0.1)
    resp = admin_api.get(f"{SVC}export/")
    body = b"".join(resp.streaming_content).decode()
    assert body.splitlines()[0].startswith("name,category")
    assert "'=HYPERLINK(1)" in body


def test_stats(admin_api, make_service):
    make_service("A", 0.1)
    resp = admin_api.get("/api/v1/admin/stats/")
    assert resp.data["total_active"] == 1


# ---------------------------------------------------------------- categories
CAT = "/api/v1/admin/categories/"


def test_category_create_unique_and_group_depth(admin_api):
    assert admin_api.post(CAT, {"name": "Blood Banks"}, format="json").status_code == 201
    dup = admin_api.post(CAT, {"name": "blood banks"}, format="json")
    assert dup.status_code == 409
    admin_api.post(CAT, {"name": "Health"}, format="json")
    assert admin_api.patch(f"{CAT}blood-banks/", {"group": "health"}, format="json").status_code == 200
    deep = admin_api.patch(f"{CAT}health/", {"group": "atm"}, format="json")
    assert deep.status_code == 400 and deep.data["error"]["code"] == "invalid_group"


def test_category_merge_and_delete_rules(api, admin_api, make_service, cats):
    admin_api.post(CAT, {"name": "Chemists"}, format="json")
    make_service("Chem 1", 0.1, "other")
    s = make_service("Chem 2", 0.2, "atm")
    from apps.services.models import ServiceCategory

    ServiceCategory.objects.filter(service=s).update(category=Category.objects.get(slug="chemists"))
    Service.objects.filter(pk=s.pk).update(primary_category=Category.objects.get(slug="chemists"))
    blocked = admin_api.delete(f"{CAT}chemists/")
    assert blocked.status_code == 409 and blocked.data["error"]["code"] == "category_in_use"
    merged = admin_api.post(f"{CAT}chemists/merge/", {"into": "shop"}, format="json")
    assert merged.status_code == 200
    assert Service.objects.get(pk=s.pk).primary_category.slug == "shop"
    # old slug still works as a public filter (CAT-5)
    near = api.get(
        "/api/v1/services/nearby/", {"lat": ORIGIN[0], "lng": ORIGIN[1], "radius_km": 5, "category": "chemists"}
    )
    assert [r["name"] for r in near.data["results"]] == ["Chem 2"]


def test_rename_keeps_slug(admin_api):
    resp = admin_api.patch(f"{CAT}atm/", {"name": "Cash Machines"}, format="json")
    assert resp.data["slug"] == "atm" and resp.data["name"] == "Cash Machines"


# ---------------------------------------------------------------- auth
LOGIN = "/api/v1/auth/login/"


def test_login_refresh_logout(api, staff):
    resp = api.post(LOGIN, {"username": "admin", "password": "secret-pass-123"}, format="json")
    assert resp.status_code == 200 and resp.data["user"]["is_staff"]
    refreshed = api.post("/api/v1/auth/refresh/", {"refresh": resp.data["refresh"]}, format="json")
    assert refreshed.status_code == 200
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {refreshed.data['access']}")
    assert client.post("/api/v1/auth/logout/", {"refresh": refreshed.data["refresh"]}, format="json").status_code == 204
    again = api.post("/api/v1/auth/refresh/", {"refresh": refreshed.data["refresh"]}, format="json")
    assert again.status_code == 401


def test_generic_error_and_lockout(staff, monkeypatch):
    from apps.core.throttles import LoginThrottle

    monkeypatch.setitem(LoginThrottle.THROTTLE_RATES, "login", "100/min")
    client = APIClient()
    for _ in range(5):
        bad = client.post(LOGIN, {"username": "admin", "password": "wrong"}, format="json")
        assert bad.status_code == 401 and bad.data["error"]["message"] == "Invalid username or password."
    locked = client.post(LOGIN, {"username": "admin", "password": "secret-pass-123"}, format="json")
    assert locked.status_code == 429 and locked.data["error"]["code"] == "account_locked"
    assert "minute" in locked.data["error"]["message"]


def test_deactivated_admin_loses_access(staff):
    tokens = RefreshToken.for_user(staff)
    staff.is_active = False
    staff.save()
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens.access_token}")
    assert client.get(SVC).status_code == 401
    assert APIClient().post("/api/v1/auth/refresh/", {"refresh": str(tokens)}, format="json").status_code == 401
