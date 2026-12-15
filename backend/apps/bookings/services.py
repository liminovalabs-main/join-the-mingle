"""Booking service layer implementing concurrency-safe reservations, group
checkout holds, delayed capture settlement, and refund/void lifecycles.
"""
from datetime import datetime, timedelta
from decimal import Decimal
import logging
from typing import Any, Dict, List, Optional
import uuid

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework import exceptions

from apps.bookings.models import Booking
from apps.mingles.models import Mingle
from apps.referrals.services import ReferralService
from apps.users.models import Profile
from apps.users.verification_services import TwilioSMSService, _calculate_age_years

logger = logging.getLogger(__name__)

ACTIVE_HOLD_STATUSES = [
    'checkout_pending',
    'provisional_hold',
    'pending',
    'pending_guest_verification',
    'confirmed',
]


def _get_mingle_start_dt(mingle: Mingle) -> datetime:
    """Resolve an aware `datetime` for a Mingle's start time."""
    if getattr(mingle, 'event_start_dt', None):
        return mingle.event_start_dt
    event_dt = datetime.combine(mingle.event_date, mingle.start_time)
    if timezone.is_naive(event_dt):
        event_dt = timezone.make_aware(event_dt, timezone.get_current_timezone())
    return event_dt


class BookingService:
    """Orchestrates atomic ticket reservation and lifecycle management."""

    @classmethod
    def calculate_spots_remaining(cls, mingle: Mingle) -> int:
        """Calculate real-time available spots for an event."""
        reserved_places = (
            Booking.objects.filter(mingle=mingle, status__in=ACTIVE_HOLD_STATUSES).aggregate(
                total=Sum('places_booked')
            )['total']
            or 0
        )
        return max(0, mingle.capacity - reserved_places)

    @classmethod
    def create_booking(cls, profile: Profile, mingle_id: str, places_booked: int = 1) -> Booking:
        """Create a reservation with row-level pessimistic locking and past-date guard."""
        if places_booked < 1 or places_booked > 4:
            raise exceptions.ValidationError({
                'places_booked': "You can reserve between 1 and 4 tickets per booking."
            })

        with transaction.atomic():
            try:
                mingle = Mingle.objects.select_for_update().get(id=mingle_id)
            except Mingle.DoesNotExist:
                raise exceptions.ValidationError({'mingle_id': "Mingle event not found."})

            if mingle.status != 'published':
                raise exceptions.ValidationError({'mingle': "This experience is not currently open for bookings."})

            now = timezone.now()
            event_start = _get_mingle_start_dt(mingle)
            if event_start <= now:
                raise exceptions.ValidationError({
                    'mingle': "This past event has already started and can no longer be booked."
                })

            existing_active = Booking.objects.filter(
                mingle=mingle,
                profile=profile,
                status__in=ACTIVE_HOLD_STATUSES,
            ).first()
            if existing_active:
                raise exceptions.ValidationError({
                    'non_field_errors': [
                        f"You already have a {existing_active.status} reservation for this event (Booking #{str(existing_active.id)[:8]})."
                    ]
                })

            reserved_places = (
                Booking.objects.filter(mingle=mingle, status__in=ACTIVE_HOLD_STATUSES).aggregate(
                    total=Sum('places_booked')
                )['total']
                or 0
            )
            available_places = mingle.capacity - reserved_places
            if places_booked > available_places:
                raise exceptions.ValidationError({
                    'places_booked': (
                        f"Not enough seats available. Only {available_places} seat(s) remain for this event."
                        if available_places > 0
                        else "Not enough seats available. This event is completely sold out."
                    )
                })

            # Gender balance enforcement (when gender_target is configured by Admin)
            cls._enforce_gender_balance(mingle, profile, places_booked)

            unit_price = mingle.ticket_price
            fee_per_place = Decimal('2.00') if getattr(mingle, 'booking_fee_enabled', True) else Decimal('0.00')
            booking_fee = fee_per_place * places_booked
            total_amount = (unit_price * places_booked) + booking_fee
            commission_rate, commission_amount = cls._resolve_commission_snapshot(
                mingle, unit_price, places_booked
            )

            booking = Booking.objects.create(
                mingle=mingle,
                profile=profile,
                places_booked=places_booked,
                unit_price=unit_price,
                booking_fee=booking_fee,
                total_amount=total_amount,
                commission_rate_snapshot=commission_rate,
                commission_amount_snapshot=commission_amount,
                status='pending',
            )
            return booking

    @classmethod
    def _resolve_commission_snapshot(
        cls,
        mingle: Mingle,
        unit_price: Decimal,
        places: int,
    ) -> tuple[Decimal, Decimal]:
        """Resolve (commission_rate_pct, exact_commission_gbp) honoring custom mingler Curates margins."""
        ticket_total = (unit_price or Decimal('0.00')) * max(1, places)
        if getattr(mingle, 'is_curated', False):
            margin_type = getattr(mingle, 'curated_margin_type', 'percent') or 'percent'
            raw_val = getattr(mingle, 'curated_margin_value', None)
            if margin_type == 'fixed' and raw_val is not None:
                comm_amt = (Decimal(str(raw_val)) * max(1, places)).quantize(Decimal('0.01'))
                eff_rate = (
                    ((comm_amt / ticket_total) * Decimal('100')).quantize(Decimal('0.01'))
                    if ticket_total > Decimal('0.00')
                    else Decimal('0.00')
                )
                return min(eff_rate, Decimal('999.99')), comm_amt
            rate = Decimal(str(raw_val)) if raw_val is not None else Decimal('20.00')
            comm_amt = (ticket_total * (rate / Decimal('100'))).quantize(Decimal('0.01'))
            return rate, comm_amt

        venue_rate = mingle.venue.commission_rate if mingle.venue else Decimal('0.00')
        comm_amt = (ticket_total * (venue_rate / Decimal('100'))).quantize(Decimal('0.01'))
        return venue_rate, comm_amt

    @classmethod
    def _enforce_gender_balance(cls, mingle: Mingle, profile: Profile, places_to_add: int = 1) -> None:
        """Enforce optional gender_target + gender_tolerance seat caps configured by Admin."""
        target_map = getattr(mingle, 'gender_target', None)
        if not isinstance(target_map, dict) or not target_map:
            return

        member_gender = (getattr(profile, 'gender', '') or '').strip().lower()
        if not member_gender:
            return

        # Match case-insensitively (e.g. 'female'/'Female'/'woman', 'male'/'Male'/'man')
        normalized_targets = {str(k).strip().lower(): int(v) for k, v in target_map.items() if v is not None}
        aliases = {
            'female': ('female', 'woman', 'women', 'f'),
            'male': ('male', 'man', 'men', 'm'),
        }
        canonical = None
        for key, alias_set in aliases.items():
            if member_gender in alias_set:
                canonical = key
                break
        lookup_keys = [member_gender] + ([canonical] if canonical else [])

        cap = None
        for lk in lookup_keys:
            if lk in normalized_targets:
                cap = normalized_targets[lk]
                break
        if cap is None:
            return

        tolerance = int(getattr(mingle, 'gender_tolerance', 0) or 0)
        max_allowed = cap + tolerance

        matching_genders = aliases.get(canonical, (member_gender,)) if canonical else (member_gender,)
        current_count = (
            Booking.objects.filter(
                mingle=mingle,
                status__in=ACTIVE_HOLD_STATUSES,
                profile__isnull=False,
            )
            .filter(profile__gender__iregex=r'^(' + '|'.join(matching_genders) + r')$')
            .aggregate(total=Sum('places_booked'))['total']
            or 0
        )

        if current_count + places_to_add > max_allowed:
            raise exceptions.ValidationError({
                'non_field_errors': [
                    'Spots for this group balance are currently full. Please join the waitlist and we will notify you if a place opens.'
                ]
            })

    @classmethod
    def cancel_booking(
        cls,
        booking: Booking,
        profile: Profile,
        is_venue_cancellation: bool = False,
        is_host_declined: bool = False,
    ) -> Booking:
        """Delegate cancellation to GroupBookingService for unified void/refund handling."""
        return GroupBookingService.cancel_booking(
            booking=booking,
            profile=profile,
            is_venue_cancellation=is_venue_cancellation,
            is_host_declined=is_host_declined,
        )


class GroupBookingService:
    """Orchestrates multi-seat group checkout, FEFO referrals, 24h holds, and delayed capture."""

    CHECKOUT_HOLD_MINUTES = 15
    INVITE_HOLD_HOURS = 24
    SINGLE_BOOKING_CUTOFF_HOURS = 1
    INVITE_BOOKING_CUTOFF_HOURS = 2
    FRIEND_ONLY_CUTOFF_HOURS = 24

    @classmethod
    def _ensure_member_verified(
        cls,
        profile: Profile,
        sms_verification_token: Optional[str] = None,
    ) -> None:
        """Ensure member satisfies active platform verification gates (Stripe Identity & SMS)."""
        from apps.administration.services import PlatformSettingService

        if getattr(profile.user, 'account_status', 'active') != 'active':
            raise exceptions.PermissionDenied('Your account is not active.')

        require_id = bool(PlatformSettingService.get_setting('require_identity_verification', False))
        if require_id:
            if profile.identity_status != 'verified' or not profile.is_age_verified:
                raise exceptions.ValidationError({
                    'identity_status': 'Identity and 18+ age verification are required before booking.'
                })
        elif profile.date_of_birth:
            if _calculate_age_years(profile.date_of_birth) < 18:
                raise exceptions.ValidationError({
                    'date_of_birth': 'You must be 18 or older to book a mingle.'
                })

        require_sms = bool(PlatformSettingService.get_setting('require_sms_verification', True))
        if require_sms and profile.mobile_verified_at is None:
            if not TwilioSMSService.consume_verification_token(profile.user, sms_verification_token):
                raise exceptions.ValidationError({
                    'mobile_number': 'Mobile number SMS verification is required for your first booking.'
                })

    @classmethod
    def _release_expired_user_holds(cls, profile: Profile) -> int:
        """Inline-release expired 15-minute checkout holds belonging to `profile`."""
        now = timezone.now()
        expired_primaries = list(
            Booking.objects.select_for_update().filter(
                profile=profile,
                status__in=['checkout_pending', 'provisional_hold'],
                hold_expires_at__lte=now,
            )
        )
        for booking in expired_primaries:
            booking.status = 'cancelled'
            booking.save(update_fields=['status', 'updated_at'])
            Booking.objects.filter(
                parent_booking=booking,
                status__in=['pending', 'pending_guest_verification', 'checkout_pending'],
            ).update(status='cancelled', updated_at=now)
            ReferralService.release_reserved_reward(booking)
        return len(expired_primaries)

    @classmethod
    def _validate_verified_friend(
        cls,
        host_profile: Profile,
        friend_profile_id: str,
        mingle: Mingle,
    ) -> Profile:
        """Validate a verified friend selection for <24h bookings without leaking state."""
        from apps.interactions.services import SocialSafetyPolicy

        generic_err = exceptions.ValidationError({
            'guests': 'Friend is unavailable for this mingle.'
        })

        friend = Profile.objects.select_related('user').filter(id=friend_profile_id).first()
        if not friend or friend.id == host_profile.id:
            raise generic_err
        if getattr(friend.user, 'account_status', 'active') != 'active':
            raise generic_err
        from apps.administration.services import PlatformSettingService
        if bool(PlatformSettingService.get_setting('require_identity_verification', False)):
            if friend.identity_status != 'verified' or not friend.is_age_verified:
                raise generic_err
        if not SocialSafetyPolicy.are_connected_friends(host_profile, friend):
            raise generic_err

        if friend.date_of_birth:
            age = _calculate_age_years(friend.date_of_birth, on_date=mingle.event_date)
            if age < mingle.age_min or age > mingle.age_max:
                raise generic_err

        already_booked = Booking.objects.filter(
            mingle=mingle,
            profile=friend,
            status__in=ACTIVE_HOLD_STATUSES,
        ).exists()
        if already_booked:
            raise generic_err

        return friend

    @classmethod
    def create_group_checkout(
        cls,
        profile: Profile,
        mingle_id: str,
        places: int = 1,
        guest_emails: Optional[List[str]] = None,
        guest_profile_ids: Optional[List[str]] = None,
        booking_mode: str = 'unified',
        terms_accepted_at: Optional[datetime] = None,
        terms_version: str = 'placeholder-v0',
        sms_verification_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Create a 1–4 seat checkout hold, reserve FEFO referral discount, and issue child invites."""
        if places < 1 or places > 4:
            raise exceptions.ValidationError({'places': 'You can book between 1 and 4 places.'})

        cls._ensure_member_verified(profile, sms_verification_token=sms_verification_token)

        guest_emails = [e.strip().lower() for e in (guest_emails or []) if e and e.strip()]
        guest_profile_ids = [str(pid) for pid in (guest_profile_ids or []) if pid]

        with transaction.atomic():
            try:
                mingle = Mingle.objects.select_for_update().select_related('venue').get(id=mingle_id)
            except Mingle.DoesNotExist:
                raise exceptions.ValidationError({'mingle_id': 'Mingle event not found.'})

            cls._release_expired_user_holds(profile)

            if mingle.status != 'published':
                raise exceptions.ValidationError({'mingle': 'This mingle is not open for bookings.'})

            now = timezone.now()
            event_start = _get_mingle_start_dt(mingle)
            hours_until = (event_start - now).total_seconds() / 3600.0

            if hours_until < cls.SINGLE_BOOKING_CUTOFF_HOURS:
                raise exceptions.ValidationError({
                    'mingle': 'Bookings close 1 hour before the mingle starts.'
                })

            if places > 1 and hours_until < cls.INVITE_BOOKING_CUTOFF_HOURS:
                raise exceptions.ValidationError({
                    'places': 'Multi-seat and guest bookings close 2 hours before the mingle starts.'
                })

            # Age guard for primary booker
            if profile.date_of_birth:
                age = _calculate_age_years(profile.date_of_birth, on_date=mingle.event_date)
                if age < mingle.age_min or age > mingle.age_max:
                    raise exceptions.ValidationError({
                        'age': f'This mingle is for ages {mingle.age_min}–{mingle.age_max}.'
                    })

            # Duplicate active booking guard
            if Booking.objects.filter(
                mingle=mingle,
                profile=profile,
                status__in=ACTIVE_HOLD_STATUSES,
            ).exists():
                raise exceptions.ValidationError({
                    'non_field_errors': ['You already have an active booking or hold for this mingle.']
                })

            # Capacity check
            reserved_places = (
                Booking.objects.filter(mingle=mingle, status__in=ACTIVE_HOLD_STATUSES).aggregate(
                    total=Sum('places_booked')
                )['total']
                or 0
            )
            available_places = mingle.capacity - reserved_places
            if places > available_places:
                raise exceptions.ValidationError({
                    'places': (
                        f'Only {available_places} spot(s) remain.'
                        if available_places > 0
                        else 'This mingle is sold out.'
                    )
                })

            # <24h requires verified friend profile_ids for extra seats
            verified_friends: List[Profile] = []
            if places > 1 and hours_until < cls.FRIEND_ONLY_CUTOFF_HOURS:
                if len(guest_profile_ids) != places - 1:
                    raise exceptions.ValidationError({
                        'guest_profile_ids': (
                            'Within 24 hours of a mingle, additional seats can only be booked for '
                            'verified connected friends.'
                        )
                    })
                for pid in guest_profile_ids:
                    verified_friends.append(cls._validate_verified_friend(profile, pid, mingle))
            elif places > 1:
                for pid in guest_profile_ids:
                    verified_friends.append(cls._validate_verified_friend(profile, pid, mingle))

            # Gender balance enforcement (when gender_target is configured by Admin)
            BookingService._enforce_gender_balance(mingle, profile, 1)

            # Determine settlement mode
            if places == 1:
                settlement_mode = 'standard'
            elif booking_mode == 'split':
                settlement_mode = 'split_host'
            else:
                settlement_mode = 'unified_primary'

            unit_price = mingle.ticket_price
            fee_per_place = Decimal('2.00') if mingle.booking_fee_enabled else Decimal('0.00')
            primary_billable_places = places if settlement_mode == 'unified_primary' else 1
            commission_rate, primary_commission_amt = BookingService._resolve_commission_snapshot(
                mingle, unit_price, primary_billable_places
            )

            primary_places = 1 if settlement_mode in ('unified_primary', 'split_host') else places
            primary_fee = fee_per_place * primary_billable_places

            primary_booking = Booking.objects.create(
                mingle=mingle,
                profile=profile,
                settlement_mode=settlement_mode,
                places_booked=primary_billable_places,
                unit_price=unit_price,
                booking_fee=primary_fee,
                discount_amount=Decimal('0.00'),
                total_amount=(unit_price * primary_billable_places) + primary_fee,
                commission_rate_snapshot=commission_rate,
                commission_amount_snapshot=primary_commission_amt,
                status='checkout_pending',
                hold_expires_at=now + timedelta(minutes=cls.CHECKOUT_HOLD_MINUTES),
                terms_accepted_at=terms_accepted_at or now,
                terms_version=terms_version or 'placeholder-v0',
            )

            # FEFO referral reward reservation on 1 seat only
            if mingle.referral_redeem_enabled and unit_price > Decimal('0.00'):
                reward, discount_amount = ReferralService.reserve_best_reward(
                    profile=profile,
                    booking=primary_booking,
                    unit_price=unit_price,
                )
                if reward and discount_amount > Decimal('0.00'):
                    primary_booking.referral_reward = reward
                    primary_booking.discount_amount = discount_amount
                    primary_booking.total_amount = max(
                        Decimal('0.00'),
                        primary_booking.total_amount - discount_amount,
                    )
                    primary_booking.save(update_fields=[
                        'referral_reward',
                        'discount_amount',
                        'total_amount',
                        'updated_at',
                    ])

            # Create child seat rows for multi-place bookings
            child_bookings: List[Booking] = []
            if places > 1:
                invite_deadline = min(
                    now + timedelta(hours=cls.INVITE_HOLD_HOURS),
                    event_start - timedelta(hours=cls.INVITE_BOOKING_CUTOFF_HOURS),
                )
                child_mode = 'split_invitee' if settlement_mode == 'split_host' else 'unified_child'

                for idx in range(places - 1):
                    friend_profile = verified_friends[idx] if idx < len(verified_friends) else None
                    if len(guest_emails) == places - 1:
                        invited_email = guest_emails[idx]
                    else:
                        email_idx = idx - len(verified_friends)
                        invited_email = (
                            guest_emails[email_idx]
                            if 0 <= email_idx < len(guest_emails)
                            else ''
                        )
                    if friend_profile is not None and not invited_email:
                        invited_email = friend_profile.user.email

                    child_status = 'pending' if child_mode == 'split_invitee' else 'pending_guest_verification'
                    if friend_profile is not None and child_mode == 'unified_child':
                        child_status = 'confirmed'

                    child_fee = fee_per_place if child_mode == 'split_invitee' else Decimal('0.00')
                    child_unit = unit_price if child_mode == 'split_invitee' else Decimal('0.00')
                    child_comm_rate, child_comm_amt = (
                        BookingService._resolve_commission_snapshot(mingle, child_unit, 1)
                        if child_mode == 'split_invitee'
                        else (commission_rate, Decimal('0.00'))
                    )

                    needs_invite_link = (friend_profile is None) or (child_mode == 'split_invitee')

                    child = Booking.objects.create(
                        mingle=mingle,
                        profile=friend_profile,
                        parent_booking=primary_booking,
                        settlement_mode=child_mode,
                        places_booked=1,
                        unit_price=child_unit,
                        booking_fee=child_fee,
                        discount_amount=Decimal('0.00'),
                        total_amount=child_unit + child_fee,
                        commission_rate_snapshot=child_comm_rate,
                        commission_amount_snapshot=child_comm_amt,
                        status=child_status,
                        invited_email=invited_email,
                        hold_expires_at=invite_deadline if needs_invite_link else None,
                        invite_token=uuid.uuid4().hex if needs_invite_link else '',
                    )
                    child_bookings.append(child)

        from apps.payments.services import StripeService
        checkout_session = StripeService.create_checkout_session(primary_booking)

        return {
            'booking': primary_booking,
            'child_bookings': child_bookings,
            'session_id': checkout_session['session_id'],
            'checkout_url': checkout_session['checkout_url'],
        }

    @classmethod
    def accept_group_invitation(
        cls,
        guest_profile: Profile,
        invite_token: str,
        terms_accepted_at: Optional[datetime] = None,
        terms_version: str = 'placeholder-v0',
        sms_verification_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Claim a guest seat hold via `invite_token` after identity & SMS verification."""
        cls._ensure_member_verified(guest_profile, sms_verification_token=sms_verification_token)

        capture_failed = False
        parent_to_alert = None
        mingle_for_waitlist = None
        checkout_url = None
        session_id = None

        with transaction.atomic():
            invite_booking = (
                Booking.objects.select_for_update(of=('self',))
                .select_related('mingle', 'parent_booking', 'parent_booking__profile', 'parent_booking__profile__user')
                .filter(invite_token=invite_token)
                .first()
            )
            if not invite_booking:
                raise exceptions.NotFound('Invitation not found.')

            mingle = Mingle.objects.select_for_update().get(id=invite_booking.mingle_id)

            if invite_booking.profile_id is not None and invite_booking.profile_id != guest_profile.id:
                raise exceptions.ValidationError({'invite_token': 'This invitation has already been claimed.'})
            if (
                invite_booking.profile_id == guest_profile.id
                and invite_booking.settlement_mode != 'split_invitee'
            ):
                raise exceptions.ValidationError({'invite_token': 'This invitation has already been claimed.'})

            if invite_booking.status not in ('pending', 'pending_guest_verification'):
                raise exceptions.ValidationError({'invite_token': 'This invitation is no longer active.'})

            now = timezone.now()
            if invite_booking.hold_expires_at and invite_booking.hold_expires_at <= now:
                invite_booking.status = 'cancelled'
                invite_booking.save(update_fields=['status', 'updated_at'])
                raise exceptions.ValidationError({'invite_token': 'This invitation hold has expired.'})

            if guest_profile.date_of_birth:
                age = _calculate_age_years(guest_profile.date_of_birth, on_date=mingle.event_date)
                if age < mingle.age_min or age > mingle.age_max:
                    raise exceptions.ValidationError({
                        'age': f'This mingle is for ages {mingle.age_min}–{mingle.age_max}.'
                    })

            # Duplicate active booking guard (excluding this held invitation itself)
            if Booking.objects.filter(
                mingle=mingle,
                profile=guest_profile,
                status__in=ACTIVE_HOLD_STATUSES,
            ).exclude(id=invite_booking.id).exists():
                raise exceptions.ValidationError({
                    'non_field_errors': ['You already have an active booking for this mingle.']
                })

            invite_booking.profile = guest_profile
            invite_booking.terms_accepted_at = terms_accepted_at or now
            invite_booking.terms_version = terms_version or 'placeholder-v0'

            if invite_booking.settlement_mode == 'split_invitee':
                invite_booking.status = 'pending'
                invite_booking.save(update_fields=[
                    'profile', 'terms_accepted_at', 'terms_version', 'status', 'updated_at'
                ])
                from apps.payments.services import StripeService
                checkout = StripeService.create_checkout_session(invite_booking)
                checkout_url = checkout['checkout_url']
                session_id = checkout['session_id']
            else:
                invite_booking.status = 'confirmed'
                invite_booking.save(update_fields=[
                    'profile', 'terms_accepted_at', 'terms_version', 'status', 'updated_at'
                ])

                parent = invite_booking.parent_booking
                if parent and parent.settlement_mode == 'unified_primary':
                    remaining_unconfirmed = Booking.objects.filter(
                        parent_booking=parent,
                        status='pending_guest_verification',
                    ).exists()
                    if not remaining_unconfirmed and parent.captured_at is None:
                        payment = getattr(parent, 'payment', None)
                        if payment and payment.stripe_payment_intent_id:
                            from apps.payments.services import StripeService
                            try:
                                StripeService.capture_authorized_payment(payment.stripe_payment_intent_id)
                                payment.payment_status = 'succeeded'
                                payment.amount_captured = payment.amount_paid
                                payment.save(update_fields=['payment_status', 'amount_captured', 'updated_at'])

                                parent.captured_at = now
                                parent.save(update_fields=['captured_at', 'updated_at'])
                                Booking.objects.filter(
                                    parent_booking=parent,
                                    status='confirmed',
                                ).update(captured_at=now, updated_at=now)
                                ReferralService.redeem_reserved_reward(parent)
                            except Exception as exc:
                                logger.error('Single-shot capture failed for parent booking %s: %s', parent.id, exc)
                                capture_failed = True
                                parent_to_alert = parent
                                mingle_for_waitlist = mingle
                                parent.status = 'cancelled'
                                parent.save(update_fields=['status', 'updated_at'])
                                Booking.objects.filter(parent_booking=parent).update(
                                    status='cancelled',
                                    updated_at=now,
                                )
                                ReferralService.release_reserved_reward(parent)

        if capture_failed and parent_to_alert:
            cls._alert_capture_failure(parent_to_alert)
            if mingle_for_waitlist:
                from apps.mingles.services import WaitlistService
                WaitlistService.notify_waitlist(mingle_for_waitlist)
            raise exceptions.ValidationError({
                'payment': 'Payment capture failed for the group booking. All seats have been released.'
            })

        return {
            'booking': invite_booking,
            'checkout_url': checkout_url,
            'session_id': session_id,
            'status': invite_booking.status,
        }

    @staticmethod
    def dispatch_group_invitations(primary_booking: Booking) -> None:
        """Send email + in-app seat invitations to all child seats with an `invite_token`."""
        from django.conf import settings
        from django.core.mail import send_mail
        from apps.notifications.models import Notification
        from apps.users.models import User

        host_name = (
            primary_booking.profile.display_name
            if primary_booking.profile_id and primary_booking.profile.display_name
            else 'A mingler member'
        )
        frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
        mingle = primary_booking.mingle

        for child in Booking.objects.filter(parent_booking=primary_booking).exclude(invite_token__isnull=True).exclude(invite_token=''):
            if not child.invited_email:
                continue
            invite_url = f"{frontend_url}/invite/{child.invite_token}"
            is_split = child.settlement_mode == 'split_invitee'
            subject = (
                f"{host_name} invited you to {mingle.title} on mingler (complete your seat payment)"
                if is_split
                else f"{host_name} reserved a place for you at {mingle.title} on mingler"
            )
            body = (
                f"Hello,\n\n"
                f"{host_name} held a place for you at '{mingle.title}' ({mingle.event_date}).\n"
                + (
                    f"Your seat share is £{child.total_amount}. Sign in or create your mingler account "
                    f"with this email address within 24 hours to verify and complete your Stripe payment:\n"
                    if is_split
                    else "Your ticket has been covered! Sign in or create your mingler account "
                    "with this email address within 24 hours to verify and claim your seat:\n"
                )
                + f"{invite_url}\n\n— mingler"
            )
            from apps.notifications.email_branding import render_plain_text_as_branded_email

            html_body = render_plain_text_as_branded_email(
                heading=subject,
                text_body=body,
                badge="Mingle Invitation",
                cta_label="Complete Seat Payment" if is_split else "Claim Your Seat",
                cta_url=invite_url,
            )
            try:
                send_mail(
                    subject=subject,
                    message=body,
                    from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@mingler.co.uk'),
                    recipient_list=[child.invited_email],
                    html_message=html_body,
                    fail_silently=True,
                )
            except Exception as exc:
                logger.warning('Failed to email group invite %s: %s', child.id, exc)

            matched_user = User.objects.filter(email__iexact=child.invited_email, account_status='active').first()
            if matched_user:
                try:
                    Notification.objects.create(
                        recipient=matched_user,
                        actor=primary_booking.profile,
                        notification_type='split_booking_invite',
                        title=(
                            f"{host_name} invited you to split a mingle!"
                            if is_split
                            else f"{host_name} reserved a seat for you!"
                        ),
                        message=(
                            f"Complete your £{child.total_amount} seat payment for {mingle.title} within 24 hours."
                            if is_split
                            else f"Confirm your held seat for {mingle.title} within 24 hours."
                        ),
                        action_url=f"/invite/{child.invite_token}",
                    )
                except Exception as exc:
                    logger.warning('Failed to create in-app invite notification %s: %s', child.id, exc)

    @classmethod
    def abandon_checkout(cls, profile: Profile, booking_id: str) -> Booking:
        """Cancel an abandoned `checkout_pending`/`provisional_hold` booking and release rewards."""
        with transaction.atomic():
            booking = Booking.objects.select_for_update().filter(
                id=booking_id,
                profile=profile,
            ).first()
            if not booking:
                raise exceptions.NotFound('Booking not found.')
            if booking.status not in ('checkout_pending', 'provisional_hold'):
                return booking

            now = timezone.now()
            booking.status = 'cancelled'
            booking.save(update_fields=['status', 'updated_at'])
            Booking.objects.filter(parent_booking=booking).update(status='cancelled', updated_at=now)
            ReferralService.release_reserved_reward(booking)
            return booking

    @classmethod
    def _enforce_gender_balance(cls, mingle: Mingle, profile: Profile, places_to_add: int = 1) -> None:
        """Enforce optional gender_target + gender_tolerance seat caps configured by Admin."""
        target_map = getattr(mingle, 'gender_target', None)
        if not isinstance(target_map, dict) or not target_map:
            return

        member_gender = (getattr(profile, 'gender', '') or '').strip().lower()
        if not member_gender:
            return

        # Match case-insensitively (e.g. 'female'/'Female'/'woman', 'male'/'Male'/'man')
        normalized_targets = {str(k).strip().lower(): int(v) for k, v in target_map.items() if v is not None}
        aliases = {
            'female': ('female', 'woman', 'women', 'f'),
            'male': ('male', 'man', 'men', 'm'),
        }
        canonical = None
        for key, alias_set in aliases.items():
            if member_gender in alias_set:
                canonical = key
                break
        lookup_keys = [member_gender] + ([canonical] if canonical else [])

        cap = None
        for lk in lookup_keys:
            if lk in normalized_targets:
                cap = normalized_targets[lk]
                break
        if cap is None:
            return

        tolerance = int(getattr(mingle, 'gender_tolerance', 0) or 0)
        max_allowed = cap + tolerance

        matching_genders = aliases.get(canonical, (member_gender,)) if canonical else (member_gender,)
        current_count = (
            Booking.objects.filter(
                mingle=mingle,
                status__in=ACTIVE_HOLD_STATUSES,
                profile__isnull=False,
            )
            .filter(profile__gender__iregex=r'^(' + '|'.join(matching_genders) + r')$')
            .aggregate(total=Sum('places_booked'))['total']
            or 0
        )

        if current_count + places_to_add > max_allowed:
            raise exceptions.ValidationError({
                'non_field_errors': [
                    'Spots for this group balance are currently full. Please join the waitlist and we will notify you if a place opens.'
                ]
            })

    @classmethod
    def cancel_booking(
        cls,
        booking: Booking,
        profile: Profile,
        is_venue_cancellation: bool = False,
        is_host_declined: bool = False,
    ) -> Booking:
        """Cancel a booking, branching strictly on `captured_at is None` (void) vs settled (refund)."""
        user = profile.user
        is_admin_or_staff = user.is_staff or user.role == 'admin'

        if booking.profile != profile and not is_admin_or_staff:
            raise exceptions.PermissionDenied("You do not have permission to cancel this booking.")

        if booking.status == 'cancelled':
            raise exceptions.ValidationError({'booking': "This booking has already been cancelled."})
        if booking.status == 'refunded':
            raise exceptions.ValidationError({'booking': "This booking has already been refunded."})

        now = timezone.now()
        event_start = _get_mingle_start_dt(booking.mingle)
        if now >= event_start:
            raise exceptions.ValidationError({
                'booking': "Cannot cancel a booking for an event that has already occurred or started."
            })

        cutoff_hours = getattr(booking.mingle, 'cancellation_cutoff_hours', 48)
        hours_until_event = (event_start - now).total_seconds() / 3600.0
        is_exempt_from_cutoff = is_venue_cancellation or is_host_declined or is_admin_or_staff

        if not is_exempt_from_cutoff and hours_until_event < cutoff_hours:
            raise exceptions.ValidationError({
                'booking': (
                    f"Cancellations within {cutoff_hours} hours of the event start are non-refundable "
                    "under Mingler's cancellation policy."
                )
            })

        notify_waitlist = False
        with transaction.atomic():
            locked = Booking.objects.select_for_update().select_related('mingle').get(id=booking.id)

            payment = getattr(locked, 'payment', None)
            is_settled_legacy = (
                locked.status == 'confirmed'
                and payment is not None
                and payment.payment_status in ('succeeded', 'partially_refunded')
            )

            # Pre-capture branch -> void PaymentIntent, release reward, cancel children
            if locked.captured_at is None and not is_settled_legacy:
                payment = getattr(locked, 'payment', None)
                if payment and payment.stripe_payment_intent_id and payment.payment_status == 'pending':
                    from apps.payments.services import StripeService
                    StripeService.cancel_authorized_payment(payment.stripe_payment_intent_id)
                    payment.payment_status = 'failed'
                    payment.save(update_fields=['payment_status', 'updated_at'])

                locked.status = 'cancelled'
                locked.save(update_fields=['status', 'updated_at'])
                if locked.settlement_mode == 'unified_primary':
                    Booking.objects.filter(parent_booking=locked).update(status='cancelled', updated_at=now)
                ReferralService.release_reserved_reward(locked)
                notify_waitlist = True
            elif locked.status == 'confirmed':
                payment = getattr(locked, 'payment', None)
                if payment and payment.payment_status in ('succeeded', 'partially_refunded'):
                    from apps.payments.services import StripeService
                    refund_result = StripeService.refund_payment(payment, reason='requested_by_customer')
                    refunded_amt = refund_result.get('amount', payment.amount_paid)
                    payment.refund_id = refund_result.get('refund_id')
                    payment.amount_refunded = (payment.amount_refunded or Decimal('0.00')) + refunded_amt
                    payment.payment_status = (
                        'refunded'
                        if payment.amount_refunded >= (payment.amount_captured or payment.amount_paid)
                        else 'partially_refunded'
                    )
                    payment.save(update_fields=['payment_status', 'refund_id', 'amount_refunded', 'updated_at'])
                locked.status = 'refunded'
                locked.save(update_fields=['status', 'updated_at'])
                notify_waitlist = True
            else:
                locked.status = 'cancelled'
                locked.save(update_fields=['status', 'updated_at'])
                ReferralService.release_reserved_reward(locked)
                notify_waitlist = True

        if notify_waitlist:
            try:
                from apps.mingles.services import WaitlistService
                WaitlistService.notify_waitlist(booking.mingle)
            except Exception as exc:
                logger.warning('Waitlist notification skipped after cancel %s: %s', booking.id, exc)

        booking.refresh_from_db()
        return booking

    @staticmethod
    def _alert_capture_failure(parent_booking: Booking) -> None:
        try:
            from apps.notifications.services import NotificationService
            NotificationService.send_group_capture_failed(parent_booking)
        except Exception as exc:
            logger.warning('Failed to send capture failure alerts for %s: %s', parent_booking.id, exc)
