from .base import *  # noqa: F401,F403

DEBUG = False
CELERY_TASK_ALWAYS_EAGER = True
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
GEOCODING_ENABLED = True
LOGGING = {"version": 1, "disable_existing_loggers": False}
CACHES["default"]["KEY_PREFIX"] = "nearby-test"  # noqa: F405
