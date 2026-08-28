from django.shortcuts import render
from rest_framework.decorators import api_view
from rest_framework.response import Response


@api_view(["GET"])
def health_check(request):
    return Response({
        "status": "success",
        "message": "Smart Expense Manager API is running",
    })


def index(request):
    return render(request, 'index.html')


def login(request):
    return render(request, 'login.html')


def register(request):
    return render(request, 'register.html')


def dashboard(request):
    return render(request, 'dashboard.html')


def expenses(request):
    return render(request, 'expenses.html')


def add_expense(request):
    return render(request, 'add-expense.html')


def edit_expense(request):
    return render(request, 'edit-expense.html')


def budgets(request):
    return render(request, 'budgets.html')


def reports(request):
    return render(request, 'reports.html')


def ai_advisor(request):
    return render(request, 'ai-advisor.html')


def profile(request):
    return render(request, 'profile.html')


def settings(request):
    return render(request, 'settings.html')
