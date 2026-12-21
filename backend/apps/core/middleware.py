import uuid

from .logging import set_request_id


class RequestIDMiddleware:
    """Gives every request an ID, echoed in X-Request-ID and in logs (H6)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        incoming = request.headers.get("X-Request-ID", "")
        request_id = incoming if 8 <= len(incoming) <= 64 and incoming.isalnum() else uuid.uuid4().hex
        request.request_id = request_id
        set_request_id(request_id)
        response = self.get_response(request)
        response["X-Request-ID"] = request_id
        set_request_id(None)
        return response


class RateLimitHeadersMiddleware:
    """Copies the throttle state recorded by our throttles into X-RateLimit-* headers."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        info = getattr(request, "rate_limit", None)
        if info:
            response["X-RateLimit-Limit"] = str(info["limit"])
            response["X-RateLimit-Remaining"] = str(max(info["remaining"], 0))
            response["X-RateLimit-Reset"] = str(info["reset"])
        return response
