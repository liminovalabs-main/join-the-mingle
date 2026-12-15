"""Service layer for Mingle proposal submissions, waitlist, and operator controls."""
import logging
from typing import Any, Dict, List
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from apps.mingles.models import Mingle, MingleWaitlist
from apps.users.models import Profile, User
from apps.venues.models import Venue, VenueMember

logger = logging.getLogger(__name__)


class MingleProposalService:
    """Handles submission and validation of Mingle proposals by venue operators."""

    @classmethod
    def submit_proposal(cls, user: User, validated_data: Dict[str, Any]) -> Mingle:
        """Submit a new Mingle proposal for founder review.

        Args:
            user: Authenticated venue manager submitting the proposal.
            validated_data: Validated attributes from MingleProposalSerializer.

        Returns:
            Created Mingle instance with status='submitted'.

        Raises:
            ValidationError: If venue is not approved.
            PermissionDenied: If user is not authorized for the venue.
        """
        venue_id = validated_data.pop('venue_id')
        try:
            venue = Venue.objects.get(id=venue_id)
        except Venue.DoesNotExist:
            raise ValidationError("Target venue does not exist.")

        if venue.status != 'approved':
            raise ValidationError("Mingles can only be submitted for approved venues.")

        if user.role != 'admin' and not VenueMember.objects.filter(venue=venue, user=user).exists():
            raise PermissionDenied("You do not have management permissions for this venue.")

        mingle = Mingle.objects.create(
            venue=venue,
            status='submitted',
            **validated_data,
        )

        logger.info(
            "Mingle proposal '%s' (ID: %s) submitted for Venue '%s' by user %s",
            mingle.title,
            mingle.id,
            venue.name,
            user.email,
        )
        return mingle


class WaitlistService:
    """Manages Mingle waitlist join/leave and availability notifications."""

    @classmethod
    def join_waitlist(cls, profile: Profile, mingle: Mingle) -> MingleWaitlist:
        """Add an active member to a published mingle's waitlist (idempotent)."""
        if getattr(profile.user, 'account_status', 'active') != 'active':
            raise PermissionDenied('Only active accounts can join a waitlist.')
        if mingle.status != 'published':
            raise ValidationError('Waitlist is only open for published mingles.')

        entry, _ = MingleWaitlist.objects.get_or_create(
            mingle=mingle,
            profile=profile,
        )
        return entry

    @classmethod
    def leave_waitlist(cls, profile: Profile, mingle: Mingle) -> int:
        """Remove a member from a mingle's waitlist."""
        deleted_count, _ = MingleWaitlist.objects.filter(
            mingle=mingle,
            profile=profile,
        ).delete()
        return deleted_count

    @classmethod
    def notify_waitlist(cls, mingle: Mingle) -> int:
        """Notify un-notified active waitlist members when spots reopen on `mingle`."""
        from apps.bookings.services import BookingService
        if mingle.status != 'published' or BookingService.calculate_spots_remaining(mingle) <= 0:
            return 0

        now = timezone.now()
        notified = 0
        entries = (
            MingleWaitlist.objects.select_related('profile', 'profile__user')
            .filter(
                mingle=mingle,
                notified_at__isnull=True,
                profile__user__account_status='active',
            )
            .order_by('created_at')
        )
        for entry in entries:
            try:
                from apps.notifications.services import NotificationService
                NotificationService.send_waitlist_spot_available(entry)
                entry.notified_at = now
                entry.save(update_fields=['notified_at', 'updated_at'])
                notified += 1
            except Exception as exc:
                logger.warning('Failed to notify waitlist entry %s: %s', entry.id, exc)
        return notified


class MingleOperatorService:
    """Handles admin operator configuration updates on Mingle instances."""

    OPERATOR_FIELDS = (
        'is_curated',
        'curated_margin_type',
        'curated_margin_value',
        'booking_fee_enabled',
        'referral_earn_enabled',
        'referral_redeem_enabled',
        'gender_target',
        'gender_tolerance',
        'intent_tags',
        'min_attendance',
        'decision_deadline',
        'host_attending',
        'host_user',
        'contact_name',
        'contact_email',
        'contact_phone',
        'arrival_instructions',
        'meeting_point',
    )

    @classmethod
    def update_operator_settings(cls, mingle: Mingle, data: Dict[str, Any]) -> Mingle:
        """Apply operator field updates, validate `mingle.clean()`, and save."""
        with transaction.atomic():
            locked = Mingle.objects.select_for_update().get(id=mingle.id)
            for field in cls.OPERATOR_FIELDS:
                if field in data:
                    setattr(locked, field, data[field])
            locked.clean()
            locked.save()
            return locked

