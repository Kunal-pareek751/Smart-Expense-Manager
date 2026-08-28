from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    email = models.EmailField(unique=True)

    class Meta:
        db_table = "accounts_user"

    def __str__(self):
        return self.username


class Profile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    phone = models.CharField(max_length=20, blank=True, default="")
    occupation = models.CharField(max_length=100, blank=True, default="")
    monthly_income = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    bio = models.TextField(blank=True, default="")
    profile_image = models.ImageField(upload_to="profile_images/", blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "accounts_profile"

    def __str__(self):
        return f"Profile of {self.user.username}"


class UserPreference(models.Model):
    CURRENCY_CHOICES = [
        ("INR", "Indian Rupee"),
        ("USD", "US Dollar"),
        ("EUR", "Euro"),
        ("GBP", "British Pound"),
        ("JPY", "Japanese Yen"),
        ("CAD", "Canadian Dollar"),
        ("AUD", "Australian Dollar"),
    ]

    DATE_FORMAT_CHOICES = [
        ("DD/MM/YYYY", "DD/MM/YYYY"),
        ("MM/DD/YYYY", "MM/DD/YYYY"),
        ("YYYY-MM-DD", "YYYY-MM-DD"),
    ]

    FIRST_DAY_CHOICES = [
        ("Monday", "Monday"),
        ("Sunday", "Sunday"),
        ("Saturday", "Saturday"),
    ]

    THEME_CHOICES = [
        ("light", "Light"),
        ("dark", "Dark"),
        ("system", "System"),
    ]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="preferences")

    currency = models.CharField(max_length=3, choices=CURRENCY_CHOICES, default="INR")
    date_format = models.CharField(max_length=12, choices=DATE_FORMAT_CHOICES, default="DD/MM/YYYY")
    first_day_of_week = models.CharField(max_length=10, choices=FIRST_DAY_CHOICES, default="Monday")
    theme = models.CharField(max_length=10, choices=THEME_CHOICES, default="system")

    budget_alerts = models.BooleanField(default=True)
    budget_exceeded_alerts = models.BooleanField(default=True)
    monthly_report = models.BooleanField(default=True)
    spending_insights = models.BooleanField(default=True)
    product_updates = models.BooleanField(default=False)

    budget_threshold = models.PositiveIntegerField(default=80)

    analytics = models.BooleanField(default=False)
    personalized_insights = models.BooleanField(default=True)
    private_financial_data = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "accounts_user_preference"

    def __str__(self):
        return f"Preferences of {self.user.username}"
