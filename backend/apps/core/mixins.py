from django.conf import settings
from rest_framework.exceptions import ParseError

from .exceptions import PayloadTooLarge


class JSONBodyLimitMixin:
    """Rejects JSON bodies above JSON_BODY_LIMIT (SEC-3)."""

    body_limit = None

    def initial(self, request, *args, **kwargs):
        limit = self.body_limit or settings.JSON_BODY_LIMIT
        length = request.META.get("CONTENT_LENGTH")
        if request.method in ("POST", "PUT", "PATCH") and length:
            try:
                if int(length) > limit:
                    raise PayloadTooLarge(f"Request body too large (max {limit // 1024} KB).")
            except ValueError as exc:
                raise ParseError("Invalid Content-Length.") from exc
        super().initial(request, *args, **kwargs)
