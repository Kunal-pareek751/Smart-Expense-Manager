from datetime import date

from django.conf import settings as django_settings
from django.core.exceptions import ImproperlyConfigured
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from . import services
from .serializers import (
    AIAdviceRequestSerializer,
    CategoryAdviceRequestSerializer,
    PeriodQuerySerializer,
)


class AIAdviceRateThrottle(SimpleRateThrottle):
    """
    Per-user rate limit for expensive AI generation requests.
    The rate is configured in settings: REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["ai_advice"].
    The rate is read from live settings on every request so it can be
    adjusted (or overridden in tests) without restarting the server.
    """

    scope = "ai_advice"

    def get_rate(self):
        rates = django_settings.REST_FRAMEWORK.get("DEFAULT_THROTTLE_RATES", {})
        try:
            return rates[self.scope]
        except KeyError:
            raise ImproperlyConfigured(
                "No default throttle rate set for '%s' scope" % self.scope
            )

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": request.user.pk}


def _resolve_query_period(request):
    """Validate optional year/month query params; default to the current month."""
    params = {
        key: request.query_params[key]
        for key in ("year", "month")
        if key in request.query_params
    }
    serializer = PeriodQuerySerializer(data=params)
    serializer.is_valid(raise_exception=True)
    today = date.today()
    return (
        serializer.validated_data.get("year", today.year),
        serializer.validated_data.get("month", today.month),
    )


class AIAdviceView(APIView):
    """POST /api/ai/advice/ — personalized AI advice (rate limited)."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [AIAdviceRateThrottle]

    def post(self, request):
        serializer = AIAdviceRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = services.generate_advice(
            request.user,
            serializer.validated_data["year"],
            serializer.validated_data["month"],
        )
        return Response(result, status=status.HTTP_200_OK)


class QuickAdviceView(APIView):
    """GET /api/ai/quick-advice/ — fast rule-based advice; never calls the AI provider."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_query_period(request)
        result = services.get_quick_advice(request.user, year, month)
        return Response(
            {"period": {"year": year, "month": month}, **result},
            status=status.HTTP_200_OK,
        )


class CategoryAdviceView(APIView):
    """POST /api/ai/category-advice/ — rule-based advice for one category."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CategoryAdviceRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = services.get_category_advice(
            request.user,
            serializer.validated_data["category_id"],
            serializer.validated_data["year"],
            serializer.validated_data["month"],
        )
        return Response(result, status=status.HTTP_200_OK)


class SavingSuggestionsView(APIView):
    """GET /api/ai/saving-suggestions/ — rule-based saving suggestions."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_query_period(request)
        result = services.get_saving_suggestions(request.user, year, month)
        return Response(
            {"period": {"year": year, "month": month}, **result},
            status=status.HTTP_200_OK,
        )
