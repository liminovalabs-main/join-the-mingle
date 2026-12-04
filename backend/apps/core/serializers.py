"""Serializers for public core enquiry endpoints (/partner and /faq)."""
from rest_framework import serializers


class PartnerEnquirySerializer(serializers.Serializer):
    """Validates venue partnership enquiry submissions with honeypot."""

    venue_name = serializers.CharField(max_length=150)
    contact_name = serializers.CharField(max_length=120)
    email = serializers.EmailField()
    message = serializers.CharField(max_length=3000)
    website = serializers.CharField(required=False, allow_blank=True, default='')


class FeedbackSupportSerializer(serializers.Serializer):
    """Validates public FAQ support enquiry submissions with honeypot."""

    name = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    email = serializers.EmailField()
    subject = serializers.CharField(max_length=150, required=False, allow_blank=True, default='General Enquiry')
    message = serializers.CharField(max_length=3000)
    website = serializers.CharField(required=False, allow_blank=True, default='')
