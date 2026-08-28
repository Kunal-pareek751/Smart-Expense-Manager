from django.urls import path
from . import views

app_name = "expenses"

urlpatterns = [
    path("", views.ExpenseListCreateView.as_view(), name="expense_list_create"),
    path("<int:pk>/", views.ExpenseDetailView.as_view(), name="expense_detail"),
    path("categories/", views.CategoryListCreateView.as_view(), name="category_list_create"),
    path("categories/<int:pk>/", views.CategoryDetailView.as_view(), name="category_detail"),
    path("summary/", views.ExpenseSummaryView.as_view(), name="expense_summary"),
    path("summary/monthly/", views.MonthlySummaryView.as_view(), name="monthly_summary"),
    path("summary/categories/", views.CategorySummaryView.as_view(), name="category_summary"),
    path("summary/payment-methods/", views.PaymentMethodSummaryView.as_view(), name="payment_method_summary"),
]
