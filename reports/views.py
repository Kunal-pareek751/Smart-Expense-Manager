from datetime import date

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .serializers import PeriodQuerySerializer, TrendQuerySerializer


def _resolve_period(request):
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


class MonthlyReportView(APIView):
    """GET /api/reports/monthly/?year=&month= — aggregate totals for one month."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_period(request)
        return Response(services.get_monthly_summary(request.user, year, month))


class CategoryReportView(APIView):
    """GET /api/reports/categories/?year=&month= — spending per category."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_period(request)
        return Response(services.get_category_breakdown(request.user, year, month))


class DailyReportView(APIView):
    """GET /api/reports/daily/?year=&month= — spending per day of one month."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_period(request)
        return Response(services.get_daily_breakdown(request.user, year, month))


class PaymentMethodReportView(APIView):
    """GET /api/reports/payment-methods/?year=&month= — spending per payment method."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_period(request)
        return Response(services.get_payment_method_breakdown(request.user, year, month))


class TrendReportView(APIView):
    """GET /api/reports/trend/?months=6 — total spending for the last N months."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = TrendQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        months = serializer.validated_data.get("months", services.DEFAULT_TREND_MONTHS)
        return Response(services.get_spending_trend(request.user, months))


class SummaryReportView(APIView):
    """GET /api/reports/summary/?year=&month= — overview with comparison and budget usage."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_period(request)
        return Response(services.get_report_summary(request.user, year, month))


class InsightsReportView(APIView):
    """GET /api/reports/insights/?year=&month= — rule-based spending insights."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        year, month = _resolve_period(request)
        return Response(services.get_report_insights(request.user, year, month))


class DashboardReportView(APIView):
    """GET /api/reports/dashboard/ — aggregated payload for the dashboard page."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(services.get_dashboard_data(request.user))
