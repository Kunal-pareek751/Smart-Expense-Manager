import random
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from budgets.models import Budget
from expenses.models import Category, Expense
from random import Random

DEMO_EMAIL = "demo@smartspend.app"
DEMO_PASSWORD = "Demo1234!"

DESCRIPTIONS = {
    "Food": ["Mess lunch", "Canteen snacks", "Groceries", "Coffee run", "Food delivery"],
    "Travel": ["Bus pass recharge", "Metro ride", "Auto fare", "Train ticket"],
    "Shopping": ["T-shirt", "Notebooks", "Phone case", "Running shoes"],
    "Education": ["Course fee", "Reference book", "Printing charges"],
    "Entertainment": ["Movie ticket", "Streaming subscription", "Concert entry"],
    "Bills": ["Mobile recharge", "Electricity bill", "Wifi plan"],
    "Healthcare": ["Pharmacy", "Doctor visit", "Health checkup"],
    "Other": ["Gift", "Miscellaneous", "Laundry"],
}

METHODS = ["cash", "upi", "debit_card", "credit_card", "bank_transfer"]

AMOUNT_RANGES = {
    "Food": (80, 600),
    "Travel": (20, 350),
    "Shopping": (300, 2500),
    "Education": (200, 3000),
    "Entertainment": (150, 1200),
    "Bills": (200, 1800),
    "Healthcare": (150, 2500),
    "Other": (50, 900),
}


class Command(BaseCommand):
    help = "Create or reset a demo user with realistic expenses and budgets."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Delete the demo user's existing data before seeding.",
        )
        parser.add_argument("--months", type=int, default=3)

    def handle(self, *args, **options):
        rng = Random(42)
        User = get_user_model()

        user = User.objects.filter(email=DEMO_EMAIL).first()
        if user is None:
            user = User.objects.create_user(
                username="demo",
                email=DEMO_EMAIL,
                password=DEMO_PASSWORD,
                first_name="Demo",
                last_name="User",
            )
        elif options["reset"]:
            Expense.objects.filter(user=user).delete()
            Budget.objects.filter(user=user).delete()

        profile = getattr(user, "profile", None)
        if profile is not None:
            profile.monthly_income = 45000
            profile.occupation = "Student"
            profile.bio = "Demo account seeded by seed_demo_data."
            profile.save(update_fields=["monthly_income", "occupation", "bio"])

        today = date.today()
        categories = {c.name: c for c in Category.objects.filter(user=user)}
        expenses_created = 0

        for back in range(options["months"]):
            month_date = (today.replace(day=1) - timedelta(days=back * 30)).replace(day=1)
            for name, descriptions in DESCRIPTIONS.items():
                category = categories.get(name)
                if category is None:
                    continue
                for _ in range(rng.randint(2, 4)):
                    day = min(month_date.day + rng.randint(0, 27), 28)
                    try:
                        expense_date = month_date.replace(day=day)
                    except ValueError:
                        continue
                    if expense_date > today:
                        continue
                    low, high = AMOUNT_RANGES[name]
                    _, created = Expense.objects.get_or_create(
                        user=user,
                        category=category,
                        expense_date=expense_date,
                        description=rng.choice(descriptions),
                        defaults={
                            "amount": rng.randrange(low, high) + 0.5,
                            "payment_method": rng.choice(METHODS),
                            "notes": "",
                        },
                    )
                    if created:
                        expenses_created += 1

        current_month = today.month
        current_year = today.year
        monthly_budget, _ = Budget.objects.get_or_create(
            user=user, category=None, month=current_month, year=current_year,
            defaults={"amount": 20000},
        )
        category_budgets_created = 0
        for name in ("Food", "Travel", "Shopping"):
            category = categories.get(name)
            if category is None:
                continue
            _, created = Budget.objects.get_or_create(
                user=user, category=category, month=current_month, year=current_year,
                defaults={"amount": {"Food": 5000, "Travel": 2000, "Shopping": 3000}[name]},
            )
            if created:
                category_budgets_created += 1

        self.stdout.write(self.style.SUCCESS(
            f"Demo ready - login {DEMO_EMAIL} / {DEMO_PASSWORD} | "
            f"expenses: {expenses_created} new | "
            f"monthly budget #{monthly_budget.id} | "
            f"category budgets: {category_budgets_created} new"
        ))
