"""Celery tasks for expired booking hold cleanup and invitation reminders."""
from datetime import timedelta
import logging

from celery import shared_task
from django.db import transaction
from django.utils import timezone

from apps.bookings.models import Booking
from apps.referrals.services import ReferralService

logger = logging.getLogger(__name__)


@shared_task(name='apps.bookings.tasks.release_expired_split_seat_holds')
def release_expired_split_seat_holds() -> dict:
    """Release expired 15m checkout holds and 24h guest invite holds."""
    now = timezone.now()
    released_checkout = 0
    released_invites = 0
    affected_mingles = set()

    # 1. Expired 15m checkout_pending / provisional_hold primary holds
    expired_checkouts = list(
        Booking.objects.filter(
            status__in=['checkout_pending', 'provisional_hold'],
            hold_expires_at__isnull=False,
            hold_expires_at__lte=now,
        ).values_list('id', flat=True)
    )
    for booking_id in expired_checkouts:
        with transaction.atomic():
            booking = Booking.objects.select_for_update().select_related('mingle').filter(id=booking_id).first()
            if not booking or booking.status not in ('checkout_pending', 'provisional_hold'):
                continue
            booking.status = 'cancelled'
            booking.save(update_fields=['status', 'updated_at'])
            Booking.objects.filter(
                parent_booking=booking,
                status__in=['pending', 'pending_guest_verification', 'checkout_pending'],
            ).update(status='cancelled', updated_at=now)
            ReferralService.release_reserved_reward(booking)
            released_checkout += 1
            affected_mingles.add(booking.mingle)

    # 2. Expired 24h guest holds (pending / pending_guest_verification)
    expired_invites = list(
        Booking.objects.filter(
            status__in=['pending', 'pending_guest_verification'],
            hold_expires_at__isnull=False,
            hold_expires_at__lte=now,
        ).values_list('id', flat=True)
    )
    for booking_id in expired_invites:
        with transaction.atomic():
            child = (
                Booking.objects.select_for_update()
                .select_related('mingle', 'parent_booking')
                .filter(id=booking_id)
                .first()
            )
            if not child or child.status not in ('pending', 'pending_guest_verification'):
                continue
            child.status = 'cancelled'
            child.save(update_fields=['status', 'updated_at'])
            released_invites += 1
            affected_mingles.add(child.mingle)

            parent = child.parent_booking
            if parent and parent.settlement_mode == 'unified_primary' and parent.captured_at is None:
                # If unified_child invite expires, void the pre-capture group authorization
                payment = getattr(parent, 'payment', None)
                if payment and payment.stripe_payment_intent_id and payment.payment_status == 'pending':
                    try:
                        from apps.payments.services import StripeService
                        StripeService.cancel_authorized_payment(payment.stripe_payment_intent_id)
                        payment.payment_status = 'failed'
                        payment.save(update_fields=['payment_status', 'updated_at'])
                    except Exception as exc:
                        logger.warning('Failed to void PaymentIntent for expired parent %s: %s', parent.id, exc)
                parent.status = 'cancelled'
                parent.save(update_fields=['status', 'updated_at'])
                Booking.objects.filter(
                    parent_booking=parent,
                    status__in=['pending', 'pending_guest_verification', 'confirmed'],
                ).update(status='cancelled', updated_at=now)
                ReferralService.release_reserved_reward(parent)

    for mingle in affected_mingles:
        try:
            from apps.mingles.services import WaitlistService
            WaitlistService.notify_waitlist(mingle)
        except Exception as exc:
            logger.warning('Waitlist notify failed for mingle %s: %s', mingle.id, exc)

    return {
        'released_checkout_holds': released_checkout,
        'released_invite_holds': released_invites,
    }


@shared_task(name='apps.bookings.tasks.send_invite_expiry_reminders')
def send_invite_expiry_reminders() -> dict:
    """Send reminder emails for unclaimed guest holds expiring within 4 hours."""
    now = timezone.now()
    horizon = now + timedelta(hours=4)
    sent = 0
    for booking in Booking.objects.select_related('mingle', 'parent_booking', 'parent_booking__profile').filter(
        status__in=['pending', 'pending_guest_verification'],
        profile__isnull=True,
        invited_email__gt='',
        hold_expires_at__gt=now,
        hold_expires_at__lte=horizon,
    ):
        try:
            from apps.notifications.services import NotificationService
            if NotificationService.send_invite_expiry_reminder(booking):
                sent += 1
        except Exception as exc:
            logger.warning('Failed to send invite expiry reminder for %s: %s', booking.id, exc)
    return {'reminders_sent': sent}
