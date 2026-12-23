"""Scoped per-IP / per-user throttles that also publish their state for X-RateLimit-* headers."""

import time

from rest_framework.throttling import SimpleRateThrottle


class RecordingScopedThrottle(SimpleRateThrottle):
    scope = None
    per_user = False

    def get_cache_key(self, request, view):
        if self.per_user and request.user and request.user.is_authenticated:
            ident = f"user:{request.user.pk}"
        else:
            ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}

    def allow_request(self, request, view):
        allowed = super().allow_request(request, view)
        if self.rate is not None and self.key is not None:
            remaining = self.num_requests - len(self.history)
            reset = int(self.history[-1] + self.duration - self.now) if self.history else self.duration
            request._request.rate_limit = {
                "limit": self.num_requests,
                "remaining": remaining,
                "reset": max(reset, 0),
                "scope": self.scope,
            }
        return allowed

    def wait(self):
        value = super().wait()
        return value if value is not None else 30  # RL-4


class PublicThrottle(RecordingScopedThrottle):
    scope = "public"


class SearchThrottle(RecordingScopedThrottle):
    scope = "search"


class LoginThrottle(RecordingScopedThrottle):
    scope = "login"


class RefreshThrottle(RecordingScopedThrottle):
    """Separate from login so page reloads in the admin never eat into sign-in attempts."""

    scope = "refresh"


class PasswordResetThrottle(RecordingScopedThrottle):
    scope = "password_reset"


class ReportThrottle(RecordingScopedThrottle):
    scope = "report"


class AdminThrottle(RecordingScopedThrottle):
    scope = "admin"
    per_user = True


class BulkThrottle(RecordingScopedThrottle):
    scope = "bulk"
    per_user = True


def now():
    return time.time()
