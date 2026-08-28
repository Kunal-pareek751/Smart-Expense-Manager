from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import User, Profile, UserPreference


DEFAULT_CATEGORIES = [
    ("Food", "bi-egg-fried"),
    ("Travel", "bi-geo-alt"),
    ("Shopping", "bi-bag"),
    ("Education", "bi-book"),
    ("Entertainment", "bi-film"),
    ("Bills", "bi-receipt"),
    ("Healthcare", "bi-heart-pulse"),
    ("Other", "bi-three-dots"),
]


@receiver(post_save, sender=User)
def create_user_profile_and_preferences(sender, instance, created, **kwargs):
    if created:
        Profile.objects.get_or_create(user=instance)
        UserPreference.objects.get_or_create(user=instance)
        _create_default_categories(instance)


def _create_default_categories(user):
    from expenses.models import Category
    for name, icon in DEFAULT_CATEGORIES:
        Category.objects.get_or_create(user=user, name=name, defaults={"icon": icon})
