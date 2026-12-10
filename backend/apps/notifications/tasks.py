"""Celery asynchronous tasks for Project Mingler notifications."""
import logging
from celery import shared_task
from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils import timezone

from apps.bookings.models import Booking
from apps.interactions.models import Connection
from apps.notifications.calendar import CalendarService

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def send_booking_confirmation_email_task(self, booking_id: str) -> bool:
    """Dispatches a booking confirmation email with attached .ics calendar invite.

    Args:
        booking_id: UUID string of the confirmed Booking.
    """
    try:
        booking = Booking.objects.select_related('profile__user', 'mingle__venue').get(id=booking_id)
        user = booking.profile.user
        mingle = booking.mingle
        venue = mingle.venue

        subject = f"Booking Confirmed: {mingle.title} 🎟️"
        from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'Mingler <hello@mingler.co.uk>')
        recipient = user.email

        event_date_str = mingle.event_date.strftime('%A, %d %B %Y')
        event_time_str = mingle.start_time.strftime('%H:%M')
        venue_address = f"{venue.name}, {venue.address}, {venue.postcode}" if venue else "London, UK"

        text_content = f"""
Hello {booking.profile.display_name},

Your reservation for {mingle.title} is confirmed!

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
EXPERIENCE DETAILS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Event: {mingle.title}
Date: {event_date_str}
Time: {event_time_str} ({mingle.duration_minutes} mins)
Location: {venue_address}
Seats Reserved: {booking.places_booked}
Total Amount Paid: £{booking.total_amount} GBP
Booking Reference: #{str(booking.id)[:8]}

We have attached an iCalendar (.ics) invite to this email so you can add this experience to Google Calendar, Apple Calendar, or Outlook with one tap.

See you there!
The Mingler Team
https://mingler.co.uk
        """.strip()

        from django.utils.html import escape
        from apps.notifications.email_branding import render_mingler_email

        frontend_url = getattr(settings, 'FRONTEND_URL', 'https://mingler.co.uk').rstrip('/')
        body_html = f"""
          <p style="color: #374151; line-height: 1.65; font-size: 15px; margin: 0 0 14px;">
            Hi <strong>{escape(booking.profile.display_name)}</strong>,
          </p>
          <p style="color: #4B5563; line-height: 1.65; font-size: 15px; margin: 0 0 22px;">
            Your place is confirmed! Get ready for great conversation and new connections in London.
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color: #FBF8F3; border: 1px solid #EAE4DA; border-radius: 12px; margin: 0 0 22px;">
            <tr><td style="padding: 18px 20px;">
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="font-size: 14px;">
                <tr>
                  <td style="color: #6B7280; padding: 6px 0;">Mingle</td>
                  <td style="color: #101B2D; font-weight: 700; text-align: right; padding: 6px 0;">{escape(mingle.title)}</td>
                </tr>
                <tr>
                  <td style="color: #6B7280; padding: 6px 0;">Date &amp; Time</td>
                  <td style="color: #101B2D; font-weight: 600; text-align: right; padding: 6px 0;">{escape(event_date_str)} &middot; {escape(event_time_str)}</td>
                </tr>
                <tr>
                  <td style="color: #6B7280; padding: 6px 0;">Partner Venue</td>
                  <td style="color: #101B2D; font-weight: 600; text-align: right; padding: 6px 0;">{escape(venue_address)}</td>
                </tr>
                <tr>
                  <td style="color: #6B7280; padding: 6px 0;">Places</td>
                  <td style="color: #101B2D; font-weight: 600; text-align: right; padding: 6px 0;">{booking.places_booked} guest(s)</td>
                </tr>
                <tr>
                  <td style="color: #6B7280; padding: 6px 0;">Amount Paid</td>
                  <td style="color: #101B2D; font-weight: 700; text-align: right; padding: 6px 0;">&pound;{escape(str(booking.total_amount))} GBP</td>
                </tr>
                <tr>
                  <td style="color: #6B7280; padding: 6px 0;">Reference</td>
                  <td style="color: #101B2D; font-weight: 600; text-align: right; padding: 6px 0;">#{escape(str(booking.id)[:8])}</td>
                </tr>
              </table>
            </td></tr>
          </table>
          <p style="font-size: 13px; color: #4B5563; line-height: 1.55; margin: 0;">
            <strong>Calendar invite attached:</strong> Open the attached <code>mingle-invitation.ics</code> file to add this Mingle directly to Apple Calendar, Google Calendar, or Outlook.
          </p>
        """
        html_content = render_mingler_email(
            heading="You're going to a Mingle!",
            body_html=body_html,
            badge="Booking Confirmed",
            cta_label="View My Mingles",
            cta_url=f"{frontend_url}/my-mingler",
            preheader=f"Booking confirmed for {mingle.title} on {event_date_str}",
        )

        msg = EmailMultiAlternatives(
            subject=subject,
            body=text_content,
            from_email=from_email,
            to=[recipient],
        )
        msg.attach_alternative(html_content, "text/html")

        # Attach standard RFC 5545 .ics invite
        ics_data = CalendarService.generate_ics(booking)
        msg.attach(
            filename="mingle-invitation.ics",
            content=ics_data,
            mimetype="text/calendar; method=REQUEST; charset=UTF-8",
        )

        msg.send(fail_silently=False)
        logger.info("Dispatched booking confirmation email and .ics attachment to %s for Booking %s", recipient, booking.id)
        return True

    except Exception as exc:
        logger.exception("Failed to dispatch confirmation email for Booking %s: %s", booking_id, exc)
        raise self.retry(exc=exc)


@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def send_mutual_match_notification_task(self, connection_id: str) -> bool:
    """Notifies two members when a mutual match is formed after a Mingle.

    Args:
        connection_id: UUID string of the newly created Connection.
    """
    try:
        connection = Connection.objects.select_related(
            'mingle',
            'profile_a__user',
            'profile_b__user',
        ).get(id=connection_id)

        from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'Mingler <hello@mingler.co.uk>')
        mingle_title = connection.mingle.title

        for profile, matched_profile in [
            (connection.profile_a, connection.profile_b),
            (connection.profile_b, connection.profile_a),
        ]:
            subject = f"It's a Mutual Match from {mingle_title}! ✨"
            recipient = profile.user.email

            text_content = f"""
Hello {profile.display_name},

Great news! You and {matched_profile.display_name} both selected each other after {mingle_title}!

Log in to Mingler to view their verified social profile and keep the conversation going:
{getattr(settings, 'FRONTEND_URL', 'http://localhost:3000')}/connections

Cheers,
The Mingler Team
            """.strip()

            from apps.notifications.email_branding import render_plain_text_as_branded_email

            frontend_url = getattr(settings, 'FRONTEND_URL', 'https://mingler.co.uk').rstrip('/')
            html_content = render_plain_text_as_branded_email(
                heading=f"You connected with {matched_profile.display_name}!",
                text_body=text_content,
                badge="Mutual Connection",
                cta_label="View Your Connections",
                cta_url=f"{frontend_url}/my-mingler",
            )
            msg = EmailMultiAlternatives(
                subject=subject,
                body=text_content,
                from_email=from_email,
                to=[recipient],
            )
            msg.attach_alternative(html_content, "text/html")
            msg.send(fail_silently=True)

        logger.info("Dispatched mutual match alert to profiles %s and %s for Connection %s", connection.profile_a.id, connection.profile_b.id, connection.id)
        return True
    except Exception as exc:
        logger.exception("Failed to dispatch mutual match notification for Connection %s: %s", connection_id, exc)
        raise self.retry(exc=exc)


@shared_task(name='apps.notifications.tasks.send_24h_practical_emails')
def send_24h_practical_emails() -> dict:
    """Send 24h practical venue/arrival logistics emails to settled confirmed attendees."""
    from datetime import timedelta
    from apps.bookings.services import _get_mingle_start_dt
    from apps.mingles.models import Mingle
    from apps.notifications.services import NotificationService

    now = timezone.now()
    window_start = now + timedelta(hours=23)
    window_end = now + timedelta(hours=25)
    sent = 0

    for mingle in Mingle.objects.select_related('venue').filter(status='published'):
        start_dt = _get_mingle_start_dt(mingle)
        if not (window_start <= start_dt <= window_end):
            continue
        bookings = Booking.objects.select_related('profile', 'profile__user').filter(
            mingle=mingle,
            status='confirmed',
            captured_at__isnull=False,
            profile__isnull=False,
            profile__user__account_status='active',
        )
        venue_info = f"{mingle.venue.name}, {mingle.venue.address}, {mingle.venue.postcode}" if mingle.venue else "London"
        for booking in bookings:
            body = (
                f"Hi {booking.profile.display_name},\n\n"
                f"{mingle.title} starts tomorrow at {mingle.start_time.strftime('%H:%M')}!\n"
                f"Venue: {venue_info}\n"
                f"Meeting point: {mingle.meeting_point or 'Main reception'}\n"
                f"Arrival instructions: {mingle.arrival_instructions or 'Arrive 10 minutes early and ask for mingler.'}\n\n"
                "— The mingler team"
            )
            if NotificationService.send_email_with_log(
                recipient_email=booking.profile.user.email,
                subject=f"Tomorrow: Practical details for {mingle.title}",
                text_body=body,
                comm_type='practical_24h',
                booking=booking,
                recipient_profile=booking.profile,
            ):
                sent += 1
    return {'sent': sent}


@shared_task(name='apps.notifications.tasks.send_3h_twilio_sms_reminders')
def send_3h_twilio_sms_reminders() -> dict:
    """Send 3h Twilio SMS reminders to settled confirmed attendees with verified mobile."""
    from datetime import timedelta
    from apps.bookings.services import _get_mingle_start_dt
    from apps.mingles.models import Mingle
    from apps.notifications.models import NotificationDeliveryLog
    from apps.notifications.services import NotificationService

    now = timezone.now()
    window_start = now + timedelta(hours=2)
    window_end = now + timedelta(hours=4)
    sent = 0

    for mingle in Mingle.objects.select_related('venue').filter(status='published'):
        start_dt = _get_mingle_start_dt(mingle)
        if not (window_start <= start_dt <= window_end):
            continue
        bookings = Booking.objects.select_related('profile', 'profile__user').filter(
            mingle=mingle,
            status='confirmed',
            captured_at__isnull=False,
            profile__isnull=False,
            profile__mobile_verified_at__isnull=False,
            profile__user__account_status='active',
        ).exclude(profile__mobile_number='')
        for booking in bookings:
            if NotificationDeliveryLog.objects.filter(
                booking=booking,
                comm_type='reminder_3h',
                channel='sms',
            ).exists():
                continue
            sms_body = (
                f"mingler reminder: {mingle.title} starts at {mingle.start_time.strftime('%H:%M')} today. "
                f"Meeting point: {mingle.meeting_point or 'Main reception'}."
            )
            NotificationService.send_twilio_sms(
                mobile_number=booking.profile.mobile_number,
                body=sms_body,
                comm_type='reminder_3h',
                booking=booking,
                recipient_profile=booking.profile,
            )
            sent += 1
    return {'sent': sent}


@shared_task(name='apps.notifications.tasks.send_founder_decision_deadline_alerts')
def send_founder_decision_deadline_alerts() -> dict:
    """Alert founders/admins when a mingle hits decision_deadline below min_attendance."""
    from django.core.cache import cache
    from django.db.models import Sum
    from apps.mingles.models import Mingle
    from apps.notifications.services import NotificationService
    from apps.users.models import User

    now = timezone.now()
    alerted = 0
    admins = list(User.objects.filter(role='admin', account_status='active').select_related('profile'))
    if not admins:
        return {'alerted': 0}

    for mingle in Mingle.objects.filter(
        status='published',
        decision_deadline__isnull=False,
        decision_deadline__lte=now,
    ):
        cache_key = f'founder_decision_alert:{mingle.id}'
        if cache.get(cache_key):
            continue
        confirmed_places = (
            Booking.objects.filter(
                mingle=mingle,
                status='confirmed',
                captured_at__isnull=False,
            ).aggregate(total=Sum('places_booked'))['total']
            or 0
        )
        if confirmed_places >= mingle.min_attendance:
            continue

        for admin in admins:
            if hasattr(admin, 'profile'):
                NotificationService.create_in_app_notification(
                    profile=admin.profile,
                    notif_type='system',
                    title=f'Decision deadline reached: {mingle.title}',
                    body=f'Confirmed attendance ({confirmed_places}) is below minimum ({mingle.min_attendance}).',
                    action_url='/admin',
                )
        cache.set(cache_key, '1', timeout=86400)
        alerted += 1

    return {'alerted': alerted}


@shared_task(name='apps.notifications.tasks.send_morning_after_feedback_emails')
def send_morning_after_feedback_emails() -> dict:
    """Daily 09:00 Europe/London job sending morning-after feedback prompts (48h lookback)."""
    from datetime import timedelta
    from apps.bookings.services import _get_mingle_start_dt
    from apps.interactions.models import Feedback
    from apps.mingles.models import Mingle
    from apps.notifications.services import NotificationService

    now = timezone.now()
    lookback = now - timedelta(hours=48)
    sent = 0

    for mingle in Mingle.objects.filter(status='completed'):
        start_dt = _get_mingle_start_dt(mingle)
        if start_dt < lookback or start_dt > now:
            continue
        bookings = Booking.objects.select_related('profile', 'profile__user').filter(
            mingle=mingle,
            status='confirmed',
            captured_at__isnull=False,
            profile__isnull=False,
            profile__user__account_status='active',
        )
        for booking in bookings:
            if Feedback.objects.filter(mingle=mingle, profile=booking.profile).exists():
                continue
            frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
            feedback_url = f"{frontend_url}/after-mingle/{mingle.id}"
            body = (
                f"Hi {booking.profile.display_name},\n\n"
                f"Thanks for joining {mingle.title}! Share your quick feedback and select people you'd like to connect with: "
                f"{feedback_url}\n\n"
                "— The mingler team"
            )
            if NotificationService.send_email_with_log(
                recipient_email=booking.profile.user.email,
                subject=f"How was {mingle.title}? Share your feedback",
                text_body=body,
                comm_type='morning_after_feedback',
                booking=booking,
                recipient_profile=booking.profile,
            ):
                sent += 1
    return {'sent': sent}
