"""Notification service layer for in-app notifications, transactional email, and Twilio SMS."""
import logging
from typing import Optional

from django.conf import settings
from django.core.mail import send_mail
from django.db import IntegrityError
from django.utils import timezone

from apps.bookings.models import Booking
from apps.mingles.models import MingleWaitlist
from apps.notifications.models import (
    AdminSMSBroadcast,
    Notification,
    NotificationDeliveryLog,
)
from apps.users.models import Profile

logger = logging.getLogger(__name__)


class NotificationService:
    """Centralized dispatcher for in-app, email, and Twilio SMS notifications."""

    @classmethod
    def create_in_app_notification(
        cls,
        profile: Profile,
        notif_type: str,
        title: str,
        body: str,
        action_url: str = '',
    ) -> Notification:
        """Create an in-app notification record for `profile.user`."""
        return Notification.objects.create(
            recipient=profile.user,
            notification_type=notif_type,
            title=title[:160],
            message=body,
            action_url=action_url[:255],
        )

    @classmethod
    def send_email_with_log(
        cls,
        recipient_email: str,
        subject: str,
        text_body: str,
        comm_type: str,
        booking: Optional[Booking] = None,
        recipient_profile: Optional[Profile] = None,
    ) -> bool:
        """Send an email and record an idempotent `NotificationDeliveryLog` entry."""
        if booking is not None and comm_type != 'admin_mingle_sms':
            if NotificationDeliveryLog.objects.filter(
                booking=booking,
                comm_type=comm_type,
                channel='email',
            ).exists():
                return False

        from apps.notifications.email_branding import render_plain_text_as_branded_email

        from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'mingler <hello@mingler.co.uk>')
        html_message = render_plain_text_as_branded_email(
            heading=subject,
            text_body=text_body,
        )
        status_val = 'sent'
        error_msg = ''
        try:
            send_mail(
                subject=subject,
                message=text_body,
                from_email=from_email,
                recipient_list=[recipient_email],
                html_message=html_message,
                fail_silently=False,
            )
        except Exception as exc:
            logger.warning('Email send failed (%s to %s): %s', comm_type, recipient_email, exc)
            status_val = 'failed'
            error_msg = str(exc)[:255]

        try:
            NotificationDeliveryLog.objects.create(
                booking=booking,
                mingle=booking.mingle if booking else None,
                user=recipient_profile.user if recipient_profile else None,
                comm_type=comm_type,
                channel='email',
                status=status_val,
                error_message=error_msg,
            )
        except IntegrityError:
            return False

        return status_val == 'sent'

    @classmethod
    def send_twilio_sms(
        cls,
        mobile_number: str,
        body: str,
        comm_type: str,
        booking: Optional[Booking] = None,
        recipient_profile: Optional[Profile] = None,
        broadcast: Optional[AdminSMSBroadcast] = None,
    ) -> NotificationDeliveryLog:
        """Dispatch a transactional SMS via Twilio Messaging and log delivery."""
        sid = getattr(settings, 'TWILIO_ACCOUNT_SID', '') or ''
        token = getattr(settings, 'TWILIO_AUTH_TOKEN', '') or ''
        from_number = getattr(settings, 'TWILIO_FROM_NUMBER', '') or ''
        backend_url = getattr(settings, 'BACKEND_URL', '') or ''

        provider_sid = ''
        delivery_status = 'queued'
        error_message = ''

        if sid and token and from_number:
            from twilio.rest import Client
            client = Client(sid, token)
            kwargs = {
                'body': body,
                'from_': from_number,
                'to': mobile_number,
            }
            if backend_url:
                kwargs['status_callback'] = f"{backend_url.rstrip('/')}/api/v1/notifications/twilio-status/"
            try:
                msg = client.messages.create(**kwargs)
                provider_sid = getattr(msg, 'sid', '') or ''
                delivery_status = getattr(msg, 'status', 'queued') or 'queued'
            except Exception as exc:
                logger.warning('Twilio SMS dispatch failed (%s to %s): %s', comm_type, mobile_number, exc)
                delivery_status = 'failed'
                error_message = str(exc)[:255]
        else:
            provider_sid = f'SM_mock_{timezone.now().strftime("%H%M%S%f")}'
            delivery_status = 'sent'

        return NotificationDeliveryLog.objects.create(
            broadcast=broadcast,
            booking=booking,
            mingle=broadcast.mingle if broadcast else (booking.mingle if booking else None),
            user=recipient_profile.user if recipient_profile else None,
            comm_type=comm_type,
            channel='sms',
            provider_message_id=provider_sid,
            status=delivery_status,
            error_message=error_message,
        )

    @classmethod
    def send_identity_dob_mismatch_email(cls, profile: Profile) -> bool:
        """Notify a member that their DOB did not match ID and they have 1 retry."""
        cls.create_in_app_notification(
            profile=profile,
            notif_type='event_updated',
            title='Check your date of birth',
            body='Your date of birth did not match your ID document. You can update it once in your profile to re-verify.',
            action_url='/my-mingler',
        )
        return cls.send_email_with_log(
            recipient_email=profile.user.email,
            subject='Action needed: Confirm your date of birth on mingler',
            text_body=(
                f"Hi {profile.display_name},\n\n"
                "The date of birth on your profile did not match the document scanned during identity verification. "
                "You can update your date of birth once in your profile and continue your booking.\n\n"
                "— The mingler team"
            ),
            comm_type='identity_dob_mismatch',
            recipient_profile=profile,
        )

    @classmethod
    def send_referral_earned(cls, reward) -> bool:
        """Alert a referrer when a new 10% or 15% referral reward is minted."""
        profile = reward.referrer
        cls.create_in_app_notification(
            profile=profile,
            notif_type='referral_earned',
            title=f'You earned a {reward.discount_percent}% referral reward!',
            body=f'Your {reward.discount_percent}% discount from {reward.source_mingle.title} is ready to use within 90 days.',
            action_url='/my-mingler',
        )
        return cls.send_email_with_log(
            recipient_email=profile.user.email,
            subject=f'You earned a {reward.discount_percent}% mingler referral reward',
            text_body=(
                f"Hi {profile.display_name},\n\n"
                f"Great news — you earned a {reward.discount_percent}% referral reward after {reward.source_mingle.title}! "
                "It will automatically apply to your next single-seat ticket within 90 days.\n\n"
                "— The mingler team"
            ),
            comm_type='referral_earned',
            recipient_profile=profile,
        )

    @classmethod
    def send_referral_expiring(cls, reward, days_remaining: int) -> bool:
        """Alert a referrer 30 days or 7 days before a reward expires."""
        profile = reward.referrer
        comm_type = 'referral_expiry_7d' if days_remaining <= 7 else 'referral_expiry_30d'
        cls.create_in_app_notification(
            profile=profile,
            notif_type='referral_expiring',
            title=f'Your {reward.discount_percent}% referral reward expires in {days_remaining} days',
            body='Book a mingle before your reward expires to apply the discount automatically.',
            action_url='/browse',
        )
        return cls.send_email_with_log(
            recipient_email=profile.user.email,
            subject=f'Reminder: Your {reward.discount_percent}% mingler reward expires in {days_remaining} days',
            text_body=(
                f"Hi {profile.display_name},\n\n"
                f"Your {reward.discount_percent}% referral reward expires in {days_remaining} days. "
                "Browse upcoming mingles to use it before it expires.\n\n"
                "— The mingler team"
            ),
            comm_type=comm_type,
            recipient_profile=profile,
        )

    @classmethod
    def send_waitlist_spot_available(cls, entry: MingleWaitlist) -> bool:
        """Notify a waitlisted member that spots have reopened."""
        profile = entry.profile
        mingle = entry.mingle
        cls.create_in_app_notification(
            profile=profile,
            notif_type='waitlist_available',
            title=f'Spot available: {mingle.title}',
            body=f'A place has opened up for {mingle.title}. Book now before it fills up.',
            action_url=f'/mingles/{mingle.id}',
        )
        return cls.send_email_with_log(
            recipient_email=profile.user.email,
            subject=f'A spot opened up for {mingle.title} on mingler',
            text_body=(
                f"Hi {profile.display_name},\n\n"
                f"A spot just became available for {mingle.title}. Visit mingler to reserve your place.\n\n"
                "— The mingler team"
            ),
            comm_type='waitlist_available',
            recipient_profile=profile,
        )

    @classmethod
    def send_invite_expiry_reminder(cls, booking: Booking) -> bool:
        """Remind an invited guest to claim their 24h group seat hold before expiry."""
        if not booking.invited_email:
            return False
        frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
        invite_link = f"{frontend_url}/invite/{booking.invite_token}"
        return cls.send_email_with_log(
            recipient_email=booking.invited_email,
            subject=f'Reminder: Claim your mingler seat for {booking.mingle.title}',
            text_body=(
                f"Hi,\n\n"
                f"Your held seat for {booking.mingle.title} will expire soon. "
                f"Complete verification and claim your seat here: {invite_link}\n\n"
                "— The mingler team"
            ),
            comm_type='invite_expiry_reminder',
            booking=booking,
        )

    @classmethod
    def send_group_capture_failed(cls, parent_booking: Booking) -> None:
        """Alert primary booker and accepted guests if delayed capture fails."""
        recipients = []
        if parent_booking.profile:
            recipients.append(parent_booking)
        for child in parent_booking.child_bookings.select_related('profile', 'profile__user').filter(profile__isnull=False):
            recipients.append(child)

        for b in recipients:
            if not b.profile:
                continue
            cls.create_in_app_notification(
                profile=b.profile,
                notif_type='event_cancelled',
                title=f'Group booking cancelled: {parent_booking.mingle.title}',
                body='Payment capture failed for the group booking, so all held seats were released.',
                action_url=f'/mingles/{parent_booking.mingle_id}',
            )
            cls.send_email_with_log(
                recipient_email=b.profile.user.email,
                subject=f'Group booking released for {parent_booking.mingle.title}',
                text_body=(
                    f"Hi {b.profile.display_name},\n\n"
                    f"Unfortunately, payment capture could not be completed for the group booking on "
                    f"{parent_booking.mingle.title}. All seats have been released and no charge was taken.\n\n"
                    "— The mingler team"
                ),
                comm_type='group_capture_failed',
                booking=b,
                recipient_profile=b.profile,
            )
