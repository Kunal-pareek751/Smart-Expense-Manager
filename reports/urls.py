from django.urls import path
from . import views

app_name = "reports"

urlpatterns = [
    path("monthly/", views.MonthlyReportView.as_view(), name="monthly_report"),
    path("categories/", views.CategoryReportView.as_view(), name="category_report"),
    path("daily/", views.DailyReportView.as_view(), name="daily_report"),
    path("payment-methods/", views.PaymentMethodReportView.as_view(), name="payment_method_report"),
    path("trend/", views.TrendReportView.as_view(), name="trend_report"),
    path("summary/", views.SummaryReportView.as_view(), name="summary_report"),
    path("insights/", views.InsightsReportView.as_view(), name="insights_report"),
    path("dashboard/", views.DashboardReportView.as_view(), name="dashboard_report"),
]
