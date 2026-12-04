"""Core platform enquiry and support services (/partner and /faq)."""
import logging
from typing import Dict

from django.conf import settings
from django.core.mail import send_mail
from rest_framework import exceptions

logger = logging.getLogger(__name__)


class CoreEnquiryService:
    """Processes public venue partnership and FAQ support enquiries (with honeypot check)."""

    @classmethod
    def _reject_honeypot(cls, honeypot_value: str) -> None:
        if (honeypot_value or '').strip():
            raise exceptions.ValidationError({'detail': 'Submission rejected.'})

    @classmethod
    def submit_partner_enquiry(cls, data: Dict[str, str]) -> Dict[str, str]:
        """Validate, persist, and email a venue partnership enquiry."""
        from apps.core.models import PartnerEnquiry

        cls._reject_honeypot(data.get('website', ''))
        venue_name = (data.get('venue_name') or '').strip()
        contact_name = (data.get('contact_name') or '').strip()
        email = (data.get('email') or '').strip()
        phone = (data.get('phone') or '').strip()
        area = (data.get('area') or data.get('location') or '').strip()
        website_link = (data.get('website_url') or '').strip()
        message = (data.get('message') or '').strip()

        if not venue_name or not contact_name or not email or not message:
            raise exceptions.ValidationError({
                'non_field_errors': ['Venue name, contact name, email, and message are required.']
            })

        enquiry = PartnerEnquiry.objects.create(
            venue_name=venue_name,
            contact_name=contact_name,
            email=email,
            phone=phone,
            area=area,
            website_link=website_link,
            message=message,
        )

        to_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@mingler.co.uk')
        send_mail(
            subject=f"Venue Partnership Enquiry: {venue_name}",
            message=f"Contact: {contact_name} ({email})\nVenue: {venue_name}\n\n{message}",
            from_email=to_email,
            recipient_list=[to_email],
            fail_silently=True,
        )
        return {'status': 'received', 'id': str(enquiry.id), 'venue_name': venue_name}

    @classmethod
    def submit_feedback_support(cls, data: Dict[str, str]) -> Dict[str, str]:
        """Validate, persist, and email a public FAQ/support enquiry."""
        from apps.core.models import SupportEnquiry

        cls._reject_honeypot(data.get('website', ''))
        name = (data.get('name') or '').strip()
        email = (data.get('email') or '').strip()
        subject = (data.get('subject') or 'General Enquiry').strip()
        message = (data.get('message') or '').strip()

        if not email or not message:
            raise exceptions.ValidationError({
                'non_field_errors': ['Email and message are required.']
            })

        enquiry = SupportEnquiry.objects.create(
            name=name,
            email=email,
            subject=subject,
            message=message,
        )

        to_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@mingler.co.uk')
        send_mail(
            subject=f"Support Enquiry: {subject}",
            message=f"From: {name or 'Member'} ({email})\n\n{message}",
            from_email=to_email,
            recipient_list=[to_email],
            fail_silently=True,
        )
        return {'status': 'received', 'id': str(enquiry.id)}
