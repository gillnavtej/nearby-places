import re

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.accounts.views import lockout_remaining

LOGIN = "/api/v1/auth/login/"
CHANGE = "/api/v1/auth/change-password/"
RESET = "/api/v1/auth/password-reset/"
CONFIRM = "/api/v1/auth/password-reset/confirm/"
REFRESH = "/api/v1/auth/refresh/"
NEW = "Stronger-Pass-2026"


@pytest.fixture
def admin_user(db):
    return get_user_model().objects.create_user(
        "boss", email="boss@example.com", password="old-secret-pass-9", is_staff=True
    )


def login(username="boss", password="old-secret-pass-9"):
    return APIClient().post(LOGIN, {"username": username, "password": password}, format="json")


def bearer(access):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    return client


def test_login_records_last_login_and_me_shows_profile(admin_user):
    r = login()
    assert r.status_code == 200
    me = bearer(r.data["access"]).get("/api/v1/auth/me/")
    assert me.data["username"] == "boss"
    assert me.data["email"] == "boss@example.com"
    assert me.data["last_login"] is not None


def test_change_password_signs_out_other_sessions(admin_user):
    other = login().data  # e.g. another browser
    this = login().data
    r = bearer(this["access"]).post(
        CHANGE,
        {"current_password": "old-secret-pass-9", "new_password": NEW, "new_password_confirm": NEW},
        format="json",
    )
    assert r.status_code == 200 and r.data["access"] and r.data["refresh"]
    cache.clear()  # the per-IP login limit (5/min) is separate from the account lockout
    assert login(password=NEW).status_code == 200
    assert login().status_code == 401  # old password no longer works
    # The other session's refresh token is dead; this session continues with its new pair.
    assert APIClient().post(REFRESH, {"refresh": other["refresh"]}, format="json").status_code == 401
    assert APIClient().post(REFRESH, {"refresh": r.data["refresh"]}, format="json").status_code == 200


@pytest.mark.parametrize(
    "body,field",
    [
        ({"current_password": "wrong", "new_password": NEW, "new_password_confirm": NEW}, "current_password"),
        (
            {"current_password": "old-secret-pass-9", "new_password": NEW, "new_password_confirm": "x"},
            "new_password_confirm",
        ),
        (
            {"current_password": "old-secret-pass-9", "new_password": "short", "new_password_confirm": "short"},
            "new_password",
        ),
        (
            {
                "current_password": "old-secret-pass-9",
                "new_password": "1234567890123",
                "new_password_confirm": "1234567890123",
            },
            "new_password",
        ),
        (
            {
                "current_password": "old-secret-pass-9",
                "new_password": "old-secret-pass-9",
                "new_password_confirm": "old-secret-pass-9",
            },
            "new_password",
        ),
    ],
)
def test_change_password_rejects_bad_input(admin_user, body, field):
    r = bearer(login().data["access"]).post(CHANGE, body, format="json")
    assert r.status_code == 400
    assert field in r.data["error"]["fields"]


def test_change_password_requires_sign_in(api):
    assert api.post(CHANGE, {}, format="json").status_code == 401


def reset_link_parts():
    body = mail.outbox[-1].body
    m = re.search(r"/admin/reset-password\?uid=([\w-]+)&token=([\w-]+)", body)
    return m.group(1), m.group(2)


def test_password_reset_flow(admin_user):
    r = APIClient().post(RESET, {"email": "BOSS@example.com"}, format="json")
    assert r.status_code == 200
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["boss@example.com"]
    assert "http://localhost:3000/admin/reset-password?" in mail.outbox[0].body
    uid, token = reset_link_parts()
    ok = APIClient().post(
        CONFIRM, {"uid": uid, "token": token, "new_password": NEW, "new_password_confirm": NEW}, format="json"
    )
    assert ok.status_code == 200
    cache.clear()  # the per-IP login limit (5/min) is separate from the account lockout
    assert login(password=NEW).status_code == 200
    # The link works only once.
    again = APIClient().post(
        CONFIRM,
        {"uid": uid, "token": token, "new_password": NEW + "x", "new_password_confirm": NEW + "x"},
        format="json",
    )
    assert again.status_code == 400 and again.data["error"]["code"] == "reset_link_invalid"


def test_password_reset_does_not_reveal_unknown_emails(admin_user):
    known = APIClient().post(RESET, {"email": "boss@example.com"}, format="json")
    unknown = APIClient().post(RESET, {"email": "nobody@example.com"}, format="json")
    assert known.status_code == unknown.status_code == 200
    assert known.data == unknown.data
    assert len(mail.outbox) == 1  # only the real account got an email


def test_password_reset_ignores_non_staff(db):
    get_user_model().objects.create_user("visitor", email="v@example.com", password="whatever-pass-1")
    APIClient().post(RESET, {"email": "v@example.com"}, format="json")
    assert len(mail.outbox) == 0


def test_password_reset_rejects_tampered_link(admin_user):
    APIClient().post(RESET, {"email": "boss@example.com"}, format="json")
    uid, token = reset_link_parts()
    for bad in [{"uid": uid, "token": token[:-2] + "zz"}, {"uid": "bm9wZQ", "token": token}]:
        r = APIClient().post(CONFIRM, {**bad, "new_password": NEW, "new_password_confirm": NEW}, format="json")
        assert r.status_code == 400 and r.data["error"]["code"] == "reset_link_invalid"


def test_password_reset_lifts_lockout(admin_user):
    for _ in range(5):
        login(password="nope")
    assert lockout_remaining("boss") > 0
    APIClient().post(RESET, {"email": "boss@example.com"}, format="json")
    uid, token = reset_link_parts()
    APIClient().post(
        CONFIRM, {"uid": uid, "token": token, "new_password": NEW, "new_password_confirm": NEW}, format="json"
    )
    cache.clear()  # the per-IP login limit (5/min) is separate from the account lockout
    assert login(password=NEW).status_code == 200
