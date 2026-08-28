from rest_framework import serializers
from .models import Budget


class BudgetSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True, default=None)
    spent = serializers.SerializerMethodField()
    remaining = serializers.SerializerMethodField()
    usage_percentage = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()

    class Meta:
        model = Budget
        fields = [
            "id", "category", "category_name", "month", "year",
            "amount", "spent", "remaining", "usage_percentage",
            "status", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def _get_spent(self, obj):
        from django.db.models import Sum
        from expenses.models import Expense
        qs = Expense.objects.filter(user=obj.user, expense_date__month=obj.month, expense_date__year=obj.year)
        if obj.category:
            qs = qs.filter(category=obj.category)
        result = qs.aggregate(total=Sum("amount"))
        return result["total"] or 0

    def get_spent(self, obj):
        return str(self._get_spent(obj))

    def get_remaining(self, obj):
        spent = self._get_spent(obj)
        budget_amount = obj.amount
        remaining = budget_amount - spent
        return str(max(remaining, 0))

    def get_usage_percentage(self, obj):
        spent = self._get_spent(obj)
        if obj.amount == 0:
            return 0
        return round(float(spent) / float(obj.amount) * 100, 1)

    def get_status(self, obj):
        pct = self.get_usage_percentage(obj)
        if pct >= 100:
            return "exceeded"
        elif pct >= 90:
            return "almost_reached"
        elif pct >= 70:
            return "approaching_limit"
        return "on_track"

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value

    def validate_month(self, value):
        if value < 1 or value > 12:
            raise serializers.ValidationError("Month must be between 1 and 12.")
        return value

    def validate_category(self, value):
        if value and value.user != self.context["request"].user:
            raise serializers.ValidationError("Invalid category.")
        return value


class BudgetCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Budget
        fields = ["category", "month", "year", "amount"]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value

    def validate_month(self, value):
        if value < 1 or value > 12:
            raise serializers.ValidationError("Month must be between 1 and 12.")
        return value

    def validate_category(self, value):
        if value and value.user != self.context["request"].user:
            raise serializers.ValidationError("Invalid category.")
        return value

    def validate(self, attrs):
        user = self.context["request"].user
        category = attrs.get("category")
        month = attrs["month"]
        year = attrs["year"]
        if Budget.objects.filter(user=user, category=category, month=month, year=year).exists():
            budget_type = "Category" if category else "Monthly"
            raise serializers.ValidationError(f"{budget_type} budget for this period already exists.")
        return attrs

    def create(self, validated_data):
        validated_data["user"] = self.context["request"].user
        return super().create(validated_data)
