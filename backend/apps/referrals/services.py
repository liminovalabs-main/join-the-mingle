"""Referral reward domain service for Project Mingler.

Handles post-mingle reward minting (10% for 1 new friend, 15% for 2+, 90-day
expiry), FEFO reservation/release/redemption on a referrer's single-seat ticket
price, and 30-day / 7-day expiry reminders.
"""
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
import logging
from typing import Dict, List, Optional, Tuple

from django.db import transaction
from django.utils import timezone

from apps.bookings.models import Booking
from apps.mingles.models import Mingle
from apps.referrals.models import ReferralReward
from apps.users.models import Profile

logger = logging.getLogger(__name__)


class ReferralService:
    """Service encapsulating referral reward lifecycle and FEFO redemption."""

    REWARD_EXPIRY_DAYS = 90

    @classmethod
    def mint_rewards_for_completed_mingle(cls, mingle: Mingle) -> List[ReferralReward]:
        """Mint referral rewards for qualifying new attendees on a completed mingle.

        A qualifying friend must:
        - Hold a settled, confirmed booking (`status='confirmed'`, `captured_at__isnull=False`)
          on `mingle`.
        - Have zero prior settled confirmed bookings on any other mingle, and not
          already have qualified a previous ReferralReward.
        - Have a referrer resolved with single-referrer precedence:
          `friend.referred_by` over `booking.parent_booking.profile`.
        """
        if not mingle.referral_earn_enabled:
            return []

        settled_bookings = (
            Booking.objects.filter(
                mingle=mingle,
                status='confirmed',
                captured_at__isnull=False,
                is_known_no_show=False,
                profile__isnull=False,
            )
            .select_related('profile', 'profile__user', 'profile__referred_by', 'profile__referred_by__user', 'parent_booking__profile', 'parent_booking__profile__user')
        )

        # Deduplicate per attendee profile within this mingle
        friends_by_referrer: Dict[str, Tuple[Profile, List[Profile]]] = {}
        seen_friend_ids = set()

        for booking in settled_bookings:
            friend = booking.profile
            if not friend or friend.id in seen_friend_ids:
                continue
            seen_friend_ids.add(friend.id)

            # Single-referrer precedence: signup/Google attribution > group booking host
            referrer = friend.referred_by
            if not referrer and booking.parent_booking and booking.parent_booking.profile:
                referrer = booking.parent_booking.profile

            if not referrer or referrer.id == friend.id:
                continue
            if getattr(referrer.user, 'account_status', 'active') != 'active':
                continue

            # New member check: zero prior settled confirmed bookings and not previously qualified
            has_prior_booking = (
                Booking.objects.filter(
                    profile=friend,
                    status='confirmed',
                    captured_at__isnull=False,
                )
                .exclude(mingle=mingle)
                .exists()
            )
            if has_prior_booking or friend.qualified_referral_rewards.exists():
                continue

            key = str(referrer.id)
            if key not in friends_by_referrer:
                friends_by_referrer[key] = (referrer, [])
            friends_by_referrer[key][1].append(friend)

        now = timezone.now()
        minted: List[ReferralReward] = []

        for referrer, qualifying_friends in friends_by_referrer.values():
            if not qualifying_friends:
                continue
            discount_percent = 15 if len(qualifying_friends) >= 2 else 10

            with transaction.atomic():
                if ReferralReward.objects.filter(referrer=referrer, source_mingle=mingle).exists():
                    continue
                reward = ReferralReward.objects.create(
                    referrer=referrer,
                    source_mingle=mingle,
                    discount_percent=discount_percent,
                    status='available',
                    earned_at=now,
                    expires_at=now + timedelta(days=cls.REWARD_EXPIRY_DAYS),
                )
                reward.qualifying_friends.set(qualifying_friends)
                minted.append(reward)

            cls._notify_reward_earned(reward)

        return minted

    @classmethod
    def reconcile_rewards_for_mingle(cls, mingle: Mingle) -> None:
        """Reconcile unredeemed ReferralRewards after an audited no-show correction."""
        if mingle.status != 'completed':
            return

        settled_friend_ids = set(
            Booking.objects.filter(
                mingle=mingle,
                status='confirmed',
                captured_at__isnull=False,
                is_known_no_show=False,
                profile__isnull=False,
            ).values_list('profile_id', flat=True)
        )

        for reward in ReferralReward.objects.filter(
            source_mingle=mingle,
            status='available',
        ).prefetch_related('qualifying_friends'):
            remaining = [f for f in reward.qualifying_friends.all() if f.id in settled_friend_ids]
            if not remaining:
                reward.status = 'cancelled'
                reward.save(update_fields=['status', 'updated_at'])
            else:
                new_pct = 15 if len(remaining) >= 2 else 10
                if reward.discount_percent != new_pct:
                    reward.discount_percent = new_pct
                    reward.save(update_fields=['discount_percent', 'updated_at'])
                reward.qualifying_friends.set(remaining)

        cls.mint_rewards_for_completed_mingle(mingle)

    @classmethod
    def reserve_best_reward(
        cls,
        profile: Profile,
        booking: Booking,
        unit_price: Decimal,
    ) -> Tuple[Optional[ReferralReward], Decimal]:
        """Lock and reserve the earliest-expiring `available` reward (FEFO).

        Applies discount strictly to 1 seat's `unit_price`.
        """
        if unit_price <= Decimal('0.00'):
            return None, Decimal('0.00')

        now = timezone.now()
        reward = (
            ReferralReward.objects.select_for_update()
            .filter(
                referrer=profile,
                status='available',
                expires_at__gt=now,
            )
            .order_by('expires_at', 'created_at')
            .first()
        )
        if not reward:
            return None, Decimal('0.00')

        discount_amount = (
            unit_price * Decimal(reward.discount_percent) / Decimal('100')
        ).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)

        reward.status = 'reserved'
        reward.reserved_booking = booking
        reward.save(update_fields=['status', 'reserved_booking', 'updated_at'])
        return reward, discount_amount

    @classmethod
    def release_reserved_reward(cls, booking: Booking) -> Optional[ReferralReward]:
        """Release a `reserved` reward back to `available` (or `expired` if past due)."""
        now = timezone.now()
        reward = (
            ReferralReward.objects.select_for_update()
            .filter(reserved_booking=booking, status='reserved')
            .first()
        )
        if not reward and booking.referral_reward_id:
            reward = (
                ReferralReward.objects.select_for_update()
                .filter(id=booking.referral_reward_id, status='reserved')
                .first()
            )
        if not reward:
            return None

        reward.status = 'expired' if reward.expires_at <= now else 'available'
        reward.reserved_booking = None
        reward.save(update_fields=['status', 'reserved_booking', 'updated_at'])
        return reward

    @classmethod
    def redeem_reserved_reward(cls, booking: Booking) -> Optional[ReferralReward]:
        """Mark a `reserved` reward as `redeemed` upon payment settlement."""
        now = timezone.now()
        reward = (
            ReferralReward.objects.select_for_update()
            .filter(reserved_booking=booking, status='reserved')
            .first()
        )
        if not reward and booking.referral_reward_id:
            reward = (
                ReferralReward.objects.select_for_update()
                .filter(id=booking.referral_reward_id, status='reserved')
                .first()
            )
        if not reward:
            return None

        reward.status = 'redeemed'
        reward.redeemed_at = now
        reward.save(update_fields=['status', 'redeemed_at', 'updated_at'])
        return reward

    @classmethod
    def process_expiries_and_reminders(cls) -> Dict[str, int]:
        """Expire overdue `available` rewards and send 30-day / 7-day reminder emails."""
        now = timezone.now()
        expired_count = ReferralReward.objects.filter(
            status='available',
            expires_at__lte=now,
        ).update(status='expired', updated_at=now)

        window_7d = now + timedelta(days=7)
        window_30d = now + timedelta(days=30)

        sent_7d = 0
        for reward in ReferralReward.objects.select_related('referrer', 'referrer__user', 'source_mingle').filter(
            status='available',
            expires_at__gt=now,
            expires_at__lte=window_7d,
            reminder_7d_sent_at__isnull=True,
        ):
            cls._notify_reward_expiring(reward, days_remaining=7)
            reward.reminder_7d_sent_at = now
            reward.save(update_fields=['reminder_7d_sent_at', 'updated_at'])
            sent_7d += 1

        sent_30d = 0
        for reward in ReferralReward.objects.select_related('referrer', 'referrer__user', 'source_mingle').filter(
            status='available',
            expires_at__gt=window_7d,
            expires_at__lte=window_30d,
            reminder_30d_sent_at__isnull=True,
        ):
            cls._notify_reward_expiring(reward, days_remaining=30)
            reward.reminder_30d_sent_at = now
            reward.save(update_fields=['reminder_30d_sent_at', 'updated_at'])
            sent_30d += 1

        return {
            'expired_count': expired_count,
            'reminder_30d_sent': sent_30d,
            'reminder_7d_sent': sent_7d,
        }

    @staticmethod
    def _notify_reward_earned(reward: ReferralReward) -> None:
        try:
            from apps.notifications.services import NotificationService
            NotificationService.send_referral_earned(reward)
        except Exception as exc:
            logger.warning('Failed to notify referral_earned for %s: %s', reward.id, exc)

    @staticmethod
    def _notify_reward_expiring(reward: ReferralReward, days_remaining: int) -> None:
        try:
            from apps.notifications.services import NotificationService
            NotificationService.send_referral_expiring(reward, days_remaining=days_remaining)
        except Exception as exc:
            logger.warning('Failed to notify referral_expiring for %s: %s', reward.id, exc)
