"""Versioned cache for public reads. One INCR invalidates every public key (O(1), race-free)."""

import hashlib
import json
import logging
import time

from django.conf import settings
from django.core.cache import cache
from django.db import transaction

logger = logging.getLogger(__name__)
VERSION_KEY = "svc:version"


class CacheService:
    @staticmethod
    def version():
        value = cache.get(VERSION_KEY)
        if value is None:
            cache.add(VERSION_KEY, 1, timeout=None)
            value = cache.get(VERSION_KEY) or 1
        return value

    @staticmethod
    def bump_version():
        def _bump():
            try:
                cache.incr(VERSION_KEY)
            except ValueError:
                cache.set(VERSION_KEY, 2, timeout=None)
            except Exception:  # Redis down: nothing cached anyway
                logger.warning("cache_bump_failed")

        transaction.on_commit(_bump)

    @classmethod
    def key(cls, namespace, params):
        raw = json.dumps(params, sort_keys=True, default=str)
        digest = hashlib.sha1(raw.encode(), usedforsecurity=False).hexdigest()[:20]
        return f"svc:v{cls.version()}:{namespace}:{digest}"

    @classmethod
    def get_or_set(cls, namespace, params, producer, ttl=None):
        """Returns (value, hit). Short lock prevents stampedes (CAC-2)."""
        ttl = ttl or settings.CACHE_TTL[namespace]
        key = cls.key(namespace, params)
        value = cache.get(key)
        if value is not None:
            return value, True
        lock_key = f"{key}:lock"
        got_lock = cache.add(lock_key, 1, timeout=5)
        if not got_lock:
            for _ in range(10):
                time.sleep(0.05)
                value = cache.get(key)
                if value is not None:
                    return value, True
        try:
            value = producer()
            cache.set(key, value, timeout=ttl)
        finally:
            if got_lock:
                cache.delete(lock_key)
        return value, False
