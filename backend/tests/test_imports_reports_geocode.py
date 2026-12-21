import json
from unittest import mock

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.catalog.models import Category
from apps.services.models import Service

pytestmark = pytest.mark.django_db
UPLOAD = "/api/v1/admin/services/bulk-upload/"
HEADER = "name,category,latitude,longitude,rating,metadata,additional_categories\n"


def upload(client, text, name="services.csv", **data):
    f = SimpleUploadedFile(name, text.encode("utf-8") if isinstance(text, str) else text)
    return client.post(UPLOAD, {"file": f, **data}, format="multipart")


def job(client, resp):
    return client.get(f"/api/v1/admin/bulk-jobs/{resp.data['id']}/").data


def test_valid_rows_import_and_bad_rows_reported(admin_api):
    text = HEADER + (
        'City Hospital,hospital,18.52,73.85,4.3,"{""phone"": ""123""}",atm\n'
        "Bad Lat,atm,95,73.85,,,\n"
        "Bad Rating,shop,18.53,73.85,7,,\n"
        "Good Shop,Shops,18.54,73.86,,,\n"
        "x,shop,18.54,73.86,,,\n"
    )
    resp = upload(admin_api, text)
    assert resp.status_code == 202
    j = job(admin_api, resp)
    assert j["status"] == "completed" and j["imported"] == 2 and j["failed"] == 3
    assert sorted(e["line"] for e in j["errors"]) == [3, 4, 6]
    hospital = Service.objects.get(name="City Hospital")
    assert sorted(c.slug for c in hospital.categories.all()) == ["atm", "hospital"]
    assert hospital.metadata == {"phone": "123"}
    errors_csv = admin_api.get(f"/api/v1/admin/bulk-jobs/{resp.data['id']}/errors.csv")
    assert b"latitude" in errors_csv.content and b"Bad Lat" in errors_csv.content


def test_missing_column_rejected_before_job(admin_api):
    resp = upload(admin_api, "name,category,longitude\nA,atm,73.8\n")
    assert resp.status_code == 400 and resp.data["error"]["details"]["missing"] == ["latitude"]


def test_reupload_skips_duplicates_and_warns(admin_api):
    text = HEADER + "A Shop,shop,18.52,73.85,,,\nA Shop,shop,18.52,73.85,,,\n"
    first = job(admin_api, upload(admin_api, text))
    assert first["imported"] == 1 and first["duplicates"] == 1
    second_resp = upload(admin_api, text)
    assert any(w["code"] == "already_imported" for w in second_resp.data["warnings"])
    second = job(admin_api, second_resp)
    assert second["imported"] == 0 and second["duplicates"] == 2


def test_semicolon_bom_and_extra_columns(admin_api):
    text = "\ufeffname;category;latitude;longitude;colour\nSemi Shop;shop;18.52;73.85;red\n"
    resp = upload(admin_api, text)
    assert resp.status_code == 202
    assert resp.data["warnings"][0]["code"] == "extra_columns"
    assert job(admin_api, resp)["imported"] == 1


def test_non_utf8_and_empty_and_bad_json(admin_api):
    assert upload(admin_api, "name,category\n".encode("utf-16")).data["error"]["code"] == "invalid_encoding"
    assert upload(admin_api, "Caf\xe9".encode("latin-1") + b"\n").data["error"]["code"] == "invalid_encoding"
    assert upload(admin_api, HEADER).data["error"]["code"] == "empty_file"
    assert upload(admin_api, '{"name": "x"}', name="s.json").data["error"]["code"] == "invalid_json"


def test_json_upload_and_unknown_category_options(admin_api):
    rows = [{"name": "Blood Bank One", "category": "Blood Banks", "latitude": 18.5, "longitude": 73.8}]
    created = job(admin_api, upload(admin_api, json.dumps(rows), name="s.json"))
    assert created["imported"] == 1 and created["categories_created"] == ["blood-banks"]
    assert Category.objects.get(slug="blood-banks").created_from_import
    rows[0]["category"], rows[0]["name"] = "Spaceports", "Port"
    rejected = job(admin_api, upload(admin_api, json.dumps(rows), name="s.json", unknown_categories="reject"))
    assert rejected["imported"] == 0 and rejected["failed"] == 1


def test_bulk_requires_staff(api):
    assert upload(api, HEADER + "A,shop,18.5,73.8,,,\n").status_code == 401


# ---------------------------------------------------------------- reports


def test_report_flow(api, admin_api, make_service):
    s = make_service("Closed Shop", 0.1, "shop")
    url = f"/api/v1/services/{s.pk}/reports/"
    first = api.post(url, {"reason": "closed", "note": "<b>shut</b>"}, format="json")
    assert first.status_code == 201
    again = api.post(url, {"reason": "closed"}, format="json")
    assert again.data["status"] == "already_reported"
    assert api.post(url, {"reason": "nonsense"}, format="json").status_code == 400
    queue = admin_api.get("/api/v1/admin/reports/").data
    assert queue["count"] == 1 and queue["results"][0]["note"] == "<b>shut</b>"
    rid = queue["results"][0]["id"]
    assert admin_api.patch(f"/api/v1/admin/reports/{rid}/", {"status": "resolved"}, format="json").status_code == 200
    assert admin_api.get("/api/v1/admin/stats/").data["open_reports"] == 0
    s.is_active = False
    s.save()
    assert api.post(url, {"reason": "closed"}, format="json").status_code == 404


# ---------------------------------------------------------------- geocode


def fake_response(payload):
    resp = mock.Mock()
    resp.json.return_value = payload
    resp.raise_for_status.return_value = None
    return resp


NOMINATIM = [
    {
        "name": "Koregaon Park",
        "display_name": "Koregaon Park, Pune, Maharashtra, India",
        "lat": "18.5362",
        "lon": "73.8940",
    }
]


def test_geocode_cached_and_identified(api):
    with mock.patch("apps.geocoding.services.requests.get", return_value=fake_response(NOMINATIM)) as get:
        first = api.get("/api/v1/geocode/", {"q": "Koregaon Park"})
        second = api.get("/api/v1/geocode/", {"q": "  koregaon   park "})
    assert first.status_code == 200 and first.data["results"][0]["lat"] == 18.5362
    assert first["X-Cache"] == "MISS" and second["X-Cache"] == "HIT"
    assert get.call_count == 1
    assert "NearbyServices" in get.call_args.kwargs["headers"]["User-Agent"]


def test_geocode_failures(api, settings):
    import requests

    with mock.patch("apps.geocoding.services.requests.get", side_effect=requests.Timeout()):
        resp = api.get("/api/v1/geocode/", {"q": "Somewhere"})
    assert resp.status_code == 503 and resp.data["error"]["code"] == "geocoder_unavailable"
    settings.GEOCODING_ENABLED = False
    assert api.get("/api/v1/geocode/", {"q": "Elsewhere"}).status_code == 503
    assert api.get("/api/v1/geocode/", {"q": "ab"}).status_code == 400
