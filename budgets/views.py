from decimal import Decimal

from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db.models import Sum, DecimalField
from django.db.models.functions import Coalesce

from .models import Budget
from .serializers import BudgetSerializer, BudgetCreateSerializer


def get_budget_status(usage_percentage):
    if usage_percentage >= 100:
        return "exceeded"
    elif usage_percentage >= 90:
        return "almost_reached"
    elif usage_percentage >= 70:
        return "approaching_limit"
    return "on_track"


def get_budget_spent(budget):
    from expenses.models import Expense
    qs = Expense.objects.filter(
        user=budget.user,
        expense_date__month=budget.month,
        expense_date__year=budget.year,
    )
    if budget.category:
        qs = qs.filter(category=budget.category)
    result = qs.aggregate(total=Coalesce(Sum("amount"), Decimal("0.00"), output_field=DecimalField()))
    return result["total"]


class MonthlyBudgetListCreateView(generics.ListCreateAPIView):
    serializer_class = BudgetSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = Budget.objects.filter(user=self.request.user, category__isnull=True)
        year = self.request.query_params.get("year")
        if year:
            qs = qs.filter(year=year)
        return qs

    def get_serializer_class(self):
        if self.request.method == "POST":
            return BudgetCreateSerializer
        return BudgetSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        budget = serializer.save()
        return Response(
            BudgetSerializer(budget, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class MonthlyBudgetDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = BudgetSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Budget.objects.filter(user=self.request.user, category__isnull=True)


class CategoryBudgetListCreateView(generics.ListCreateAPIView):
    serializer_class = BudgetSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = Budget.objects.filter(user=self.request.user, category__isnull=False).select_related("category")
        month = self.request.query_params.get("month")
        year = self.request.query_params.get("year")
        if month:
            qs = qs.filter(month=month)
        if year:
            qs = qs.filter(year=year)
        return qs

    def get_serializer_class(self):
        if self.request.method == "POST":
            return BudgetCreateSerializer
        return BudgetSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        budget = serializer.save()
        return Response(
            BudgetSerializer(budget, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class CategoryBudgetDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = BudgetSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Budget.objects.filter(user=self.request.user, category__isnull=False)


class BudgetSummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        import datetime
        user = request.user
        month = int(request.query_params.get("month", datetime.date.today().month))
        year = int(request.query_params.get("year", datetime.date.today().year))

        budget = Budget.objects.filter(user=user, category__isnull=True, month=month, year=year).first()

        from expenses.models import Expense
        spent_result = Expense.objects.filter(
            user=user, expense_date__month=month, expense_date__year=year
        ).aggregate(total=Coalesce(Sum("amount"), Decimal("0.00"), output_field=DecimalField()))
        total_spent = spent_result["total"]

        if budget:
            budget_amount = budget.amount
            remaining = max(budget_amount - total_spent, 0)
            over_budget = max(total_spent - budget_amount, 0)
            usage = round(float(total_spent) / float(budget_amount) * 100, 1) if budget_amount else 0
        else:
            budget_amount = 0
            remaining = 0
            over_budget = total_spent
            usage = 0

        return Response({
            "month": month,
            "year": year,
            "monthly_budget": str(budget_amount),
            "total_spent": str(total_spent),
            "remaining": str(remaining),
            "over_budget": str(over_budget),
            "usage_percentage": usage,
            "status": get_budget_status(usage),
        })


class CategoryBudgetSummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        import datetime
        user = request.user
        month = int(request.query_params.get("month", datetime.date.today().month))
        year = int(request.query_params.get("year", datetime.date.today().year))

        budgets = Budget.objects.filter(
            user=user, category__isnull=False, month=month, year=year
        ).select_related("category")

        categories = []
        for budget in budgets:
            spent = get_budget_spent(budget)
            budget_amount = budget.amount
            remaining = max(budget_amount - spent, 0)
            usage = round(float(spent) / float(budget_amount) * 100, 1) if budget_amount else 0
            categories.append({
                "category": budget.category.name,
                "budget": str(budget_amount),
                "spent": str(spent),
                "remaining": str(remaining),
                "usage_percentage": usage,
                "status": get_budget_status(usage),
            })

        return Response({"categories": categories})


class BudgetAlertsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        import datetime
        user = request.user
        month = int(request.query_params.get("month", datetime.date.today().month))
        year = int(request.query_params.get("year", datetime.date.today().year))

        alerts = []
        budgets = Budget.objects.filter(user=user, month=month, year=year).select_related("category")

        for budget in budgets:
            spent = get_budget_spent(budget)
            budget_amount = budget.amount
            if budget_amount == 0:
                continue
            usage = round(float(spent) / float(budget_amount) * 100, 1)
            label = budget.category.name if budget.category else "Overall"

            if usage >= 100:
                over = spent - budget_amount
                alerts.append({
                    "type": "danger",
                    "title": f"{label} Budget",
                    "message": f"You've exceeded your {label} budget by {over}.",
                })
            elif usage >= 70:
                alerts.append({
                    "type": "warning",
                    "title": f"{label} Budget",
                    "message": f"You've used {usage}% of your {label} budget.",
                })

        return Response({"alerts": alerts})


class HighestRiskView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        import datetime
        user = request.user
        month = int(request.query_params.get("month", datetime.date.today().month))
        year = int(request.query_params.get("year", datetime.date.today().year))

        budgets = Budget.objects.filter(
            user=user, category__isnull=False, month=month, year=year
        ).select_related("category")

        highest = None
        highest_pct = -1

        for budget in budgets:
            spent = get_budget_spent(budget)
            budget_amount = budget.amount
            if budget_amount == 0:
                continue
            usage = round(float(spent) / float(budget_amount) * 100, 1)
            if usage > highest_pct:
                highest_pct = usage
                highest = {
                    "category": budget.category.name,
                    "budget": str(budget_amount),
                    "spent": str(spent),
                    "usage_percentage": usage,
                }

        if highest is None:
            return Response({"detail": "No category budgets found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(highest)


class BudgetInsightsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        import datetime
        user = request.user
        month = int(request.query_params.get("month", datetime.date.today().month))
        year = int(request.query_params.get("year", datetime.date.today().year))

        insights = []
        budgets = Budget.objects.filter(user=user, month=month, year=year).select_related("category")

        for budget in budgets:
            spent = get_budget_spent(budget)
            budget_amount = budget.amount
            if budget_amount == 0:
                continue
            usage = round(float(spent) / float(budget_amount) * 100, 1)
            label = budget.category.name if budget.category else "Overall"

            if usage >= 100:
                insights.append(f"{label} has exceeded its allocated budget.")
            elif usage >= 90:
                insights.append(f"{label} is almost at its monthly limit.")
            elif usage >= 70:
                insights.append(f"{label} is approaching its monthly limit.")
            else:
                insights.append(f"{label} spending is comfortably within budget.")

        if not insights:
            insights.append("No budgets set for this period. Create a budget to get insights.")

        return Response({"insights": insights})
