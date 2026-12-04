"""URL patterns for the Referrals domain."""
from django.urls import path

from apps.referrals.views import MyReferralRewardsView

urlpatterns = [
    path('my-rewards/', MyReferralRewardsView.as_view(), name='referral-my-rewards'),
]
