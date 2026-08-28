from rest_framework import serializers


class PeriodQuerySerializer(serializers.Serializer):
    """Optional year/month query parameters; missing values fall back to today."""

    year = serializers.IntegerField(min_value=2000, max_value=2100, required=False)
    month = serializers.IntegerField(min_value=1, max_value=12, required=False)


class TrendQuerySerializer(serializers.Serializer):
    """Validates the trend window size."""

    months = serializers.IntegerField(min_value=1, max_value=24, required=False)
