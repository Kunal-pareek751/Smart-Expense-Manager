from decimal import Decimal

from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from budgets.models import Budget
from expenses.models import Category, Expense

YEAR = 2026
MONTH = 8


class BaseReportTestCase(APITestCase):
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
                payment_method="upi",
            )
            for category, amount, expense_date, description in expense_specs
        )

        # One expense for user B in August 2026 — must never leak to user A.
        Expense.objects.create(
            user=cls.user_b,
            category=cls.food_b,
            amount=Decimal("999.00"),
            description="Bob lunch",
            expense_date="2026-08-20",
        )

        cls.monthly_budget = Budget.objects.create(
            user=cls.user_a, category=None, month=8, year=2026, amount=Decimal("10000.00")
        )
        cls.food_budget = Budget.objects.create(
            user=cls.user_a, category=cls.food_a, month=8, year=2026, amount=Decimal("3000.00")
        )

    def setUp(self):
        self.client.force_authenticate(user=self.user_a)


class ReportAuthTests(APITestCase):
    """All report endpoints require authentication."""

    endpoints = [
        "/api/reports/monthly/",
        "/api/reports/categories/",
        "/api/reports/daily/",
        "/api/reports/payment-methods/",
        "/api/reports/trend/",
        "/api/reports/summary/",
        "/api/reports/insights/",
        "/api/reports/dashboard/",
    ]

    def test_all_endpoints_require_authentication(self):
        for endpoint in self.endpoints:
            with self.subTest(endpoint=endpoint):
                response = self.client.get(endpoint)
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class MonthlyReportTests(BaseReportTestCase):
    def test_monthly_totals(self):
        response = self.client.get(f"/api/reports/monthly/?year={YEAR}&month={MONTH}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data["year"], YEAR)
        self.assertEqual(data["month"], MONTH)
        self.assertEqual(data["total_expenses"], "5000.00")
        self.assertEqual(data["transaction_count"], 6)
        self.assertEqual(data["highest_expense"], "1500.00")
        self.assertEqual(data["lowest_expense"], "500.00")
        self.assertEqual(data["average_expense"], "833.33")
        self.assertEqual(data["days_with_expenses"], 6)

    def test_monthly_empty_period(self):
        response = self.client.get("/api/reports/monthly/?year=2030&month=1")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data["total_expenses"], "0.00")
        self.assertEqual(data["transaction_count"], 0)

    def test_monthly_invalid_year(self):
        response = self.client.get("/api/reports/monthly/?year=1999&month=8")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_monthly_invalid_month(self):
        response = self.client.get("/api/reports/monthly/?year=2026&month=13")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_monthly_non_integer_params(self):
        response = self.client.get("/api/reports/monthly/?year=abc&month=8")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class CategoryReportTests(BaseReportTestCase):
    def test_category_breakdown_sorted_desc_with_percentages(self):
        response = self.client.get(f"/api/reports/categories/?year={YEAR}&month={MONTH}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data["total_expenses"], "5000.00")

        categories = data["categories"]
        self.assertEqual(len(categories), 3)
        totals = [c["total"] for c in categories]
        self.assertEqual(totals, ["2500.00", "2000.00", "500.00"])
        self.assertEqual(categories[0]["category"], "Food")
        self.assertEqual(categories[0]["percentage"], 50.0)
        self.assertEqual(categories[0]["transaction_count"], 3)

    def test_category_breakdown_excludes_other_users(self):
        response = self.client.get(f"/api/reports/categories/?year={YEAR}&month={MONTH}")
        names = [c["category"] for c in response.json()["categories"]]
        self.assertNotIn("999.00", names)


class DailyReportTests(BaseReportTestCase):
    def test_daily_rows_ordered_by_date(self):
        response = self.client.get(f"/api/reports/daily/?year={YEAR}&month={MONTH}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        days = data["days"]
        self.assertEqual(len(days), 6)
        dates = [d["date"] for d in days]
        self.assertEqual(dates, sorted(dates))
        self.assertEqual(dates[0], "2026-08-02")
        aug16 = next(d for d in days if d["date"] == "2026-08-16")
        self.assertEqual(aug16["total"], "700.00")
        self.assertEqual(data["total_expenses"], "5000.00")


class PaymentMethodReportTests(BaseReportTestCase):
    def test_payment_method_labels_and_totals(self):
        response = self.client.get(f"/api/reports/payment-methods/?year={YEAR}&month={MONTH}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        methods = data["payment_methods"]
        self.assertEqual(len(methods), 1)
        upi = methods[0]
        self.assertEqual(upi["payment_method"], "upi")
        self.assertEqual(upi["label"], "UPI")
        self.assertEqual(upi["total"], "5000.00")
        self.assertEqual(upi["transaction_count"], 6)
        self.assertEqual(upi["percentage"], 100.0)


class TrendReportTests(BaseReportTestCase):
    def test_trend_defaults_to_six_months(self):
        response = self.client.get("/api/reports/trend/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data["months"], 6)
        self.assertEqual(len(data["trend"]), 6)

    def test_trend_window_and_values(self):
        from .services import get_spending_trend

        result = get_spending_trend(self.user_a, months=2, end_year=2026, end_month=8)
        trend = result["trend"]
        self.assertEqual(len(trend), 2)
        self.assertEqual(trend[0]["label"], "Jul 2026")
        self.assertEqual(trend[0]["total"], "2000.00")
        self.assertEqual(trend[1]["label"], "Aug 2026")
        self.assertEqual(trend[1]["total"], "5000.00")

    def test_trend_invalid_months(self):
        response = self.client.get("/api/reports/trend/?months=0")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        response = self.client.get("/api/reports/trend/?months=25")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        response = self.client.get("/api/reports/trend/?months=abc")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class SummaryReportTests(BaseReportTestCase):
    def test_summary_comparison_and_budget_usage(self):
        response = self.client.get(f"/api/reports/summary/?year={YEAR}&month={MONTH}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertEqual(data["current_month"]["total_expenses"], "5000.00")
        self.assertEqual(data["previous_month"]["total_expenses"], "2000.00")
        self.assertEqual(data["previous_month"]["year"], 2026)
        self.assertEqual(data["previous_month"]["month"], 7)

        comparison = data["comparison"]
        self.assertEqual(comparison["direction"], "increase")
        self.assertEqual(comparison["change_amount"], "3000.00")
        self.assertEqual(comparison["change_percentage"], 150.0)

        budget_usage = data["budget_usage"]
        self.assertEqual(budget_usage["monthly_budget"], "10000.00")
        self.assertEqual(budget_usage["total_spent"], "5000.00")
        self.assertEqual(budget_usage["remaining"], "5000.00")
        self.assertEqual(budget_usage["usage_percentage"], 50.0)

    def test_summary_decrease_direction(self):
        response = self.client.get("/api/reports/summary/?year=2026&month=9")
        data = response.json()
        # September has no expenses; August had 5000.
        self.assertEqual(data["comparison"]["direction"], "decrease")
        self.assertEqual(data["comparison"]["change_amount"], "5000.00")
        self.assertEqual(data["comparison"]["change_percentage"], 100.0)

    def test_summary_no_budget_set(self):
        response = self.client.get("/api/reports/summary/?year=2026&month=9")
        budget_usage = response.json()["budget_usage"]
        self.assertEqual(budget_usage["monthly_budget"], "0.00")
        self.assertIsNone(budget_usage["usage_percentage"])
        self.assertEqual(budget_usage["over_budget"], "0.00")


class InsightsReportTests(BaseReportTestCase):
    def test_insights_content(self):
        response = self.client.get(f"/api/reports/insights/?year={YEAR}&month={MONTH}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        insights = response.json()["insights"]
        self.assertTrue(any("Food" in i for i in insights))
        self.assertTrue(any("50%" in i or "budget" in i.lower() for i in insights))

    def test_insights_empty_month(self):
        response = self.client.get("/api/reports/insights/?year=2030&month=5")
        data = response.json()
        self.assertEqual(data["insights"], ["No expenses recorded for this month yet."])


class DashboardReportTests(BaseReportTestCase):
    def test_dashboard_payload_shape(self):
        response = self.client.get("/api/reports/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()

        self.assertEqual(data["period"]["year"], YEAR)
        self.assertEqual(data["summary"]["total_expenses"], "5000.00")
        self.assertTrue(data["categories"])
        self.assertEqual(len(data["trend"]), 6)
        self.assertEqual(data["budget_usage"]["monthly_budget"], "10000.00")

        recent = data["recent_transactions"]
        self.assertLessEqual(len(recent), 5)
        first = recent[0]
        expected_keys = {"id", "description", "amount", "category", "payment_method", "expense_date"}
        self.assertEqual(set(first.keys()), expected_keys)

    def test_dashboard_user_isolation(self):
        response = self.client.get("/api/reports/dashboard/")
        data = response.json()
        descriptions = [t["description"] for t in data["recent_transactions"]]
        self.assertNotIn("Bob lunch", descriptions)
        self.assertEqual(data["summary"]["total_expenses"], "5000.00")

    def test_dashboard_user_b_sees_only_own_data(self):
        self.client.force_authenticate(user=self.user_b)
        response = self.client.get("/api/reports/dashboard/")
        data = response.json()
        self.assertEqual(data["summary"]["total_expenses"], "999.00")
        self.assertEqual(data["summary"]["transaction_count"], 1)
