"""Core URL patterns for public enquiry and platform configuration endpoints."""
from django.urls import path

from apps.core.views import FeedbackSupportView, PartnerEnquiryView, PlatformConfigView

urlpatterns = [
    path('partner-enquiry/', PartnerEnquiryView.as_view(), name='core-partner-enquiry'),
    path('feedback-support/', FeedbackSupportView.as_view(), name='core-feedback-support'),
    path('platform-config/', PlatformConfigView.as_view(), name='core-platform-config'),
]
