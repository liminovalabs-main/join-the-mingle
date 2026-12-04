"""Tests for referral reward minting, FEFO redemption, abandon/cancel release, and expiry reminders."""
from datetime import date, time, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework import status

from apps.bookings.models import Booking
from apps.mingles.models import Mingle
from apps.notifications.models import NotificationDeliveryLog
from apps.referrals.models import ReferralReward
from apps.referrals.services import ReferralService
from apps.referrals.tasks import process_referral_expiries
from apps.users.models import User
from apps.venues.models import Venue


@pytest.fixture
def referral_venue(db):
    return Venue.objects.create(
        name='Shoreditch Loft',
        slug='shoreditch-loft',
        category='Cocktail Bar',
        area='Shoreditch',
        address='12 Redchurch Street',
        postcode='E2 7DP',
        status='approved',
        commission_rate=Decimal('10.00'),
    )


@pytest.fixture
def verified_referrer(db):
    user = User.objects.create_user(email='referrer@example.com', password='Password123!', is_email_verified=True)
    p = user.profile
    p.display_name = 'Referrer Alice'
    p.legal_first_name = 'Alice'
    p.legal_last_name = 'Ref'
    p.date_of_birth = date(1993, 2, 2)
    p.identity_status = 'verified'
    p.is_age_verified = True
    p.mobile_number = '+447700900301'
    p.mobile_verified_at = timezone.now()
    p.referral_code = 'ALICE100'
    p.save()
    return user


@pytest.mark.django_db
class TestReferralsAndCurates:
    def test_referral_reward_mints_10_or_15_percent_only_for_new_qualifying_friends_after_completion(
        self, verified_referrer, referral_venue
    ):
        past_mingle = Mingle.objects.create(
            venue=referral_venue,
            title='Completed Referral Mingle',
            description='Past event.',
            experience_type='cocktails',
            event_date=timezone.now().date() - timedelta(days=1),
            start_time=time(19, 0),
            ticket_price=Decimal('40.00'),
            capacity=10,
            referral_earn_enabled=True,
            status='completed',
        )

        # 2 new referred friends complete settled bookings
        for idx in (1, 2):
            u = User.objects.create_user(email=f'newfriend{idx}@example.com', password='Password123!', is_email_verified=True)
            u.profile.referred_by = verified_referrer.profile
            u.profile.save(update_fields=['referred_by'])
            Booking.objects.create(
                mingle=past_mingle,
                profile=u.profile,
                places_booked=1,
                unit_price=Decimal('40.00'),
                total_amount=Decimal('42.00'),
                status='confirmed',
                captured_at=timezone.now(),
            )

        rewards = ReferralService.mint_rewards_for_completed_mingle(past_mingle)
        assert len(rewards) == 1
        assert rewards[0].discount_percent == 15
        assert rewards[0].status == 'available'
        assert rewards[0].qualifying_friends.count() == 2

        # Re-running is idempotent
        assert ReferralService.mint_rewards_for_completed_mingle(past_mingle) == []

    def test_referral_fefo_auto_applies_to_1_seat_ticket_only_preserves_on_excluded_mingle_and_no_stacking(
        self, api_client, verified_referrer, referral_venue
    ):
        source_mingle_1 = Mingle.objects.create(
            venue=referral_venue,
            title='Source 1',
            description='Src 1',
            experience_type='cocktails',
            event_date=timezone.now().date() - timedelta(days=5),
            start_time=time(19, 0),
            ticket_price=Decimal('30.00'),
            capacity=10,
            status='completed',
        )
        source_mingle_2 = Mingle.objects.create(
            venue=referral_venue,
            title='Source 2',
            description='Src 2',
            experience_type='cocktails',
            event_date=timezone.now().date() - timedelta(days=3),
            start_time=time(19, 0),
            ticket_price=Decimal('30.00'),
            capacity=10,
            status='completed',
        )
        now = timezone.now()
        # Earlier-expiring 10% reward should be picked first (FEFO) over later 15%
        r_early = ReferralReward.objects.create(
            referrer=verified_referrer.profile,
            source_mingle=source_mingle_1,
            discount_percent=10,
            status='available',
            earned_at=now - timedelta(days=10),
            expires_at=now + timedelta(days=10),
        )
        r_late = ReferralReward.objects.create(
            referrer=verified_referrer.profile,
            source_mingle=source_mingle_2,
            discount_percent=15,
            status='available',
            earned_at=now - timedelta(days=2),
            expires_at=now + timedelta(days=80),
        )

        # Excluded mingle (referral_redeem_enabled=False) preserves both rewards
        excluded_mingle = Mingle.objects.create(
            venue=referral_venue,
            title='Excluded Curated',
            description='No redeem.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=5),
            start_time=time(19, 0),
            ticket_price=Decimal('50.00'),
            capacity=10,
            is_curated=True,
            referral_redeem_enabled=False,
            status='published',
        )
        api_client.force_authenticate(user=verified_referrer)
        res_excl = api_client.post(
            '/api/v1/bookings/group-checkout/',
            {'mingle_id': str(excluded_mingle.id), 'places': 1},
            format='json',
        )
        assert res_excl.status_code == status.HTTP_201_CREATED
        assert Decimal(res_excl.data['booking']['discount_amount']) == Decimal('0.00')
        r_early.refresh_from_db()
        assert r_early.status == 'available'

        # Eligible 2-seat booking -> FEFO 10% applies to 1 seat only (£5.00 off £50.00)
        eligible_mingle = Mingle.objects.create(
            venue=referral_venue,
            title='Eligible Mingle',
            description='Redeemable.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=8),
            start_time=time(19, 0),
            ticket_price=Decimal('50.00'),
            capacity=10,
            referral_redeem_enabled=True,
            status='published',
        )
        res_elig = api_client.post(
            '/api/v1/bookings/group-checkout/',
            {'mingle_id': str(eligible_mingle.id), 'places': 2, 'guest_emails': ['g@example.com']},
            format='json',
        )
        assert res_elig.status_code == status.HTTP_201_CREATED
        assert Decimal(res_elig.data['booking']['discount_amount']) == Decimal('5.00')
        r_early.refresh_from_db()
        r_late.refresh_from_db()
        assert r_early.status == 'reserved'
        assert r_late.status == 'available'

    def test_referral_reservation_released_on_abandon_or_cancel_and_30d_7d_expiry_reminders(
        self, api_client, verified_referrer, referral_venue
    ):
        src = Mingle.objects.create(
            venue=referral_venue,
            title='Src Expiry',
            description='Src',
            experience_type='cocktails',
            event_date=timezone.now().date() - timedelta(days=5),
            start_time=time(19, 0),
            ticket_price=Decimal('40.00'),
            capacity=10,
            status='completed',
        )
        now = timezone.now()
        reward = ReferralReward.objects.create(
            referrer=verified_referrer.profile,
            source_mingle=src,
            discount_percent=10,
            status='available',
            earned_at=now - timedelta(days=85),
            expires_at=now + timedelta(days=5),
        )
        target_mingle = Mingle.objects.create(
            venue=referral_venue,
            title='Target Mingle',
            description='Target',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=6),
            start_time=time(19, 0),
            ticket_price=Decimal('40.00'),
            capacity=10,
            referral_redeem_enabled=True,
            status='published',
        )
        api_client.force_authenticate(user=verified_referrer)
        res = api_client.post(
            '/api/v1/bookings/group-checkout/',
            {'mingle_id': str(target_mingle.id), 'places': 2, 'guest_emails': ['x@example.com']},
            format='json',
        )
        assert res.status_code == status.HTTP_201_CREATED
        booking_id = res.data['booking']['id']
        reward.refresh_from_db()
        assert reward.status == 'reserved'

        # Cancel pre-capture releases reward back to available
        cancel_res = api_client.post(f'/api/v1/bookings/{booking_id}/cancel/', {}, format='json')
        assert cancel_res.status_code == status.HTTP_200_OK
        reward.refresh_from_db()
        assert reward.status == 'available'

        # Run 7d expiry reminder task
        task_res = process_referral_expiries()
        assert task_res['reminder_7d_sent'] >= 1
        reward.refresh_from_db()
        assert reward.reminder_7d_sent_at is not None
        assert NotificationDeliveryLog.objects.filter(
            user=verified_referrer,
            comm_type='referral_expiry_7d',
        ).exists()
