from rest_framework import generics, permissions, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db.models import Sum, Count, Avg, Max, Min, Q
from django.utils.dateparse import parse_date

from .models import Category, Expense
from .serializers import CategorySerializer, ExpenseSerializer, ExpenseCreateSerializer


class ExpensePagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 100


class CategoryListCreateView(generics.ListCreateAPIView):
    serializer_class = CategorySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Category.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class CategoryDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = CategorySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Category.objects.filter(user=self.request.user)

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        if category.expenses.exists():
            return Response(
                {"detail": "This category is being used by existing expenses."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


class ExpenseListCreateView(generics.ListCreateAPIView):
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = ExpensePagination

    def get_serializer_class(self):
        if self.request.method == "POST":
            return ExpenseCreateSerializer
        return ExpenseSerializer

    def get_queryset(self):
        qs = Expense.objects.filter(user=self.request.user).select_related("category")

        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(
                Q(description__icontains=search)
                | Q(notes__icontains=search)
                | Q(category__name__icontains=search)
            )

        category = self.request.query_params.get("category")
        if category:
            qs = qs.filter(category_id=category)

        payment_method = self.request.query_params.get("payment_method")
        if payment_method:
            qs = qs.filter(payment_method=payment_method)

        date = self.request.query_params.get("date")
        if date:
            parsed = parse_date(date)
            if parsed:
                qs = qs.filter(expense_date=parsed)

        date_from = self.request.query_params.get("date_from")
        if date_from:
            parsed = parse_date(date_from)
            if parsed:
                qs = qs.filter(expense_date__gte=parsed)

        date_to = self.request.query_params.get("date_to")
        if date_to:
            parsed = parse_date(date_to)
            if parsed:
                qs = qs.filter(expense_date__lte=parsed)

        min_amount = self.request.query_params.get("min_amount")
        if min_amount:
            try:
                qs = qs.filter(amount__gte=float(min_amount))
            except (ValueError, TypeError):
                pass

        max_amount = self.request.query_params.get("max_amount")
        if max_amount:
            try:
                qs = qs.filter(amount__lte=float(max_amount))
            except (ValueError, TypeError):
                pass

        ordering = self.request.query_params.get("ordering", "-expense_date,-created_at")
        allowed_fields = {"expense_date", "amount", "created_at", "-expense_date", "-amount", "-created_at"}
        order_fields = [f.strip() for f in ordering.split(",") if f.strip() in allowed_fields]
        if order_fields:
            qs = qs.order_by(*order_fields)

        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        expense = serializer.save()
        return Response(
            ExpenseSerializer(expense, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class ExpenseDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ExpenseSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Expense.objects.filter(user=self.request.user).select_related("category")


class ExpenseSummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        qs = Expense.objects.filter(user=user)
        agg = qs.aggregate(
            total_expenses=Sum("amount"),
            transaction_count=Count("id"),
            average_expense=Avg("amount"),
            highest_expense=Max("amount"),
            lowest_expense=Min("amount"),
        )
        return Response({
            "total_expenses": str(agg["total_expenses"] or 0),
            "transaction_count": agg["transaction_count"] or 0,
            "average_expense": str(round(float(agg["average_expense"] or 0), 2)),
            "highest_expense": str(agg["highest_expense"] or 0),
            "lowest_expense": str(agg["lowest_expense"] or 0),
        })


class MonthlySummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        import datetime
        year = int(request.query_params.get("year", datetime.date.today().year))
        month = int(request.query_params.get("month", datetime.date.today().month))

        qs = Expense.objects.filter(user=user, expense_date__year=year, expense_date__month=month)
        agg = qs.aggregate(
            total_expenses=Sum("amount"),
            transaction_count=Count("id"),
            average_expense=Avg("amount"),
        )
        return Response({
            "year": year,
            "month": month,
            "total_expenses": str(agg["total_expenses"] or 0),
            "transaction_count": agg["transaction_count"] or 0,
            "average_expense": str(round(float(agg["average_expense"] or 0), 2)),
        })


class CategorySummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        qs = Expense.objects.filter(user=user)
        agg = qs.values("category__id", "category__name").annotate(
            total=Sum("amount"),
            transaction_count=Count("id"),
        ).order_by("-total")
        categories = [
            {
                "category_id": item["category__id"],
                "category": item["category__name"],
                "total": str(item["total"]),
                "transaction_count": item["transaction_count"],
            }
            for item in agg
        ]
        return Response({"categories": categories})


class PaymentMethodSummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        qs = Expense.objects.filter(user=user)
        agg = qs.values("payment_method").annotate(
            total=Sum("amount"),
            transaction_count=Count("id"),
        ).order_by("-total")
        method_labels = dict(Expense.PAYMENT_METHOD_CHOICES)
        payment_methods = [
            {
                "payment_method": item["payment_method"],
                "label": method_labels.get(item["payment_method"], item["payment_method"]),
                "total": str(item["total"]),
                "transaction_count": item["transaction_count"],
            }
            for item in agg
        ]
        return Response({"payment_methods": payment_methods})
