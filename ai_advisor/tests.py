import json
import os
from decimal import Decimal
from unittest.mock import Mock, patch

from django.conf import settings as django_settings
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase

from accounts.models import User
from budgets.models import Budget
from expenses.models import Category, Expense

from .providers import AIProviderError, AITimeoutError, OpenAIProvider, get_provider
from .services import build_financial_context, generate_advice
from .validators import (
    AIResponseValidationError,
    parse_ai_json,
    validate_ai_advice,
)

YEAR = 2026
MONTH = 8


def make_valid_ai_payload():
    return {
        "summary": "Your spending is within budget, but Food is your largest category.",
        "overall_status": "on_track",
        "insights": [
            {
                "title": "Food spending",
                "message": "Food accounts for half of your monthly spending.",
                "severity": "info",
            }
        ],
        "recommendations": [
            {
                "title": "Reduce food expenses",
                "message": "Consider setting a weekly food spending limit.",
                "priority": "medium",
            }
        ],
        "budget_advice": [
            {
                "category": "Food",
                "message": "You have used 125% of the Food budget.",
                "priority": "high",
            }
        ],
    }


class StubProvider:
    """Deterministic stand-in for a real AI provider."""

    def __init__(self, payload=None, raw=None, error=None):
        self.payload = payload
        self.raw = raw
        self.error = error
        self.calls = []
        self.call_count = 0

    def generate_advice(self, messages):
        self.call_count += 1
        self.calls.append(messages)
        if self.error is not None:
            raise self.error
        if self.raw is not None:
            return self.raw
        return json.dumps(self.payload)


class BaseAIAdvisorTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user_a = User.objects.create_user(
            username="alice", email="alice@example.com", password="testpass123"
        )
        cls.user_b = User.objects.create_user(
            username="bob", email="bob@example.com", password="testpass123"
        )

        # Default categories are created automatically by an accounts
        # post_save signal; reuse them instead of duplicating.
        cls.food_a = Category.objects.get(user=cls.user_a, name="Food")
        cls.travel_a = Category.objects.get(user=cls.user_a, name="Travel")
        cls.shopping_a = Category.objects.get(user=cls.user_a, name="Shopping")
        cls.food_b = Category.objects.get(user=cls.user_b, name="Food")

        expense_specs = [
            # August 2026 for user A: total 5000 across 6 transactions
            (cls.food_a, "1000.00", "2026-08-02", "Groceries week 1"),
            (cls.food_a, "800.00", "2026-08-09", "Groceries week 2"),
            (cls.food_a, "700.00", "2026-08-16", "Dinner out"),
            (cls.travel_a, "1500.00", "2026-08-05", "Train tickets"),
            (cls.travel_a, "500.00", "2026-08-12", "Cab rides"),
            (cls.shopping_a, "500.00", "2026-08-15", "New shoes"),
            # July 2026 for user A: total 2000
            (cls.food_a, "1000.00", "2026-07-10", "July groceries"),
            (cls.travel_a, "1000.00", "2026-07-20", "July trip"),
        ]
        Expense.objects.bulk_create(
            Expense(
                user=cls.user_a,
                category=category,
                amount=Decimal(amount),
                description=description,
                expense_date=expense_date,
            )
            for category, amount, expense_date, description in expense_specs
        )

        # User B data must never leak into user A reports/advice.
        Expense.objects.create(
            user=cls.user_b,
            category=cls.food_b,
            amount=Decimal("999.99"),
            description="Bob private expense",
            expense_date="2026-08-03",
        )

        Budget.objects.create(
            user=cls.user_a, category=None, month=MONTH, year=YEAR, amount=Decimal("10000.00")
        )
        Budget.objects.create(
            user=cls.user_a, category=cls.food_a, month=MONTH, year=YEAR, amount=Decimal("2000.00")
        )

    def setUp(self):
        cache.clear()
        self.client.force_authenticate(user=self.user_a)


class AdviceEndpointTests(BaseAIAdvisorTestCase):
    def test_authenticated_user_gets_ai_advice(self):
        stub = StubProvider(payload=make_valid_ai_payload())
        with patch("ai_advisor.services.get_provider", return_value=stub):
            response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["source"], "ai")
        self.assertEqual(response.data["period"], {"year": YEAR, "month": MONTH})
        advice = response.data["advice"]
        self.assertIn("summary", advice)
        self.assertEqual(advice["overall_status"], "on_track")
        self.assertEqual(len(advice["insights"]), 1)
        self.assertEqual(stub.call_count, 1)

    def test_unauthenticated_request_rejected(self):
        self.client.force_authenticate(user=None)
        response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})
        self.assertEqual(response.status_code, 401)

    def test_invalid_month_rejected(self):
        response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": 13})
        self.assertEqual(response.status_code, 400)

    def test_invalid_year_rejected(self):
        response = self.client.post("/api/ai/advice/", {"year": 1999, "month": MONTH})
        self.assertEqual(response.status_code, 400)

    def test_non_integer_period_rejected(self):
        response = self.client.post("/api/ai/advice/", {"year": "abc", "month": MONTH})
        self.assertEqual(response.status_code, 400)

    def test_no_data_skips_ai_and_uses_fallback(self):
        user_c = User.objects.create_user(
            username="carol", email="carol@example.com", password="testpass123"
        )
        self.client.force_authenticate(user=user_c)
        mock_get_provider = Mock()
        with patch("ai_advisor.services.get_provider", mock_get_provider):
            response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["source"], "fallback")
        self.assertEqual(
            response.data["advice"]["summary"],
            "Add a few expenses first so personalized spending advice can be generated.",
        )
        self.assertEqual(response.data["advice"]["overall_status"], "info")
        mock_get_provider.assert_not_called()

    def test_provider_failure_triggers_fallback(self):
        stub = StubProvider(error=AIProviderError("AI provider request failed."))
        with patch("ai_advisor.services.get_provider", return_value=stub):
            response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["source"], "fallback")
        self.assertIn("summary", response.data["advice"])
        self.assertTrue(response.data["advice"]["recommendations"])

    def test_provider_timeout_triggers_fallback(self):
        stub = StubProvider(error=AITimeoutError("AI provider request timed out."))
        with patch("ai_advisor.services.get_provider", return_value=stub):
            response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["source"], "fallback")

    def test_malformed_json_triggers_fallback(self):
        stub = StubProvider(raw="this is not json at all")
        with patch("ai_advisor.services.get_provider", return_value=stub):
            response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["source"], "fallback")

    def test_invalid_structure_triggers_fallback(self):
        stub = StubProvider(raw=json.dumps({"unexpected": "shape"}))
        with patch("ai_advisor.services.get_provider", return_value=stub):
            response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["source"], "fallback")

    def test_api_key_never_exposed_in_response(self):
        stub = StubProvider(error=AIProviderError("AI provider request failed."))
        env = {"OPENAI_API_KEY": "sk-super-secret-test-key"}
        with patch.dict(os.environ, env), patch(
            "ai_advisor.services.get_provider", return_value=stub
        ):
            response = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("sk-super-secret-test-key", response.content.decode())

    def test_prompt_contains_system_rules_and_no_pii(self):
        stub = StubProvider(payload=make_valid_ai_payload())
        with patch("ai_advisor.services.get_provider", return_value=stub):
            self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        messages = stub.calls[0]
        self.assertEqual(messages[0]["role"], "system")
        self.assertIn("personal spending advisor", messages[0]["content"])
        user_content = messages[1]["content"]
        self.assertNotIn("alice", user_content)
        self.assertNotIn("alice@example.com", user_content)
        self.assertNotIn("password", user_content.lower())


class RateLimitTests(BaseAIAdvisorTestCase):
    def test_rate_limit_blocks_excessive_requests(self):
        rates = {
            **django_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],
            "ai_advice": "2/min",
        }
        stub = StubProvider(payload=make_valid_ai_payload())
        with override_settings(
            REST_FRAMEWORK={
                **django_settings.REST_FRAMEWORK,
                "DEFAULT_THROTTLE_RATES": rates,
            }
        ), patch("ai_advisor.services.get_provider", return_value=stub):
            first = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})
            second = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})
            third = self.client.post("/api/ai/advice/", {"year": YEAR, "month": MONTH})

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(third.status_code, 429)
        self.assertEqual(stub.call_count, 2)


class QuickAdviceTests(BaseAIAdvisorTestCase):
    def test_quick_advice_does_not_call_ai_provider(self):
        mock_get_provider = Mock()
        with patch("ai_advisor.services.get_provider", mock_get_provider):
            response = self.client.get(f"/api/ai/quick-advice/?year={YEAR}&month={MONTH}")

        self.assertEqual(response.status_code, 200)
        mock_get_provider.assert_not_called()
        self.assertTrue(response.data["advice"])
        priorities = {item["priority"] for item in response.data["advice"]}
        self.assertTrue(priorities.issubset({"low", "medium", "high"}))

    def test_quick_advice_reports_budget_usage(self):
        response = self.client.get(f"/api/ai/quick-advice/?year={YEAR}&month={MONTH}")
        messages = " ".join(item["message"] for item in response.data["advice"])
        self.assertIn("50.0%", messages)

    def test_quick_advice_unauthenticated_rejected(self):
        self.client.force_authenticate(user=None)
        response = self.client.get("/api/ai/quick-advice/")
        self.assertEqual(response.status_code, 401)

    def test_quick_advice_invalid_query_params_rejected(self):
        response = self.client.get("/api/ai/quick-advice/?month=99")
        self.assertEqual(response.status_code, 400)


class CategoryAdviceTests(BaseAIAdvisorTestCase):
    def test_category_advice_for_own_category(self):
        response = self.client.post(
            "/api/ai/category-advice/",
            {"category_id": self.food_a.id, "year": YEAR, "month": MONTH},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["category"]["name"], "Food")
        stats = response.data["stats"]
        self.assertEqual(stats["spent"], "2500.00")
        self.assertEqual(stats["budget"], "2000.00")
        self.assertEqual(stats["usage_percentage"], 125.0)
        self.assertTrue(response.data["advice"])

    def test_user_cannot_access_other_users_category(self):
        response = self.client.post(
            "/api/ai/category-advice/",
            {"category_id": self.food_b.id, "year": YEAR, "month": MONTH},
        )
        self.assertEqual(response.status_code, 404)

    def test_category_advice_requires_authentication(self):
        self.client.force_authenticate(user=None)
        response = self.client.post(
            "/api/ai/category-advice/",
            {"category_id": self.food_a.id, "year": YEAR, "month": MONTH},
        )
        self.assertEqual(response.status_code, 401)

    def test_category_advice_invalid_month_rejected(self):
        response = self.client.post(
            "/api/ai/category-advice/",
            {"category_id": self.food_a.id, "year": YEAR, "month": 0},
        )
        self.assertEqual(response.status_code, 400)


class SavingSuggestionsTests(BaseAIAdvisorTestCase):
    def test_saving_suggestions_returned(self):
        response = self.client.get(f"/api/ai/saving-suggestions/?year={YEAR}&month={MONTH}")
        self.assertEqual(response.status_code, 200)
        suggestions = response.data["suggestions"]
        self.assertTrue(suggestions)
        for suggestion in suggestions:
            self.assertIn("title", suggestion)
            self.assertIn("message", suggestion)
            self.assertIn(suggestion["priority"], ["low", "medium", "high"])

    def test_saving_suggestions_flag_over_budget_category(self):
        response = self.client.get(f"/api/ai/saving-suggestions/?year={YEAR}&month={MONTH}")
        titles = " ".join(item["title"] for item in response.data["suggestions"])
        self.assertIn("Food", titles)

    def test_saving_suggestions_require_authentication(self):
        self.client.force_authenticate(user=None)
        response = self.client.get("/api/ai/saving-suggestions/")
        self.assertEqual(response.status_code, 401)


class FinancialContextTests(BaseAIAdvisorTestCase):
    def test_context_is_isolated_per_user(self):
        context = build_financial_context(self.user_a, YEAR, MONTH)
        serialized = json.dumps(context)
        self.assertNotIn("999.99", serialized)
        self.assertNotIn("Bob private expense", serialized)
        self.assertNotIn("bob", serialized.lower())
        names = {category["name"] for category in context["categories"]}
        self.assertEqual(names, {"Food", "Travel", "Shopping"})

    def test_context_calculations_are_correct(self):
        context = build_financial_context(self.user_a, YEAR, MONTH)
        self.assertTrue(context["has_expenses"])
        self.assertEqual(context["current_month"]["total_spent"], "5000.00")
        self.assertEqual(context["current_month"]["transaction_count"], 6)
        self.assertEqual(context["previous_month"]["total_spent"], "2000.00")
        self.assertEqual(context["budget"]["amount"], "10000.00")
        self.assertEqual(context["budget"]["usage_percentage"], 50.0)
        top = context["categories"][0]
        self.assertEqual(top["name"], "Food")
        self.assertEqual(top["percentage_of_total"], 50.0)
        self.assertEqual(top["usage_percentage"], 125.0)

    def test_generate_advice_fallback_when_no_provider_configured(self):
        with patch("ai_advisor.services.get_provider", return_value=None):
            result = generate_advice(self.user_a, YEAR, MONTH)
        self.assertEqual(result["source"], "fallback")
        self.assertIn("summary", result["advice"])


class ValidatorTests(APITestCase):
    def test_parse_ai_json_accepts_markdown_fences(self):
        raw = "```json\n" + json.dumps(make_valid_ai_payload()) + "\n```"
        parsed = parse_ai_json(raw)
        self.assertEqual(parsed["overall_status"], "on_track")

    def test_parse_ai_json_rejects_garbage(self):
        with self.assertRaises(AIResponseValidationError):
            parse_ai_json("totally not json")

    def test_validate_accepts_valid_payload(self):
        validated = validate_ai_advice(make_valid_ai_payload())
        self.assertEqual(validated["overall_status"], "on_track")
        self.assertEqual(len(validated["insights"]), 1)

    def test_validate_rejects_missing_summary(self):
        payload = make_valid_ai_payload()
        del payload["summary"]
        with self.assertRaises(AIResponseValidationError):
            validate_ai_advice(payload)

    def test_validate_rejects_unknown_status(self):
        payload = make_valid_ai_payload()
        payload["overall_status"] = "amazing"
        with self.assertRaises(AIResponseValidationError):
            validate_ai_advice(payload)

    def test_validate_drops_items_with_invalid_severity(self):
        payload = make_valid_ai_payload()
        payload["insights"][0]["severity"] = "critical"
        validated = validate_ai_advice(payload)
        self.assertEqual(validated["insights"], [])
        self.assertEqual(len(validated["recommendations"]), 1)

    def test_validate_drops_items_with_missing_text(self):
        payload = make_valid_ai_payload()
        payload["recommendations"][0]["message"] = ""
        validated = validate_ai_advice(payload)
        self.assertEqual(validated["recommendations"], [])


class ProviderConfigTests(APITestCase):
    def test_openai_provider_unconfigured_without_key(self):
        env = {k: v for k, v in os.environ.items() if k != "OPENAI_API_KEY"}
        with patch.dict(os.environ, env, clear=True):
            provider = OpenAIProvider()
        self.assertFalse(provider.is_configured())

    def test_openai_provider_configured_with_key(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "sk-test"}):
            provider = OpenAIProvider(api_key="sk-test")
        self.assertTrue(provider.is_configured())

    def test_get_provider_returns_none_when_disabled(self):
        with patch.dict(os.environ, {"AI_PROVIDER": "none", "OPENAI_API_KEY": "sk-test"}):
            self.assertIsNone(get_provider())

    def test_get_provider_returns_none_without_key(self):
        env = {k: v for k, v in os.environ.items() if k != "OPENAI_API_KEY"}
        with patch.dict(os.environ, {**env, "AI_PROVIDER": "openai"}, clear=True):
            self.assertIsNone(get_provider())

    def test_unconfigured_provider_raises_clean_error(self):
        provider = OpenAIProvider(api_key=None)
        with self.assertRaises(AIProviderError):
            provider.generate_advice([{"role": "user", "content": "hi"}])
