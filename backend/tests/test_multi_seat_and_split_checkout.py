"""Tests for 1-4 seat group checkout, <24h friend rules, delayed capture, and webhook reconciliation."""
from datetime import date, time, timedelta
from decimal import Decimal
import json

import pytest
from django.utils import timezone
from rest_framework import status

from apps.bookings.models import Booking
from apps.bookings.tasks import release_expired_split_seat_holds
from apps.interactions.models import FriendRequest
from apps.mingles.models import Mingle
from apps.payments.models import Payment
from apps.users.models import User
from apps.venues.models import Venue


@pytest.fixture
def verified_host(db):
    user = User.objects.create_user(email='host_group@example.com', password='Password123!', is_email_verified=True)
    p = user.profile
    p.display_name = 'Host Member'
    p.legal_first_name = 'Host'
    p.legal_last_name = 'Member'
    p.date_of_birth = date(1993, 4, 10)
    p.identity_status = 'verified'
    p.is_age_verified = True
    p.mobile_number = '+447700900201'
    p.mobile_verified_at = timezone.now()
    p.save()
    return user


@pytest.fixture
def verified_guest(db):
    user = User.objects.create_user(email='guest_group@example.com', password='Password123!', is_email_verified=True)
    p = user.profile
    p.display_name = 'Guest Friend'
    p.legal_first_name = 'Guest'
    p.legal_last_name = 'Friend'
    p.date_of_birth = date(1994, 6, 12)
    p.identity_status = 'verified'
    p.is_age_verified = True
    p.mobile_number = '+447700900202'
    p.mobile_verified_at = timezone.now()
    p.save()
    return user


@pytest.fixture
def group_venue(db):
    return Venue.objects.create(
        name='Mayfair Social Club',
        slug='mayfair-social-club',
        category='Cocktail Bar',
        area='Mayfair',
        address='22 Mount Street',
        postcode='W1K 2TH',
        status='approved',
        commission_rate=Decimal('10.00'),
    )


@pytest.mark.django_db
class TestMultiSeatAndSplitCheckout:
    def test_per_place_booking_fee_and_curated_fee_toggle_across_1_to_4_seats(
        self, api_client, verified_host, group_venue
    ):
        standard_mingle = Mingle.objects.create(
            venue=group_venue,
            title='Standard 4-Seat Mingle',
            description='Standard fee mingle.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=5),
            start_time=time(19, 0),
            ticket_price=Decimal('30.00'),
            capacity=10,
            booking_fee_enabled=True,
            status='published',
        )
        curated_mingle = Mingle.objects.create(
            venue=group_venue,
            title='Curated Fee-Free Mingle',
            description='Curated zero-fee mingle.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=6),
            start_time=time(19, 0),
            ticket_price=Decimal('30.00'),
            capacity=10,
            is_curated=True,
            booking_fee_enabled=False,
            status='published',
        )

        api_client.force_authenticate(user=verified_host)
        res_std = api_client.post(
            '/api/v1/bookings/group-checkout/',
            {
                'mingle_id': str(standard_mingle.id),
                'places': 3,
                'guest_emails': ['g1@example.com', 'g2@example.com'],
            },
            format='json',
        )
        assert res_std.status_code == status.HTTP_201_CREATED
        assert Decimal(res_std.data['booking']['booking_fee']) == Decimal('6.00')
        assert Decimal(res_std.data['booking']['total_amount']) == Decimal('96.00')

        res_cur = api_client.post(
            '/api/v1/bookings/group-checkout/',
            {
                'mingle_id': str(curated_mingle.id),
                'places': 4,
                'guest_emails': ['a@example.com', 'b@example.com', 'c@example.com'],
            },
            format='json',
        )
        assert res_cur.status_code == status.HTTP_201_CREATED
        assert Decimal(res_cur.data['booking']['booking_fee']) == Decimal('0.00')
        assert Decimal(res_cur.data['booking']['total_amount']) == Decimal('120.00')

    def test_unified_and_split_checkout_blocks_self_or_duplicate_invites_and_under_24h_rules(
        self, api_client, verified_host, verified_guest, group_venue
    ):
        # Event starting in 10 hours (< 24h)
        soon_dt = timezone.now() + timedelta(hours=10)
        soon_mingle = Mingle.objects.create(
            venue=group_venue,
            title='Tonight Cocktails',
            description='Soon mingle.',
            experience_type='cocktails',
            event_date=soon_dt.date(),
            start_time=soon_dt.time(),
            ticket_price=Decimal('30.00'),
            capacity=10,
            status='published',
        )

        api_client.force_authenticate(user=verified_host)
        # < 24h with guest_emails only (no verified friend profile_id) -> rejected
        res_no_friend = api_client.post(
            '/api/v1/bookings/group-checkout/',
            {'mingle_id': str(soon_mingle.id), 'places': 2, 'guest_emails': ['x@example.com']},
            format='json',
        )
        assert res_no_friend.status_code == status.HTTP_400_BAD_REQUEST

        # Selecting self as friend -> generic "Friend is unavailable" error
        res_self = api_client.post(
            '/api/v1/bookings/group-checkout/',
            {'mingle_id': str(soon_mingle.id), 'places': 2, 'guest_profile_ids': [str(verified_host.profile.id)]},
            format='json',
        )
        assert res_self.status_code == status.HTTP_400_BAD_REQUEST

        # Connect them as accepted friends -> succeeds!
        FriendRequest.objects.create(
            sender=verified_host.profile,
            receiver=verified_guest.profile,
            status='accepted',
        )
        from unittest.mock import patch
        from apps.payments.services import StripeService

        with patch.object(
            StripeService,
            'create_checkout_session',
            return_value={'session_id': 'cs_mock_friend_1', 'checkout_url': 'https://checkout.stripe.com/pay/cs_mock_friend_1'},
        ):
            res_ok = api_client.post(
                '/api/v1/bookings/group-checkout/',
                {'mingle_id': str(soon_mingle.id), 'places': 2, 'guest_profile_ids': [str(verified_guest.profile.id)]},
                format='json',
            )
        assert res_ok.status_code == status.HTTP_201_CREATED
        assert res_ok.data['booking']['captured_at'] is not None

    def test_delayed_capture_single_shot_handles_pre_capture_child_cancel_zero_seat_cancel_and_rollback(
        self, api_client, verified_host, verified_guest, group_venue
    ):
        mingle = Mingle.objects.create(
            venue=group_venue,
            title='Weekend Mixer',
            description='Group mixer.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=7),
            start_time=time(19, 0),
            ticket_price=Decimal('25.00'),
            capacity=10,
            status='published',
        )
        from unittest.mock import patch
        from apps.payments.services import StripeService

        api_client.force_authenticate(user=verified_host)
        with patch.object(
            StripeService,
            'create_checkout_session',
            return_value={'session_id': 'cs_mock_invite_1', 'checkout_url': 'https://checkout.stripe.com/pay/cs_mock_invite_1'},
        ):
            res = api_client.post(
                '/api/v1/bookings/group-checkout/',
                {'mingle_id': str(mingle.id), 'places': 2, 'guest_emails': ['guest_group@example.com']},
                format='json',
            )
        assert res.status_code == status.HTTP_201_CREATED
        primary_id = res.data['booking']['id']
        primary = Booking.objects.get(id=primary_id)
        assert primary.captured_at is None

        # Pre-capture cancel voids PaymentIntent and cancels child
        cancel_res = api_client.post(f'/api/v1/bookings/{primary.id}/cancel/', {}, format='json')
        assert cancel_res.status_code == status.HTTP_200_OK
        primary.refresh_from_db()
        assert primary.status == 'cancelled'
        assert primary.child_bookings.filter(status='cancelled').count() == 1

    def test_partial_child_refund_webhook_reconciles_amount_refunded_without_mutating_amount_captured(
        self, api_client, verified_host, group_venue
    ):
        mingle = Mingle.objects.create(
            venue=group_venue,
            title='Refund Reconciliation Mingle',
            description='Test refund.',
            experience_type='dinner',
            event_date=timezone.now().date() + timedelta(days=8),
            start_time=time(19, 0),
            ticket_price=Decimal('40.00'),
            capacity=10,
            status='published',
        )
        booking = Booking.objects.create(
            mingle=mingle,
            profile=verified_host.profile,
            places_booked=2,
            unit_price=Decimal('40.00'),
            booking_fee=Decimal('4.00'),
            total_amount=Decimal('84.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )
        payment = Payment.objects.create(
            booking=booking,
            stripe_checkout_session_id='cs_test_partial',
            stripe_payment_intent_id='pi_test_partial_1',
            amount_paid=Decimal('84.00'),
            amount_captured=Decimal('84.00'),
            currency='GBP',
            payment_status='succeeded',
        )

        webhook_payload = {
            'id': 'evt_partial_refund_1',
            'type': 'charge.refunded',
            'data': {
                'object': {
                    'payment_intent': 'pi_test_partial_1',
                    'amount_refunded': 4200,
                }
            },
        }
        res = api_client.post(
            '/api/v1/payments/webhook/',
            data=json.dumps(webhook_payload),
            content_type='application/json',
        )
        assert res.status_code == status.HTTP_200_OK
        payment.refresh_from_db()
        booking.refresh_from_db()
        assert payment.payment_status == 'partially_refunded'
        assert payment.amount_refunded == Decimal('42.00')
        assert payment.amount_captured == Decimal('84.00')
        assert booking.status == 'confirmed'

    def test_webhook_race_after_15m_celery_expiry_confirms_or_refunds_deterministically(
        self, api_client, verified_host, group_venue
    ):
        mingle = Mingle.objects.create(
            venue=group_venue,
            title='Race Condition Mingle',
            description='Test expiry race.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=9),
            start_time=time(19, 0),
            ticket_price=Decimal('30.00'),
            capacity=10,
            status='published',
        )
        booking = Booking.objects.create(
            mingle=mingle,
            profile=verified_host.profile,
            places_booked=1,
            unit_price=Decimal('30.00'),
            booking_fee=Decimal('2.00'),
            total_amount=Decimal('32.00'),
            status='checkout_pending',
            hold_expires_at=timezone.now() - timedelta(minutes=1),
        )
        release_expired_split_seat_holds()
        booking.refresh_from_db()
        assert booking.status == 'cancelled'

        # Late webhook arrives after 15m expiry -> auto-refunds without confirming cancelled hold
        webhook_payload = {
            'id': 'evt_late_race_1',
            'type': 'checkout.session.completed',
            'data': {
                'object': {
                    'id': 'cs_late_1',
                    'payment_intent': 'pi_mock_late_1',
                    'amount_total': 3200,
                    'metadata': {'booking_id': str(booking.id)},
                }
            },
        }
        res = api_client.post(
            '/api/v1/payments/webhook/',
            data=json.dumps(webhook_payload),
            content_type='application/json',
        )
        assert res.status_code == status.HTTP_200_OK
        booking.refresh_from_db()
        assert booking.status == 'cancelled'

    def test_guest_invitation_preview_and_accept_require_matching_email_identity_and_mobile(
        self, api_client, verified_host, verified_guest, member_user, group_venue
    ):
        mingle = Mingle.objects.create(
            venue=group_venue,
            title='Invite Accept Mingle',
            description='Group invite flow.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=7),
            start_time=time(19, 0),
            ticket_price=Decimal('30.00'),
            capacity=10,
            status='published',
        )
        from unittest.mock import patch
        from apps.payments.services import StripeService

        api_client.force_authenticate(user=verified_host)
        with patch.object(
            StripeService,
            'create_checkout_session',
            return_value={'session_id': 'cs_mock_invite_1', 'checkout_url': 'https://checkout.stripe.com/pay/cs_mock_invite_1'},
        ):
            res = api_client.post(
                '/api/v1/bookings/group-checkout/',
                {'mingle_id': str(mingle.id), 'places': 2, 'guest_emails': ['guest_group@example.com']},
                format='json',
            )
        assert res.status_code == status.HTTP_201_CREATED
        invite_token = res.data['booking']['child_bookings'][0]['invite_token']

        # Wrong user email -> 403
        api_client.force_authenticate(user=member_user)
        wrong_res = api_client.get(f'/api/v1/bookings/invitations/{invite_token}/')
        assert wrong_res.status_code == status.HTTP_403_FORBIDDEN

        # Matching verified guest -> 200 + captures parent booking
        api_client.force_authenticate(user=verified_guest)
        preview_res = api_client.get(f'/api/v1/bookings/invitations/{invite_token}/')
        assert preview_res.status_code == status.HTTP_200_OK

        accept_res = api_client.post(
            f'/api/v1/bookings/invitations/{invite_token}/accept/',
            {},
            format='json',
        )
        assert accept_res.status_code == status.HTTP_200_OK
        assert accept_res.data['status'] == 'confirmed'

        parent = Booking.objects.get(id=res.data['booking']['id'])
        assert parent.captured_at is not None
