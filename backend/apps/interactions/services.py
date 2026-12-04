"""Matching, friendship, and silent-disconnect safety services for interactions."""
import logging
from typing import List, Optional, Tuple
from uuid import UUID
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import exceptions

from apps.interactions.models import Connection, FriendRequest, MingleSelection, SafetyReport
from apps.mingles.models import Mingle
from apps.notifications.tasks import send_mutual_match_notification_task
from apps.users.models import Profile

logger = logging.getLogger(__name__)


def _ordered_pair(profile_1: Profile, profile_2: Profile) -> Tuple[Profile, Profile]:
    """Return deterministic `(profile_a, profile_b)` ordering by UUID string."""
    return (profile_1, profile_2) if str(profile_1.id) < str(profile_2.id) else (profile_2, profile_1)


class SocialSafetyPolicy:
    """Centralized policy for silent disconnection, friend status, and booking visibility."""

    @classmethod
    def is_disconnected(cls, profile_1: Profile, profile_2: Profile) -> bool:
        """Return True if any Connection between the pair has been silently disconnected."""
        a, b = _ordered_pair(profile_1, profile_2)
        return Connection.objects.filter(
            profile_a=a,
            profile_b=b,
            is_disconnected=True,
        ).exists()

    @classmethod
    def are_connected_friends(cls, profile_1: Profile, profile_2: Profile) -> bool:
        """Return True if profiles have an accepted FriendRequest or active Connection and are not disconnected."""
        if cls.is_disconnected(profile_1, profile_2):
            return False

        a, b = _ordered_pair(profile_1, profile_2)
        has_active_conn = Connection.objects.filter(
            profile_a=a,
            profile_b=b,
            is_disconnected=False,
        ).exists()
        if has_active_conn:
            return True

        return FriendRequest.objects.filter(
            Q(sender=profile_1, receiver=profile_2)
            | Q(sender=profile_2, receiver=profile_1),
            status='accepted',
        ).exists()

    @classmethod
    def can_share_booking_visibility(cls, viewer: Profile, target: Profile) -> bool:
        """Return True if `viewer` can see `target`'s upcoming booking attendance."""
        if viewer.id == target.id or not cls.are_connected_friends(viewer, target):
            return False
        a, b = _ordered_pair(viewer, target)
        if Connection.objects.filter(profile_a=a, profile_b=b, is_disconnected=False, share_future_bookings=True).exists():
            return True
        return bool(getattr(target, 'share_bookings_default', False))


class MatchingService:
    """Evaluates attendee selections to form verified mutual Connections."""

    @classmethod
    def record_selections_and_evaluate(
        cls,
        mingle: Mingle,
        selector_profile: Profile,
        target_profile_ids: List[UUID],
    ) -> Tuple[int, int]:
        """Records attendee selections and creates Connections for bidirectional matches.

        Args:
            mingle: The Mingle experience where the interaction occurred.
            selector_profile: Profile of the member making selections.
            target_profile_ids: List of profile IDs the member is interested in.

        Returns:
            Tuple of (selections_recorded_count, new_mutual_connections_count).
        """
        # Filter out self-selection
        clean_target_ids = [
            pid for pid in target_profile_ids
            if str(pid) != str(selector_profile.id)
        ]

        if not clean_target_ids:
            return 0, 0

        target_profiles = Profile.objects.filter(id__in=clean_target_ids)

        selections_recorded = 0
        new_connections_count = 0

        with transaction.atomic():
            for target in target_profiles:
                if SocialSafetyPolicy.is_disconnected(selector_profile, target):
                    continue

                # 1. Record selection (idempotent get_or_create)
                _, created = MingleSelection.objects.get_or_create(
                    mingle=mingle,
                    selector=selector_profile,
                    target=target,
                )
                if created:
                    selections_recorded += 1

                # 2. Check for reciprocal interest (Did target already select selector?)
                has_reciprocal = MingleSelection.objects.filter(
                    mingle=mingle,
                    selector=target,
                    target=selector_profile,
                ).exists()

                if has_reciprocal:
                    profile_a, profile_b = _ordered_pair(selector_profile, target)

                    conn, conn_created = Connection.objects.get_or_create(
                        mingle=mingle,
                        profile_a=profile_a,
                        profile_b=profile_b,
                    )

                    if conn_created:
                        new_connections_count += 1
                        logger.info(
                            "Mutual match formed between %s and %s for Mingle %s",
                            selector_profile.display_name,
                            target.display_name,
                            mingle.title,
                        )
                        # Dispatch asynchronous celebration email notification
                        send_mutual_match_notification_task.delay(str(conn.id))

        return selections_recorded, new_connections_count


class FriendshipService:
    """Manages explicit member friend requests and accepted friend lists."""

    @classmethod
    def send_request(cls, from_profile: Profile, to_profile: Profile) -> FriendRequest:
        """Create a pending FriendRequest if not disconnected or already active."""
        if from_profile.id == to_profile.id:
            raise exceptions.ValidationError({'to_profile': 'You cannot send a friend request to yourself.'})
        if getattr(to_profile.user, 'account_status', 'active') != 'active':
            raise exceptions.ValidationError({'to_profile': 'Member is unavailable.'})
        if SocialSafetyPolicy.is_disconnected(from_profile, to_profile):
            raise exceptions.ValidationError({'to_profile': 'Unable to connect with this member.'})

        existing = FriendRequest.objects.filter(
            Q(sender=from_profile, receiver=to_profile)
            | Q(sender=to_profile, receiver=from_profile),
            status__in=['pending', 'accepted'],
        ).first()
        if existing:
            if existing.status == 'accepted':
                raise exceptions.ValidationError({'to_profile': 'You are already connected.'})
            if existing.sender_id == to_profile.id:
                existing.status = 'accepted'
                existing.save(update_fields=['status', 'updated_at'])
                return existing
            return existing

        return FriendRequest.objects.create(
            sender=from_profile,
            receiver=to_profile,
            status='pending',
        )

    @classmethod
    def respond_to_request(
        cls,
        recipient_profile: Profile,
        request_id: str,
        action: str,
    ) -> FriendRequest:
        """Accept or decline a pending FriendRequest."""
        req = FriendRequest.objects.select_related('sender', 'receiver').filter(
            id=request_id,
            receiver=recipient_profile,
            status='pending',
        ).first()
        if not req:
            raise exceptions.NotFound('Friend request not found.')

        if action not in ('accept', 'decline', 'reject'):
            raise exceptions.ValidationError({'action': "Action must be 'accept' or 'decline'."})

        req.status = 'accepted' if action == 'accept' else 'rejected'
        req.save(update_fields=['status', 'updated_at'])
        return req


class ConnectionSafetyService:
    """Manages silent disconnection and member safety reporting."""

    @classmethod
    def disconnect_connection(cls, actor_profile: Profile, connection_id: str) -> Connection:
        """Silently disconnect a Connection without alerting the other member."""
        with transaction.atomic():
            conn = (
                Connection.objects.select_for_update()
                .select_related('profile_a', 'profile_b')
                .filter(id=connection_id)
                .filter(Q(profile_a=actor_profile) | Q(profile_b=actor_profile))
                .first()
            )
            if not conn:
                raise exceptions.NotFound('Connection not found.')

            other_profile = conn.profile_b if conn.profile_a_id == actor_profile.id else conn.profile_a
            now = timezone.now()

            # Mark all Connections between this pair disconnected
            Connection.objects.filter(
                profile_a=conn.profile_a,
                profile_b=conn.profile_b,
            ).update(
                is_disconnected=True,
                disconnected_by=actor_profile,
                disconnected_at=now,
                share_future_bookings=False,
                updated_at=now,
            )

            # Remove any pending/accepted friend requests between the pair
            FriendRequest.objects.filter(
                Q(sender=actor_profile, receiver=other_profile)
                | Q(sender=other_profile, receiver=actor_profile),
                status__in=['pending', 'accepted'],
            ).delete()

            conn.refresh_from_db()
            return conn

    @classmethod
    def submit_safety_report(
        cls,
        reporter_profile: Profile,
        reported_profile: Profile,
        category: str,
        description: str,
        mingle: Optional[Mingle] = None,
        also_disconnect: bool = False,
    ) -> SafetyReport:
        """Create a SafetyReport and optionally silently disconnect existing Connections."""
        if reporter_profile.id == reported_profile.id:
            raise exceptions.ValidationError({'reported_profile': 'You cannot report yourself.'})

        with transaction.atomic():
            report = SafetyReport.objects.create(
                reporter=reporter_profile,
                reported_profile=reported_profile,
                mingle=mingle,
                reason=category,
                details=description,
            )
            if also_disconnect:
                a, b = _ordered_pair(reporter_profile, reported_profile)
                now = timezone.now()
                Connection.objects.filter(profile_a=a, profile_b=b).update(
                    is_disconnected=True,
                    disconnected_by=reporter_profile,
                    disconnected_at=now,
                    share_future_bookings=False,
                    updated_at=now,
                )
                FriendRequest.objects.filter(
                    Q(sender=reporter_profile, receiver=reported_profile)
                    | Q(sender=reported_profile, receiver=reporter_profile),
                    status__in=['pending', 'accepted'],
                ).delete()
            return report

