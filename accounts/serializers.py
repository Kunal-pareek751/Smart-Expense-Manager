from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password
from .models import User, Profile, UserPreference


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name"]
        read_only_fields = ["id"]


class RegisterSerializer(serializers.ModelSerializer):
    # The frontend registration form has no username field; one is
    # generated from the email address when omitted.
    username = serializers.CharField(required=False, allow_blank=True, max_length=150)
    password = serializers.CharField(write_only=True, min_length=8)
    password2 = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ["username", "email", "password", "password2", "first_name", "last_name"]

    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate_username(self, value):
        if value and User.objects.filter(username=value).exists():
            raise serializers.ValidationError("A user with this username already exists.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password2"]:
            raise serializers.ValidationError({"password": "Passwords do not match."})
        validate_password(attrs["password"])
        if not attrs.get("username"):
            attrs["username"] = self._generate_username(attrs["email"])
        return attrs

    def _generate_username(self, email):
        base = email.split("@")[0].strip().replace(" ", "") or "user"
        candidate = base
        counter = 1
        while User.objects.filter(username=candidate).exists():
            candidate = f"{base}{counter}"
            counter += 1
        return candidate

    def create(self, validated_data):
        validated_data.pop("password2")
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Profile
        fields = ["phone", "occupation", "monthly_income", "bio", "profile_image"]
        read_only_fields = ["profile_image"]


class UserPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserPreference
        fields = [
            "currency", "date_format", "first_day_of_week", "theme",
            "budget_alerts", "budget_exceeded_alerts", "monthly_report",
            "spending_insights", "product_updates", "budget_threshold",
            "analytics", "personalized_insights", "private_financial_data",
        ]

    def validate_budget_threshold(self, value):
        if value < 0 or value > 100:
            raise serializers.ValidationError("Budget threshold must be between 0 and 100.")
        return value


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)
    new_password2 = serializers.CharField(write_only=True, min_length=8)

    def validate(self, attrs):
        if attrs["new_password"] != attrs["new_password2"]:
            raise serializers.ValidationError({"new_password": "Passwords do not match."})
        validate_password(attrs["new_password"])
        return attrs

    def validate_old_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Old password is incorrect.")
        return value


class ProfileResponseSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    preferences = UserPreferenceSerializer(read_only=True)

    class Meta:
        model = Profile
        fields = ["user", "phone", "occupation", "monthly_income", "bio", "profile_image", "preferences"]
