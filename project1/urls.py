from django.contrib import admin
from django.urls import path, include
from . import views
from accounts import views as views_api

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", views.health_check, name="health_check"),
    path("api/auth/", include("accounts.urls")),
    path("api/expenses/", include("expenses.urls")),
    path("api/budgets/", include("budgets.urls")),
    path("api/reports/", include("reports.urls")),
    path("api/ai/", include("ai_advisor.urls")),
    path("api/profile/", views_api.ProfileView.as_view(), name="profile_api"),
    path("api/profile/preferences/", views_api.PreferencesView.as_view(), name="preferences_api"),
    path("", views.index, name="index"),
    path("login/", views.login, name="login"),
    path("register/", views.register, name="register"),
    path("dashboard/", views.dashboard, name="dashboard"),
    path("expenses/", views.expenses, name="expenses"),
    path("add-expense/", views.add_expense, name="add_expense"),
    path("edit-expense/", views.edit_expense, name="edit_expense"),
    path("budgets/", views.budgets, name="budgets"),
    path("reports/", views.reports, name="reports"),
    path("ai-advisor/", views.ai_advisor, name="ai_advisor"),
    path("profile/", views.profile, name="profile"),
    path("settings/", views.settings, name="settings"),
]
