"""Core URL patterns for public enquiry endpoints."""
from django.urls import path

from apps.core.views import FeedbackSupportView, PartnerEnquiryView

urlpatterns = [
    path('partner-enquiry/', PartnerEnquiryView.as_view(), name='core-partner-enquiry'),
    path('feedback-support/', FeedbackSupportView.as_view(), name='core-feedback-support'),
]
