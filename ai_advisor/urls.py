from django.urls import path

from . import views

app_name = "ai_advisor"

urlpatterns = [
    path("advice/", views.AIAdviceView.as_view(), name="ai_advice"),
    path("quick-advice/", views.QuickAdviceView.as_view(), name="ai_quick_advice"),
    path("category-advice/", views.CategoryAdviceView.as_view(), name="ai_category_advice"),
    path("saving-suggestions/", views.SavingSuggestionsView.as_view(), name="ai_saving_suggestions"),
]
