from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import User, Profile, UserPreference


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = ["username", "email", "first_name", "last_name", "is_active", "date_joined"]
    list_filter = ["is_active", "is_staff", "date_joined"]
    search_fields = ["username", "email"]
    ordering = ["-date_joined"]


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ["user", "occupation", "monthly_income", "created_at"]
    search_fields = ["user__username", "occupation"]
    list_filter = ["created_at"]


@admin.register(UserPreference)
class UserPreferenceAdmin(admin.ModelAdmin):
    list_display = ["user", "currency", "theme", "budget_threshold"]
    search_fields = ["user__username"]
    list_filter = ["currency", "theme"]
