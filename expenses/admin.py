from django.contrib import admin
from .models import Category, Expense


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "user", "created_at"]
    list_filter = ["created_at"]
    search_fields = ["name", "user__username"]
    ordering = ["name"]


@admin.register(Expense)
class ExpenseAdmin(admin.ModelAdmin):
    list_display = ["user", "amount", "category", "payment_method", "expense_date", "created_at"]
    list_filter = ["payment_method", "expense_date", "category"]
    search_fields = ["description", "notes", "user__username"]
    ordering = ["-expense_date"]
