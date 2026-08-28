from django.conf import settings
from django.db import models


class Budget(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="budgets")
    category = models.ForeignKey(
        "expenses.Category",
        on_delete=models.PROTECT,
        related_name="budgets",
        null=True,
        blank=True,
    )
    month = models.PositiveIntegerField()
    year = models.PositiveIntegerField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "budgets_budget"
        ordering = ["-year", "-month"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "category", "month", "year"],
                name="unique_budget_per_user_category_month",
            ),
        ]

    def __str__(self):
        label = self.category.name if self.category else "Monthly"
        return f"{label} - {self.month}/{self.year} - {self.amount}"
