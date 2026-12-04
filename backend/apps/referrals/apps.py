from django.apps import AppConfig


class ReferralsConfig(AppConfig):
    """Django app configuration for mingler referral rewards."""

    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.referrals'
    verbose_name = 'Referrals'
