from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F401,F403
from .base import env

DEBUG = False

# Refuse to start with a missing or weak secret.
SECRET_KEY = env("SECRET_KEY", default="")
# 40+ characters: Render's generated values are 44-character base64 (256 random bits).
if len(SECRET_KEY) < 40 or len(set(SECRET_KEY)) < 10 or SECRET_KEY.startswith(("dev-", "django-insecure-")):
    raise ImproperlyConfigured("Set SECRET_KEY to a random string of at least 40 characters (openssl rand -base64 48).")

CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=[])
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = env.int("SECURE_HSTS_SECONDS", default=3600)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

# Caddy redirects HTTP to HTTPS and sets HSTS in front of Django; a DuckDNS subdomain can't use
# includeSubDomains/preload, so those checks don't apply here.
# W009 asks for 50+ characters; a generated 256-bit key (44 base64 characters) is already strong.
SILENCED_SYSTEM_CHECKS = ["security.W005", "security.W008", "security.W009", "security.W021"]
