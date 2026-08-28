"""
Reports & analytics service layer.

All financial calculations live here so Django remains the single
source of truth; the frontend only displays what these functions return.

Conventions (matching the rest of the API):
  - money values are Decimal quantized to 2 decimal places, serialized as strings
  - percentages are floats rounded to 1 decimal place, or None when undefined
  - every query is filtered by user for strict data isolation
"""

import calendar
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

from django.db.models import Avg, Count, Max, Min, Sum
from django.db.models.functions import TruncDay, TruncMonth

from budgets.models import Budget
from expenses.models import Expense

ZERO = Decimal("0.00")
TWO_PLACES = Decimal("0.01")
ONE_PLACE = Decimal("0.1")

DEFAULT_TREND_MONTHS = 6
MAX_TREND_MONTHS = 24
RECENT_TRANSACTIONS_LIMIT = 5


def _money(value):
    """Quantize a value to 2dp and serialize as a string."""
    return str(Decimal(value or ZERO).quantize(TWO_PLACES, rounding=ROUND_HALF_UP))


def _percentage(part, whole):
    """Percentage of part over whole as a float rounded to 1dp, or None."""
    whole = Decimal(whole or ZERO)
    if whole <= 0:
        return None
    result = Decimal(part or ZERO) / whole * Decimal("100")
    return float(result.quantize(ONE_PLACE, rounding=ROUND_HALF_UP))


def _as_date(value):
    """Coerce a TruncDay/TruncMonth result to datetime.date across backends."""
    if hasattr(value, "date") and not isinstance(value, date):
        return value.date()
    return value


def month_bounds(year, month):
    """Return (first_day, exclusive_end) for the given month."""
    start = date(year, month, 1)
    if month == 12:
        end = date(year + 1, 1, 1)
    else:
        end = date(year, month + 1, 1)
    return start, end


def previous_period(year, month):
    """Return (year, month) of the previous month."""
    if month == 1:
        return year - 1, 12
    return year, month - 1


def shift_period(year, month, offset):
    """Return (year, month) shifted by offset months."""
    index = year * 12 + (month - 1) + offset
    return index // 12, (index % 12) + 1


def validate_period(year, month):
    """Return (year, month) as ints or raise ValueError for invalid input."""
    try:
        year = int(year)
        month = int(month)
    except (TypeError, ValueError):
        raise ValueError("year and month must be integers.")
    if not 2000 <= year <= 2100:
        raise ValueError("year must be between 2000 and 2100.")
    if not 1 <= month <= 12:
        raise ValueError("month must be between 1 and 12.")
    return year, month


def validate_trend_months(months):
    """Return months as int or raise ValueError; defaults to 6, max 24."""
    if months in (None, ""):
        return DEFAULT_TREND_MONTHS
    try:
        months = int(months)
    except (TypeError, ValueError):
        raise ValueError("months must be an integer.")
    if not 1 <= months <= MAX_TREND_MONTHS:
        raise ValueError(f"months must be between 1 and {MAX_TREND_MONTHS}.")
    return months


# ---------------------------------------------------------------------------
# aggregations
# ---------------------------------------------------------------------------

def get_monthly_summary(user, year, month):
    """Aggregate totals for a single month."""
    qs = Expense.objects.filter(user=user, expense_date__year=year, expense_date__month=month)
    agg = qs.aggregate(
        total=Sum("amount"),
        transaction_count=Count("id"),
        average=Avg("amount"),
        highest=Max("amount"),
        lowest=Min("amount"),
    )
    days_with_expenses = (
        qs.annotate(day=TruncDay("expense_date")).values("day").distinct().count()
    )
    days_in_month = calendar.monthrange(year, month)[1]
    return {
        "year": year,
        "month": month,
        "total_expenses": _money(agg["total"]),
        "transaction_count": agg["transaction_count"] or 0,
        "average_expense": _money(agg["average"]),
        "highest_expense": _money(agg["highest"]),
        "lowest_expense": _money(agg["lowest"]),
        "days_with_expenses": days_with_expenses,
        "average_daily_spending": _money(
            (Decimal(agg["total"] or ZERO) / Decimal(days_in_month)).quantize(TWO_PLACES)
        ),
    }


def get_category_breakdown(user, year, month):
    """Per-category totals with percentage of monthly spending, sorted desc."""
    qs = Expense.objects.filter(user=user, expense_date__year=year, expense_date__month=month)
    rows = list(
        qs.values("category__id", "category__name")
        .annotate(total=Sum("amount"), transaction_count=Count("id"))
        .order_by("-total")
    )
    grand_total = sum((row["total"] or ZERO for row in rows), ZERO)
    categories = [
        {
            "category_id": row["category__id"],
            "category": row["category__name"],
            "total": _money(row["total"]),
            "transaction_count": row["transaction_count"],
            "percentage": _percentage(row["total"], grand_total),
        }
        for row in rows
    ]
    return {"year": year, "month": month, "total_expenses": _money(grand_total), "categories": categories}


def get_daily_breakdown(user, year, month):
    """Per-day totals within one month, ordered by date."""
    qs = Expense.objects.filter(user=user, expense_date__year=year, expense_date__month=month)
    rows = (
        qs.annotate(day=TruncDay("expense_date"))
        .values("day")
        .annotate(total=Sum("amount"), transaction_count=Count("id"))
        .order_by("day")
    )
    days = [
        {
            "date": _as_date(row["day"]).isoformat(),
            "total": _money(row["total"]),
            "transaction_count": row["transaction_count"],
        }
        for row in rows
    ]
    total = sum((Decimal(d["total"]) for d in days), ZERO)
    return {"year": year, "month": month, "total_expenses": _money(total), "days": days}


def get_payment_method_breakdown(user, year, month):
    """Per-payment-method totals with percentage of monthly spending."""
    qs = Expense.objects.filter(user=user, expense_date__year=year, expense_date__month=month)
    rows = list(
        qs.values("payment_method")
        .annotate(total=Sum("amount"), transaction_count=Count("id"))
        .order_by("-total")
    )
    grand_total = sum((row["total"] or ZERO for row in rows), ZERO)
    labels = dict(Expense.PAYMENT_METHOD_CHOICES)
    payment_methods = [
        {
            "payment_method": row["payment_method"],
            "label": labels.get(row["payment_method"], row["payment_method"]),
            "total": _money(row["total"]),
            "transaction_count": row["transaction_count"],
            "percentage": _percentage(row["total"], grand_total),
        }
        for row in rows
    ]
    return {
        "year": year,
        "month": month,
        "total_expenses": _money(grand_total),
        "payment_methods": payment_methods,
    }


def get_spending_trend(user, months=DEFAULT_TREND_MONTHS, end_year=None, end_month=None):
    """Total spending per month for the last `months` months ending at end period."""
    today = date.today()
    end_year = end_year or today.year
    end_month = end_month or today.month
    start_year, start_month = shift_period(end_year, end_month, -(months - 1))

    start_bound, _ = month_bounds(start_year, start_month)
    _, end_bound = month_bounds(end_year, end_month)

    rows = (
        Expense.objects.filter(user=user, expense_date__gte=start_bound, expense_date__lt=end_bound)
        .annotate(month_start=TruncMonth("expense_date"))
        .values("month_start")
        .annotate(total=Sum("amount"), transaction_count=Count("id"))
        .order_by("month_start")
    )
    by_month = {_as_date(row["month_start"]): row for row in rows}

    trend = []
    for offset in range(months):
        year, month = shift_period(start_year, start_month, offset)
        row = by_month.get(date(year, month, 1))
        trend.append({
            "year": year,
            "month": month,
            "label": f"{calendar.month_abbr[month]} {year}",
            "total": _money(row["total"]) if row else "0.00",
            "transaction_count": row["transaction_count"] if row else 0,
        })
    return {"months": months, "trend": trend}


def get_budget_usage(user, year, month):
    """Monthly budget usage summary for the given period."""
    budget = Budget.objects.filter(user=user, category__isnull=True, month=month, year=year).first()
    spent_agg = Expense.objects.filter(
        user=user, expense_date__year=year, expense_date__month=month
    ).aggregate(total=Sum("amount"))
    total_spent = spent_agg["total"] or ZERO

    if budget:
        budget_amount = budget.amount
        remaining = max(budget_amount - total_spent, ZERO)
        over_budget = max(total_spent - budget_amount, ZERO)
        usage_percentage = _percentage(total_spent, budget_amount)
    else:
        budget_amount = ZERO
        remaining = ZERO
        over_budget = total_spent
        usage_percentage = None

    return {
        "monthly_budget": _money(budget_amount),
        "total_spent": _money(total_spent),
        "remaining": _money(remaining),
        "over_budget": _money(over_budget),
        "usage_percentage": usage_percentage,
    }


def get_report_summary(user, year, month):
    """Monthly overview with previous-month comparison and budget usage."""
    current = get_monthly_summary(user, year, month)
    prev_year, prev_month = previous_period(year, month)
    previous = get_monthly_summary(user, prev_year, prev_month)

    current_total = Decimal(current["total_expenses"])
    previous_total = Decimal(previous["total_expenses"])
    change_amount = current_total - previous_total
    change_percentage = _percentage(abs(change_amount), previous_total) if previous_total > 0 else None

    direction = None
    if previous_total > 0 or current_total > 0:
        if change_amount > 0:
            direction = "increase"
        elif change_amount < 0:
            direction = "decrease"
        else:
            direction = "unchanged"

    return {
        "period": {"year": year, "month": month},
        "current_month": current,
        "previous_month": {
            "year": prev_year,
            "month": prev_month,
            "total_expenses": previous["total_expenses"],
            "transaction_count": previous["transaction_count"],
        },
        "comparison": {
            "change_amount": _money(abs(change_amount)),
            "change_percentage": change_percentage,
            "direction": direction,
        },
        "budget_usage": get_budget_usage(user, year, month),
    }


def get_report_insights(user, year, month):
    """Rule-based insights derived from the month's data."""
    insights = []
    summary = get_monthly_summary(user, year, month)
    breakdown = get_category_breakdown(user, year, month)
    budget_usage = get_budget_usage(user, year, month)

    total = Decimal(summary["total_expenses"])
    if total <= 0:
        return {"year": year, "month": month, "insights": ["No expenses recorded for this month yet."]}

    top_categories = breakdown["categories"][:3]
    if top_categories:
        names = ", ".join(c["category"] for c in top_categories)
        share = sum((c["percentage"] or 0 for c in top_categories))
        insights.append(
            f"Your top spending categories are {names}, making up {round(share, 1)}% of this month's expenses."
        )

    if summary["highest_expense"] and Decimal(summary["highest_expense"]) > 0:
        highest_pct = _percentage(summary["highest_expense"], total)
        if highest_pct is not None and highest_pct >= 25:
            insights.append(
                f"Your single largest expense ({_money(summary['highest_expense'])}) accounts for "
                f"{highest_pct}% of the month."
            )

    usage = budget_usage["usage_percentage"]
    if usage is not None:
        if usage >= 100:
            insights.append(
                f"You have exceeded your monthly budget by {_money(budget_usage['over_budget'])}."
            )
        elif usage >= 90:
            insights.append(f"You have used {usage}% of your monthly budget — almost at the limit.")
        elif usage >= 70:
            insights.append(f"You have used {usage}% of your monthly budget.")
        else:
            insights.append(f"Spending is comfortably within budget ({usage}% used).")

    comparison = get_report_summary(user, year, month)["comparison"]
    if comparison["direction"] == "increase":
        insights.append(
            f"Spending increased by {_money(comparison['change_amount'])} compared with last month."
        )
    elif comparison["direction"] == "decrease":
        insights.append(
            f"Spending decreased by {_money(comparison['change_amount'])} compared with last month. Good progress."
        )

    active_days = summary["days_with_expenses"]
    if active_days > 0 and summary["transaction_count"] > 0:
        avg_per_active_day = (total / Decimal(active_days)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
        insights.append(
            f"You logged expenses on {active_days} day(s), averaging {_money(avg_per_active_day)} per active day."
        )

    return {"year": year, "month": month, "insights": insights}


def get_dashboard_data(user):
    """Single aggregated payload powering the dashboard page."""
    today = date.today()
    year, month = today.year, today.month

    summary = get_monthly_summary(user, year, month)
    category_breakdown = get_category_breakdown(user, year, month)
    trend = get_spending_trend(user, DEFAULT_TREND_MONTHS, end_year=year, end_month=month)
    budget_usage = get_budget_usage(user, year, month)

    recent = list(
        Expense.objects.filter(user=user)
        .select_related("category")
        .order_by("-expense_date", "-created_at")[:RECENT_TRANSACTIONS_LIMIT]
    )
    recent_transactions = [
        {
            "id": e.id,
            "description": e.description,
            "amount": _money(e.amount),
            "category": e.category.name,
            "payment_method": e.payment_method,
            "expense_date": e.expense_date.isoformat(),
        }
        for e in recent
    ]

    alerts = []
    usage = budget_usage["usage_percentage"]
    if usage is not None:
        if usage >= 100:
            alerts.append({
                "type": "danger",
                "message": f"You've exceeded your monthly budget by {_money(budget_usage['over_budget'])}.",
            })
        elif usage >= 70:
            alerts.append({
                "type": "warning",
                "message": f"You've used {usage}% of your monthly budget.",
            })

    insight_text = None
    top_category = category_breakdown["categories"][0] if category_breakdown["categories"] else None
    if top_category:
        insight_text = (
            f"Your {top_category['category']} expenses are currently your highest spending category. "
            f"You've spent {_money(top_category['total'])} on {top_category['category']} this month."
        )

    return {
        "period": {"year": year, "month": month},
        "summary": summary,
        "categories": category_breakdown["categories"],
        "trend": trend["trend"],
        "budget_usage": budget_usage,
        "recent_transactions": recent_transactions,
        "alerts": alerts,
        "insight": insight_text,
    }
