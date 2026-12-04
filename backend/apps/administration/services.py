"""Service layer for platform administration, approvals, and dynamic settings."""
import logging
from typing import Any, Optional
from django.db import transaction

from apps.administration.models import PlatformSetting
from apps.mingles.models import Mingle
from apps.users.models import User
from apps.venues.models import Venue

logger = logging.getLogger(__name__)


class ApprovalService:
    """Encapsulates founder decisions for pending venues and submitted mingles."""

    @classmethod
    @transaction.atomic
    def decide_venue(cls, venue: Venue, action: str, admin_user: User) -> Venue:
        """Approve or reject a pending venue registration.

        Args:
            venue: Target Venue instance.
            action: Either 'approve' or 'reject'.
            admin_user: Platform administrator taking the action.

        Returns:
            Updated Venue instance.
        """
        if action == 'approve':
            venue.status = 'approved'
        elif action == 'reject':
            venue.status = 'rejected'
        else:
            raise ValueError(f"Invalid venue approval action: {action}")

        venue.save(update_fields=['status', 'updated_at'])
        logger.info(
            "Venue '%s' (ID: %s) marked '%s' by admin %s",
            venue.name,
            venue.id,
            venue.status,
            admin_user.email,
        )
        return venue

    @classmethod
    @transaction.atomic
    def decide_mingle(
        cls,
        mingle: Mingle,
        action: str,
        curator_notes: str,
        admin_user: User,
    ) -> Mingle:
        """Approve, request changes, or reject a submitted Mingle proposal.

        Args:
            mingle: Target Mingle proposal instance.
            action: 'approve' (publishes live), 'changes_requested', or 'reject'.
            curator_notes: Feedback notes provided by the founder.
            admin_user: Platform administrator taking the action.

        Returns:
            Updated Mingle instance.
        """
        update_fields = ['status', 'updated_at']

        if action == 'approve':
            mingle.status = 'published'
            if mingle.host_attending and not mingle.host_user and not (mingle.contact_email and mingle.contact_phone):
                mingle.host_user = admin_user
                update_fields.append('host_user')
        elif action == 'changes_requested':
            mingle.status = 'changes_requested'
        elif action == 'reject':
            mingle.status = 'cancelled'
        else:
            raise ValueError(f"Invalid mingle approval action: {action}")

        if curator_notes:
            mingle.curator_notes = curator_notes
            update_fields.append('curator_notes')

        mingle.clean()
        mingle.save(update_fields=update_fields)
        logger.info(
            "Mingle '%s' (ID: %s) transitioned to status '%s' by admin %s",
            mingle.title,
            mingle.id,
            mingle.status,
            admin_user.email,
        )
        return mingle


class PlatformSettingService:
    """Manages platform configuration values with historical audit tracking."""

    COMMISSION_KEY = 'commission_rate'
    DEFAULT_COMMISSION = 10.00

    @classmethod
    def get_setting(cls, key: str, default: Any = None) -> Any:
        """Retrieve the latest value for a platform setting."""
        setting = PlatformSetting.objects.filter(key=key).order_by('-created_at').first()
        return setting.value if setting else default

    @classmethod
    def set_setting(cls, key: str, value: Any, user: User, notes: str = '') -> PlatformSetting:
        """Create a new versioned record for a platform setting (preserving audit history)."""
        setting = PlatformSetting.objects.create(
            key=key,
            value=value,
            updated_by=user,
            notes=notes,
        )
        logger.info("Platform setting '%s' set to %s by admin %s", key, value, user.email)
        return setting


class AdminModerationService:
    """Manages member moderation (`suspend`, `block`, `remove`, `reactivate`) and identity reviews."""

    VALID_ACTIONS = ('suspend', 'block', 'remove', 'reactivate')

    @classmethod
    def moderate_user(
        cls,
        target_user: User,
        action: str,
        reason: str,
        admin_user: User,
    ) -> User:
        """Apply a moderation action to `target_user`, cascading to upcoming bookings/waitlists."""
        if action not in cls.VALID_ACTIONS:
            raise ValueError(f'Invalid moderation action: {action}')

        if target_user.account_status == 'removed' and action == 'reactivate':
            from rest_framework.exceptions import ValidationError
            raise ValidationError({'action': 'Removed accounts cannot be reactivated.'})

        status_map = {
            'suspend': 'suspended',
            'block': 'blocked',
            'remove': 'removed',
            'reactivate': 'active',
        }
        new_status = status_map[action]
        from django.utils import timezone
        now = timezone.now()

        with transaction.atomic():
            user = User.objects.select_for_update(of=('self',)).select_related('profile').get(id=target_user.id)
            user.account_status = new_status
            user.account_status_reason = reason or ''
            user.moderated_by = admin_user
            user.moderated_at = now
            user.is_active = new_status == 'active'

            if action == 'remove':
                user.email = f'removed_{user.id.hex}@anonymized.mingler.co.uk'
            user.save()

            profile = getattr(user, 'profile', None)
            if profile and action == 'remove':
                profile.display_name = 'Removed Member'
                profile.legal_first_name = ''
                profile.legal_last_name = ''
                profile.name_discrepancy_note = ''
                profile.name_discrepancy_flagged = False
                profile.bio = ''
                profile.photo = None
                profile.mobile_number = ''
                profile.mobile_verified_at = None
                profile.date_of_birth = None
                profile.instagram_handle = ''
                profile.linkedin_url = ''
                profile.stripe_identity_session_id = ''
                profile.save()

            if profile and action in ('suspend', 'block', 'remove'):
                cls._cascade_upcoming_bookings_and_waitlists(profile, now)

        return user

    @classmethod
    def _cascade_upcoming_bookings_and_waitlists(cls, profile, now) -> None:
        from apps.bookings.models import Booking
        from apps.mingles.models import MingleWaitlist
        from apps.referrals.services import ReferralService

        MingleWaitlist.objects.filter(profile=profile).delete()

        upcoming_bookings = (
            Booking.objects.select_for_update()
            .select_related('mingle')
            .filter(
                profile=profile,
                mingle__status__in=['published', 'submitted', 'draft', 'changes_requested'],
                status__in=[
                    'checkout_pending',
                    'provisional_hold',
                    'pending',
                    'pending_guest_verification',
                    'confirmed',
                ],
            )
        )
        for booking in upcoming_bookings:
            if booking.captured_at is None:
                payment = getattr(booking, 'payment', None)
                if payment and payment.stripe_payment_intent_id and payment.payment_status == 'pending':
                    try:
                        from apps.payments.services import StripeService
                        StripeService.cancel_authorized_payment(payment.stripe_payment_intent_id)
                        payment.payment_status = 'failed'
                        payment.save(update_fields=['payment_status', 'updated_at'])
                    except Exception as exc:
                        logger.warning('Failed to void PaymentIntent during moderation: %s', exc)

                booking.status = 'cancelled'
                booking.save(update_fields=['status', 'updated_at'])
                if booking.settlement_mode == 'unified_primary':
                    Booking.objects.filter(parent_booking=booking).update(status='cancelled', updated_at=now)
                ReferralService.release_reserved_reward(booking)
            else:
                # Post-capture: refund only the moderated member's booking; innocent unified_child seats remain intact
                payment = getattr(booking, 'payment', None)
                if payment and payment.payment_status in ('succeeded', 'partially_refunded'):
                    try:
                        from apps.payments.services import StripeService
                        refund_amt = booking.total_amount if booking.settlement_mode != 'unified_primary' else booking.unit_price
                        res = StripeService.refund_payment(payment, amount=refund_amt, reason='requested_by_customer')
                        payment.amount_refunded = (payment.amount_refunded or 0) + res.get('amount', refund_amt)
                        payment.payment_status = (
                            'refunded'
                            if payment.amount_refunded >= (payment.amount_captured or payment.amount_paid)
                            else 'partially_refunded'
                        )
                        payment.save(update_fields=['amount_refunded', 'payment_status', 'updated_at'])
                    except Exception as exc:
                        logger.warning('Failed to refund during moderation: %s', exc)
                booking.status = 'refunded'
                booking.save(update_fields=['status', 'updated_at'])

    @classmethod
    def resolve_identity_review(
        cls,
        profile,
        decision: str,
        admin_user: User,
        corrected_dob=None,
        clear_name_flag: bool = True,
    ):
        """Approve or reject a `pending_admin_review` or `name_discrepancy_flagged` profile."""
        from django.utils import timezone
        from rest_framework.exceptions import ValidationError

        if decision not in ('approve', 'reject', 'clear_name_flag'):
            raise ValidationError({'decision': "Decision must be 'approve', 'reject', or 'clear_name_flag'."})

        with transaction.atomic():
            locked = profile.__class__.objects.select_for_update().get(id=profile.id)
            if decision == 'clear_name_flag':
                locked.name_discrepancy_flagged = False
                locked.save(update_fields=['name_discrepancy_flagged', 'updated_at'])
                return locked

            if decision == 'approve':
                if corrected_dob is not None:
                    locked.date_of_birth = corrected_dob
                locked.identity_status = 'verified'
                locked.is_age_verified = True
                locked.identity_verified_at = timezone.now()
                if clear_name_flag:
                    locked.name_discrepancy_flagged = False
                locked.save()
                return locked

            locked.identity_status = 'failed'
            locked.is_age_verified = False
            locked.save(update_fields=['identity_status', 'is_age_verified', 'updated_at'])
            return locked


class AdminSMSService:
    """Dispatches targeted transactional SMS broadcasts to mingle attendees."""

    @classmethod
    def send_mingle_sms(
        cls,
        mingle: Mingle,
        target_group: str,
        message: str,
        admin_user: User,
    ):
        """Send an SMS broadcast to confirmed (or confirmed+held) attendees with verified mobile."""
        from rest_framework.exceptions import ValidationError
        from apps.bookings.models import Booking
        from apps.notifications.models import AdminSMSBroadcast, NotificationDeliveryLog
        from apps.notifications.services import NotificationService

        if target_group not in ('confirmed', 'confirmed_and_held'):
            raise ValidationError({'target_group': "target_group must be 'confirmed' or 'confirmed_and_held'."})
        if not (message or '').strip():
            raise ValidationError({'message': 'SMS message body is required.'})

        statuses = ['confirmed'] if target_group == 'confirmed' else ['confirmed', 'pending', 'pending_guest_verification']
        qs = Booking.objects.select_related('profile', 'profile__user').filter(
            mingle=mingle,
            status__in=statuses,
            profile__isnull=False,
            profile__mobile_verified_at__isnull=False,
            profile__user__account_status='active',
        ).exclude(profile__mobile_number='')
        if target_group == 'confirmed':
            qs = qs.filter(captured_at__isnull=False)

        eligible_bookings = list(qs)
        broadcast = AdminSMSBroadcast.objects.create(
            mingle=mingle,
            sent_by=admin_user,
            recipient_scope=target_group,
            message=message.strip(),
            total_recipients=len(eligible_bookings),
        )

        sent_cnt = 0
        failed_cnt = 0
        for booking in eligible_bookings:
            if NotificationDeliveryLog.objects.filter(broadcast=broadcast, booking=booking).exists():
                continue
            log = NotificationService.send_twilio_sms(
                mobile_number=booking.profile.mobile_number,
                body=message.strip(),
                comm_type='admin_mingle_sms',
                booking=booking,
                recipient_profile=booking.profile,
                broadcast=broadcast,
            )
            if log.status == 'failed':
                failed_cnt += 1
            else:
                sent_cnt += 1

        broadcast.sent_count = sent_cnt
        broadcast.failed_count = failed_cnt
        broadcast.save(update_fields=['sent_count', 'failed_count', 'updated_at'])
        return broadcast


class AdminAuditService:
    """Writes immutable founder/operator audit entries to AdminAuditLog."""

    @classmethod
    def log(
        cls,
        actor: Optional[User],
        action_type: str,
        target_type: str,
        target_id: Any,
        target_label: str = '',
        reason: str = '',
        metadata: Optional[dict] = None,
    ):
        from apps.administration.models import AdminAuditLog

        return AdminAuditLog.objects.create(
            actor=actor,
            action_type=action_type,
            target_type=target_type,
            target_id=str(target_id),
            target_label=(target_label or '')[:200],
            reason=(reason or '').strip(),
            metadata=metadata or {},
        )


class AdminBookingOperatorService:
    """Audited operator overrides for bookings: no-show corrections, exception refunds & hold extensions."""

    @classmethod
    @transaction.atomic
    def toggle_known_no_show(
        cls,
        booking,
        is_no_show: bool,
        reason: str,
        admin_user: User,
    ):
        from django.utils import timezone
        from rest_framework.exceptions import ValidationError
        from apps.referrals.services import ReferralService

        if booking.status != 'confirmed' or booking.captured_at is None:
            raise ValidationError({'booking': 'Only settled confirmed bookings can be marked as known no-shows.'})

        prev = booking.is_known_no_show
        booking.is_known_no_show = bool(is_no_show)
        booking.no_show_reason = (reason or '').strip()[:255] if is_no_show else ''
        booking.no_show_marked_by = admin_user if is_no_show else None
        booking.no_show_marked_at = timezone.now() if is_no_show else None
        booking.save(
            update_fields=[
                'is_known_no_show',
                'no_show_reason',
                'no_show_marked_by',
                'no_show_marked_at',
                'updated_at',
            ]
        )

        AdminAuditService.log(
            actor=admin_user,
            action_type='booking.no_show_toggle',
            target_type='Booking',
            target_id=booking.id,
            target_label=f'{booking.mingle.title} — {booking.profile.display_name if booking.profile_id else booking.invited_email}',
            reason=reason or ('Marked known no-show' if is_no_show else 'Restored presumed attendance'),
            metadata={'before': {'is_known_no_show': prev}, 'after': {'is_known_no_show': booking.is_known_no_show}},
        )

        # Reconcile unredeemed referral rewards for this mingle per Brief §11-12 & Addendum §5
        ReferralService.reconcile_rewards_for_mingle(booking.mingle)
        return booking

    @classmethod
    @transaction.atomic
    def manual_refund_or_cancel(cls, booking, reason: str, admin_user: User):
        """Compassionate / operator exception override: cancel booking and trigger full refund/void."""
        from apps.bookings.services import GroupBookingService

        prev_status = booking.status
        cancelled = GroupBookingService.cancel_booking(
            booking=booking,
            profile=booking.profile,
            is_venue_cancellation=True,
        )
        AdminAuditService.log(
            actor=admin_user,
            action_type='booking.manual_refund',
            target_type='Booking',
            target_id=booking.id,
            target_label=f'{booking.mingle.title} — {booking.profile.display_name if booking.profile_id else booking.invited_email}',
            reason=reason or 'Operator manual exception refund & cancellation',
            metadata={'before': {'status': prev_status}, 'after': {'status': cancelled.status}},
        )
        return cancelled

    @classmethod
    @transaction.atomic
    def extend_invitation_hold(cls, booking, extra_hours: int, reason: str, admin_user: User):
        """Extend an active 24h invitation hold (clamped to event_start - 1h)."""
        from datetime import timedelta
        from django.utils import timezone
        from rest_framework.exceptions import ValidationError

        if booking.status not in ('pending', 'pending_guest_verification'):
            raise ValidationError({'booking': 'Only active invitation holds can be extended.'})
        hours = max(1, min(int(extra_hours or 12), 48))
        now = timezone.now()
        base_dt = booking.hold_expires_at if (booking.hold_expires_at and booking.hold_expires_at > now) else now
        proposed = base_dt + timedelta(hours=hours)
        ceiling = booking.mingle.event_start_dt - timedelta(hours=1)
        new_expiry = min(proposed, ceiling) if ceiling > now else proposed

        prev_exp = booking.hold_expires_at.isoformat() if booking.hold_expires_at else None
        booking.hold_expires_at = new_expiry
        booking.save(update_fields=['hold_expires_at', 'updated_at'])

        AdminAuditService.log(
            actor=admin_user,
            action_type='booking.extend_hold',
            target_type='Booking',
            target_id=booking.id,
            target_label=f'{booking.mingle.title} — {booking.invited_email or (booking.profile.display_name if booking.profile_id else "")}',
            reason=reason or f'Extended hold by {hours}h',
            metadata={'before': {'hold_expires_at': prev_exp}, 'after': {'hold_expires_at': new_expiry.isoformat()}},
        )
        return booking


class AdminReferralOperatorService:
    """Audited manual referral reward grant and revocation (Brief §16)."""

    @classmethod
    @transaction.atomic
    def grant_manual_reward(
        cls,
        profile,
        source_mingle: Mingle,
        discount_percent: int,
        reason: str,
        admin_user: User,
    ):
        from datetime import timedelta
        from django.utils import timezone
        from rest_framework.exceptions import ValidationError
        from apps.referrals.models import ReferralReward

        if discount_percent not in (10, 15):
            raise ValidationError({'discount_percent': 'Discount percent must be 10 or 15.'})

        now = timezone.now()
        reward, created = ReferralReward.objects.update_or_create(
            referrer=profile,
            source_mingle=source_mingle,
            defaults={
                'discount_percent': discount_percent,
                'status': 'available',
                'earned_at': now,
                'expires_at': now + timedelta(days=90),
            },
        )
        AdminAuditService.log(
            actor=admin_user,
            action_type='referral.grant',
            target_type='ReferralReward',
            target_id=reward.id,
            target_label=f'{profile.display_name} ({discount_percent}% off)',
            reason=reason or 'Manual operator reward grant',
            metadata={'discount_percent': discount_percent, 'created': created},
        )
        return reward

    @classmethod
    @transaction.atomic
    def revoke_reward(cls, reward, reason: str, admin_user: User):
        prev = reward.status
        reward.status = 'cancelled'
        reward.save(update_fields=['status', 'updated_at'])
        AdminAuditService.log(
            actor=admin_user,
            action_type='referral.revoke',
            target_type='ReferralReward',
            target_id=reward.id,
            target_label=f'{reward.referrer.display_name} ({reward.discount_percent}% off)',
            reason=reason or 'Operator reward revocation',
            metadata={'before': {'status': prev}, 'after': {'status': 'cancelled'}},
        )
        return reward
