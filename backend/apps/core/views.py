from django.core.cache import cache
from django.db import connection
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([])
def health(request):
    status = {"database": "ok", "redis": "ok"}
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
    except Exception:
        status["database"] = "down"
    try:
        cache.client.get_client().ping()
    except Exception:
        status["redis"] = "down"
    code = 200 if status["database"] == "ok" else 503
    return Response({"status": "ok" if code == 200 else "degraded", **status}, status=code)
