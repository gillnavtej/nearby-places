"""One error envelope for every API error: {"error": {code, message, fields?, details?}, "request_id"}."""

import logging

from django.core.exceptions import PermissionDenied
from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_handler

from .logging import get_request_id

logger = logging.getLogger(__name__)


class DomainError(exceptions.APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "bad_request"
    default_detail = "Bad request."

    def __init__(self, message=None, code=None, details=None, status_code=None):
        super().__init__(message or self.default_detail, code or self.default_code)
        self.error_code = code or self.default_code
        self.details = details
        if status_code:
            self.status_code = status_code


class InvalidCategory(DomainError):
    default_code = "invalid_category"
    default_detail = "Unknown category. Pick one from the list."


class Conflict(DomainError):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "This service changed since you opened it. Reload to see the latest."


class AccountLocked(DomainError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_code = "account_locked"


class GeocoderUnavailable(DomainError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "geocoder_unavailable"
    default_detail = "Place search unavailable \u2014 tap the map instead."


class PayloadTooLarge(DomainError):
    status_code = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
    default_code = "payload_too_large"


CODE_MAP = {
    exceptions.NotAuthenticated: "not_authenticated",
    exceptions.AuthenticationFailed: "not_authenticated",
    exceptions.PermissionDenied: "permission_denied",
    exceptions.NotFound: "not_found",
    exceptions.Throttled: "rate_limited",
    exceptions.MethodNotAllowed: "method_not_allowed",
    exceptions.ParseError: "parse_error",
    exceptions.UnsupportedMediaType: "unsupported_media_type",
    exceptions.ValidationError: "validation_error",
}

MESSAGES = {
    "not_authenticated": "Please sign in.",
    "permission_denied": "You don't have access to this.",
    "not_found": "Not found.",
    "validation_error": "Some fields are invalid.",
}


def _envelope(code, message, status_code, fields=None, details=None, headers=None):
    error = {"code": code, "message": message}
    if fields:
        error["fields"] = fields
    if details:
        error["details"] = details
    return Response({"error": error, "request_id": get_request_id()}, status=status_code, headers=headers)


def exception_handler(exc, context):
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, PermissionDenied):
        exc = exceptions.PermissionDenied()

    response = drf_handler(exc, context)
    if response is None:
        logger.exception("unhandled_error")
        return _envelope("server_error", "Something went wrong. Please try again.", 500)

    if isinstance(exc, DomainError):
        return _envelope(exc.error_code, str(exc.detail), exc.status_code, details=exc.details)

    code = next((c for cls, c in CODE_MAP.items() if isinstance(exc, cls)), "error")
    headers = {k: v for k, v in response.items() if k in ("Retry-After", "WWW-Authenticate")}

    if isinstance(exc, exceptions.ValidationError):
        data = exc.detail
        if isinstance(data, dict):
            fields = {k: [str(m) for m in (v if isinstance(v, list) else [v])] for k, v in data.items()}
            non_field = fields.pop("non_field_errors", None)
            message = non_field[0] if non_field else MESSAGES["validation_error"]
            return _envelope(code, message, response.status_code, fields=fields or None, headers=headers)
        msgs = [str(m) for m in (data if isinstance(data, list) else [data])]
        return _envelope(code, msgs[0] if msgs else MESSAGES["validation_error"], response.status_code)

    if isinstance(exc, exceptions.Throttled):
        wait = int(exc.wait or 30)
        headers["Retry-After"] = str(wait)
        return _envelope(code, "Too many requests.", 429, details={"retry_after": wait}, headers=headers)

    message = MESSAGES.get(code) or str(getattr(exc, "detail", "Error"))
    return _envelope(code, message, response.status_code, headers=headers)
