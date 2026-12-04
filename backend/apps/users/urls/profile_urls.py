"""Profile URL patterns."""
from django.urls import path

from apps.users.views import (
    GDPRAccountDeleteView,
    GDPRDataExportView,
    IdentitySessionView,
    IdentityStatusView,
    MyProfileView,
    PublicProfileDetailView,
    PublicProfileListView,
    SMSSendOTPView,
    SMSVerifyOTPView,
)

urlpatterns = [
    path('me/', MyProfileView.as_view(), name='profile-me'),
    path('me/export/', GDPRDataExportView.as_view(), name='profile-me-export'),
    path('me/delete-account/', GDPRAccountDeleteView.as_view(), name='profile-me-delete'),
    path('verification/identity/session/', IdentitySessionView.as_view(), name='profile-identity-session'),
    path('verification/identity/status/', IdentityStatusView.as_view(), name='profile-identity-status'),
    path('verification/sms/send/', SMSSendOTPView.as_view(), name='profile-sms-send'),
    path('verification/sms/verify/', SMSVerifyOTPView.as_view(), name='profile-sms-verify'),
    path('public/', PublicProfileListView.as_view(), name='profile-public-list'),
    path('<uuid:id>/', PublicProfileDetailView.as_view(), name='profile-public-detail'),
]
