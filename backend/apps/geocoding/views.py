from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.throttles import SearchThrottle
from apps.services.params import parse_q

from .services import GeocodeService


class GeocodeView(APIView):
    authentication_classes = []
    throttle_classes = [SearchThrottle]

    def get(self, request):
        q = parse_q(request.query_params.get("q"))
        if not q or len(q) < 3:
            from rest_framework import serializers

            raise serializers.ValidationError({"q": ["Type at least 3 characters."]})
        results, hit = GeocodeService.search(q)
        resp = Response({"results": results, "attribution": "\u00a9 OpenStreetMap contributors"})
        resp["X-Cache"] = "HIT" if hit else "MISS"
        return resp
