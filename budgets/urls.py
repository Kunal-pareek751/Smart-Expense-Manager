from django.urls import path
from . import views

app_name = "budgets"

urlpatterns = [
    path("monthly/", views.MonthlyBudgetListCreateView.as_view(), name="monthly_budget_list_create"),
    path("monthly/<int:pk>/", views.MonthlyBudgetDetailView.as_view(), name="monthly_budget_detail"),
    path("categories/", views.CategoryBudgetListCreateView.as_view(), name="category_budget_list_create"),
    path("categories/<int:pk>/", views.CategoryBudgetDetailView.as_view(), name="category_budget_detail"),
    path("summary/", views.BudgetSummaryView.as_view(), name="budget_summary"),
    path("summary/categories/", views.CategoryBudgetSummaryView.as_view(), name="category_budget_summary"),
    path("alerts/", views.BudgetAlertsView.as_view(), name="budget_alerts"),
    path("highest-risk/", views.HighestRiskView.as_view(), name="highest_risk"),
    path("insights/", views.BudgetInsightsView.as_view(), name="budget_insights"),
]
