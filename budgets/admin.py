from django.contrib import admin
from .models import Budget


@admin.register(Budget)
class BudgetAdmin(admin.ModelAdmin):
    list_display = ["user", "category", "month", "year", "amount", "created_at"]
    list_filter = ["month", "year"]
    search_fields = ["user__username"]
    ordering = ["-year", "-month"]
