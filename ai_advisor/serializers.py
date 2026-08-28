from rest_framework import serializers


class AIAdviceRequestSerializer(serializers.Serializer):
    """Validates the period for AI advice requests."""

    year = serializers.IntegerField(min_value=2000, max_value=2100)
    month = serializers.IntegerField(min_value=1, max_value=12)


class CategoryAdviceRequestSerializer(serializers.Serializer):
    """Validates category-specific advice requests."""

    category_id = serializers.IntegerField(min_value=1)
    year = serializers.IntegerField(min_value=2000, max_value=2100)
    month = serializers.IntegerField(min_value=1, max_value=12)


class PeriodQuerySerializer(serializers.Serializer):
    """Optional year/month query parameters; missing values fall back to today."""

    year = serializers.IntegerField(min_value=2000, max_value=2100, required=False)
    month = serializers.IntegerField(min_value=1, max_value=12, required=False)


class InsightItemSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=150)
    message = serializers.CharField(max_length=600)
    severity = serializers.ChoiceField(choices=["info", "warning", "danger"])


class RecommendationItemSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=150)
    message = serializers.CharField(max_length=600)
    priority = serializers.ChoiceField(choices=["low", "medium", "high"])


class BudgetAdviceItemSerializer(serializers.Serializer):
    category = serializers.CharField(max_length=100)
    message = serializers.CharField(max_length=600)
    priority = serializers.ChoiceField(choices=["low", "medium", "high"])


class AIAdviceResponseSerializer(serializers.Serializer):
    """Documents/validates the structured advice returned to the frontend."""

    summary = serializers.CharField(max_length=600)
    overall_status = serializers.ChoiceField(choices=["on_track", "warning", "danger", "info"])
    insights = InsightItemSerializer(many=True)
    recommendations = RecommendationItemSerializer(many=True)
    budget_advice = BudgetAdviceItemSerializer(many=True)
