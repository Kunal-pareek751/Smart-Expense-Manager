"""
Rule-based fallback advisor.

All rules run on the financial context calculated by
`ai_advisor.services.build_financial_context()` — never on raw AI output.
The fallback produces exactly the same structured advice shape as the AI
provider so the API layer does not care which source was used.
"""

from decimal import Decimal, ROUND_HALF_UP

TWO_PLACES = Decimal("0.01")
ONE_PLACE = Decimal("0.1")


def _as_decimal(value):
    try:
        return Decimal(str(value))
    except (TypeError, ValueError):
        return Decimal("0")


def _format_money(value):
    return str(_as_decimal(value).quantize(TWO_PLACES, rounding=ROUND_HALF_UP))


def _percentage(part, whole):
    """Return percentage as a float rounded to 1 decimal, or None when undefined."""
    whole = _as_decimal(whole)
    if whole <= 0:
        return None
    result = _as_decimal(part) / whole * Decimal("100")
    return float(result.quantize(ONE_PLACE, rounding=ROUND_HALF_UP))


def _advice_item(title, message, priority="medium"):
    return {"title": title, "message": message, "priority": priority}


def _insight_item(title, message, severity="info"):
    return {"title": title, "message": message, "severity": severity}


def build_no_data_advice():
    """Advice served when the user has no expenses for the period."""
    return {
        "summary": "Add a few expenses first so personalized spending advice can be generated.",
        "overall_status": "info",
        "insights": [],
        "recommendations": [],
        "budget_advice": [],
    }


def _budget_insights(context):
    insights = []
    budget = context.get("budget") or {}
    usage = budget.get("usage_percentage")
    if usage is not None:
        if usage >= 100:
            insights.append(_insight_item(
                "Monthly budget exceeded",
                "You have exceeded your monthly budget. Review your recent discretionary spending.",
                "danger",
            ))
        elif usage >= 90:
            insights.append(_insight_item(
                "Close to monthly budget",
                "Your spending is close to your monthly budget. Consider reducing non-essential expenses.",
                "warning",
            ))
        elif usage >= 70:
            insights.append(_insight_item(
                "Approaching monthly budget",
                f"You have used {usage}% of your monthly budget this month.",
                "info",
            ))
        else:
            insights.append(_insight_item(
                "Within monthly budget",
                f"You have used {usage}% of your monthly budget. Keep it up.",
                "info",
            ))
    return insights


def _trend_insights(context):
    insights = []
    change = context.get("month_over_month_percentage_change")
    current = _as_decimal((context.get("current_month") or {}).get("total_spent"))
    previous = _as_decimal((context.get("previous_month") or {}).get("total_spent"))
    if change is not None and previous > 0:
        if change > 10:
            insights.append(_insight_item(
                "Spending increased",
                f"Your spending increased by {change}% compared with last month.",
                "warning",
            ))
        elif change < -10:
            insights.append(_insight_item(
                "Spending decreased",
                f"Your spending decreased by {abs(change)}% compared with last month. Good progress.",
                "info",
            ))
        else:
            insights.append(_insight_item(
                "Stable spending",
                "Your spending is similar to last month.",
                "info",
            ))
    elif previous == 0 and current > 0:
        insights.append(_insight_item(
            "New spending activity",
            "You had no expenses last month, so there is no comparison available yet.",
            "info",
        ))
    return insights


def _category_insights(context):
    insights = []
    categories = context.get("categories") or []
    if not categories:
        return insights
    top = categories[0]
    share = top.get("percentage_of_total")
    if share is not None and share >= 40:
        insights.append(_insight_item(
            f"{top['name']} dominates spending",
            f"{top['name']} accounts for {share}% of your spending this month.",
            "warning",
        ))
    else:
        insights.append(_insight_item(
            f"{top['name']} is your top category",
            f"You spent the most on {top['name']} ({_format_money(top['spent'])}) this month.",
            "info",
        ))
    return insights


def _payment_insights(context):
    insights = []
    for method in (context.get("payment_methods") or []):
        if method.get("method") == "credit_card" and (method.get("percentage") or 0) > 50:
            insights.append(_insight_item(
                "Credit card reliance",
                f"More than half of your spending ({method['percentage']}%) went through your credit card.",
                "warning",
            ))
            break
    return insights


def _build_recommendations(context):
    recommendations = []
    budget = context.get("budget") or {}
    usage = budget.get("usage_percentage")

    if usage is not None and usage >= 100:
        recommendations.append(_advice_item(
            "Pause discretionary spending",
            "You have exceeded your monthly budget. Pause non-essential purchases until next month.",
            "high",
        ))
    elif usage is not None and usage >= 90:
        recommendations.append(_advice_item(
            "Limit non-essential spending",
            "Your spending is close to your monthly budget. Consider reducing non-essential expenses for the rest of the month.",
            "high",
        ))

    categories = context.get("categories") or []
    if categories:
        top = categories[0]
        spent = _as_decimal(top["spent"])
        suggestion_amount = _format_money(spent * Decimal("0.10"))
        recommendations.append(_advice_item(
            f"Review {top['name']} spending",
            f"{top['name']} is your largest category at {_format_money(top['spent'])}. Cutting it by 10% would save about {suggestion_amount} this month.",
            "medium" if not usage or usage < 90 else "high",
        ))

    average = _as_decimal((context.get("current_month") or {}).get("average_expense"))
    count = (context.get("current_month") or {}).get("transaction_count") or 0
    if average > 0 and count >= 10:
        recommendations.append(_advice_item(
            "Watch small frequent purchases",
            f"Your average expense is {_format_money(average)} across {count} transactions. Small daily purchases add up quickly.",
            "low",
        ))

    if not recommendations:
        recommendations.append(_advice_item(
            "Keep tracking expenses",
            "Your spending looks under control. Keep logging expenses to maintain good habits.",
            "low",
        ))
    return recommendations[:5]


def _build_budget_advice(context):
    budget_advice = []
    for category in (context.get("categories") or []):
        usage = category.get("usage_percentage")
        if usage is None:
            continue
        name = category["name"]
        if usage >= 100:
            budget_advice.append({
                "category": name,
                "message": f"You have exceeded the {name} budget ({usage}% used).",
                "priority": "high",
            })
        elif usage >= 90:
            budget_advice.append({
                "category": name,
                "message": f"You have used {usage}% of the {name} budget.",
                "priority": "high",
            })
        elif usage >= 70:
            budget_advice.append({
                "category": name,
                "message": f"You have used {usage}% of the {name} budget.",
                "priority": "medium",
            })
        else:
            budget_advice.append({
                "category": name,
                "message": f"{name} spending is comfortably within budget ({usage}% used).",
                "priority": "low",
            })
    return budget_advice[:5]


def _overall_status(context):
    budget = context.get("budget") or {}
    usage = budget.get("usage_percentage")
    change = context.get("month_over_month_percentage_change")

    if usage is not None and usage >= 100:
        return "danger"
    for category in (context.get("categories") or []):
        if (category.get("usage_percentage") or 0) >= 100:
            return "danger"
    if (usage is not None and usage >= 90) or (change is not None and change > 10):
        return "warning"
    return "on_track"


def _summary(context):
    parts = []
    current = context.get("current_month") or {}
    total = _format_money(current.get("total_spent"))
    parts.append(f"This month you spent {total} across {current.get('transaction_count', 0)} transactions.")

    budget = context.get("budget") or {}
    usage = budget.get("usage_percentage")
    if usage is not None:
        if usage >= 100:
            parts.append("You are over your monthly budget.")
        elif usage >= 90:
            parts.append(f"You have used {usage}% of your monthly budget.")
        else:
            parts.append(f"You are within budget ({usage}% used).")

    categories = context.get("categories") or []
    if categories:
        parts.append(f"{categories[0]['name']} is your largest spending category.")

    return " ".join(parts)


def build_fallback_advice(context):
    """Full structured advice generated purely from backend calculations."""
    return {
        "summary": _summary(context),
        "overall_status": _overall_status(context),
        "insights": (
            _budget_insights(context)
            + _trend_insights(context)
            + _category_insights(context)
            + _payment_insights(context)
        )[:6],
        "recommendations": _build_recommendations(context),
        "budget_advice": _build_budget_advice(context),
    }


def build_quick_advice(context):
    """Fast rule-based advice items for the quick-advice endpoint."""
    items = []

    budget = context.get("budget") or {}
    usage = budget.get("usage_percentage")
    if usage is not None:
        if usage >= 100:
            over = _as_decimal(budget.get("spent")) - _as_decimal(budget.get("amount"))
            items.append(_advice_item(
                "Budget exceeded",
                f"You have exceeded your monthly budget by {_format_money(over)}. Review your discretionary spending.",
                "high",
            ))
        elif usage >= 90:
            remaining = _format_money(budget.get("remaining"))
            items.append(_advice_item(
                "Budget usage",
                f"You have used {usage}% of your monthly budget. Only {remaining} remains.",
                "high",
            ))
        elif usage >= 70:
            items.append(_advice_item(
                "Budget usage",
                f"You have used {usage}% of your monthly budget.",
                "medium",
            ))

    change = context.get("month_over_month_percentage_change")
    if change is not None and change > 10:
        items.append(_advice_item(
            "Spending trend",
            f"Your spending increased by {change}% compared with last month.",
            "medium",
        ))
    elif change is not None and change < -10:
        items.append(_advice_item(
            "Spending trend",
            f"Your spending decreased by {abs(change)}% compared with last month. Keep going.",
            "low",
        ))

    categories = context.get("categories") or []
    if categories:
        top = categories[0]
        share = top.get("percentage_of_total")
        if share is not None and share >= 40:
            items.append(_advice_item(
                f"{top['name']} concentration",
                f"{top['name']} makes up {share}% of your spending this month.",
                "medium",
            ))

    if not items:
        if not context.get("has_expenses"):
            items.append(_advice_item(
                "No expenses yet",
                "No expenses recorded for this period yet. Add a few to see advice.",
                "low",
            ))
        else:
            items.append(_advice_item(
                "All clear",
                "Your spending looks under control this month.",
                "low",
            ))
    return items[:5]


def build_category_advice(category_context):
    """
    Rule-based advice for a single category.
    `category_context` contains: name, spent, transaction_count, percentage_of_total,
    budget, usage_percentage, previous_spent, month_over_month_change.
    """
    items = []
    name = category_context["name"]
    spent = _as_decimal(category_context["spent"])
    usage = category_context.get("usage_percentage")
    change = category_context.get("month_over_month_change")
    share = category_context.get("percentage_of_total")

    if spent <= 0:
        return [_advice_item(
            f"No {name} expenses",
            f"No {name} expenses were recorded this month.",
            "low",
        )]

    if usage is not None:
        if usage >= 100:
            items.append(_advice_item(
                f"{name} budget exceeded",
                f"You have exceeded your {name} budget ({usage}% used). Consider raising the budget only if the expense is essential.",
                "high",
            ))
        elif usage >= 90:
            items.append(_advice_item(
                f"{name} budget almost reached",
                f"You have used {usage}% of your {name} budget. Slow down for the rest of the month.",
                "high",
            ))
        elif usage >= 70:
            items.append(_advice_item(
                f"{name} budget watch",
                f"You have used {usage}% of your {name} budget.",
                "medium",
            ))

    if change is not None and change > 20:
        items.append(_advice_item(
            f"{name} spending increased",
            f"Your {name} spending increased by {change}% compared with last month.",
            "medium",
        ))
    elif change is not None and change < -20:
        items.append(_advice_item(
            f"{name} spending decreased",
            f"Your {name} spending decreased by {abs(change)}% compared with last month. Nice work.",
            "low",
        ))

    if share is not None and share >= 40:
        items.append(_advice_item(
            f"{name} is a large share",
            f"{name} represents {share}% of your total spending this month. Setting a weekly limit could help.",
            "medium",
        ))

    if not items:
        items.append(_advice_item(
            f"{name} looks healthy",
            f"Your {name} spending of {_format_money(spent)} is within normal range.",
            "low",
        ))
    return items[:5]


def build_saving_suggestions(context):
    """Practical saving suggestions derived from backend calculations."""
    suggestions = []
    categories = context.get("categories") or []

    for category in categories:
        usage = category.get("usage_percentage")
        if usage is not None and usage >= 100:
            suggestions.append(_advice_item(
                f"Control {category['name']} spending",
                f"You exceeded your {category['name']} budget this month. Try setting a weekly limit.",
                "high",
            ))
        elif usage is not None and usage >= 90:
            suggestions.append(_advice_item(
                f"Watch {category['name']} spending",
                f"You have used {usage}% of your {category['name']} budget.",
                "medium",
            ))

    if categories:
        top = categories[0]
        potential = _format_money(_as_decimal(top["spent"]) * Decimal("0.10"))
        suggestions.append(_advice_item(
            f"Trim {top['name']} costs",
            f"Reducing {top['name']} spending by 10% would save roughly {potential} per month.",
            "medium",
        ))

    average = _as_decimal((context.get("current_month") or {}).get("average_expense"))
    if average > 0:
        suggestions.append(_advice_item(
            "Reduce average expense size",
            f"Your average expense is {_format_money(average)}. Pausing before non-essential purchases can lower it.",
            "low",
        ))

    if not suggestions:
        suggestions.append(_advice_item(
            "Start with a budget",
            "Set a monthly budget so tailored saving suggestions can be generated.",
            "low",
        ))
    return suggestions[:5]
