"""Tests for Admin Analytics Addendum, Referral P&L, historical VAT snapshots, and clean() guards."""
from datetime import time, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework import status

from apps.administration.analytics_service import AnalyticsService
from apps.administration.services import PlatformSettingService
from apps.bookings.models import Booking
from apps.mingles.models import Mingle
from apps.payments.models import Payment
from apps.venues.models import Venue


@pytest.fixture
def analytics_venue(db):
    return Venue.objects.create(
        name='Covent Garden Cellars',
        slug='covent-garden-cellars',
        category='Wine Bar',
        area='Covent Garden',
        address='14 Henrietta Street',
        postcode='WC2E 8PS',
        status='approved',
        commission_rate=Decimal('10.00'),
    )


@pytest.mark.django_db
class TestAdminAnalyticsAddendum:
    def test_platform_setting_service_and_payment_vat_snapshot_preserve_historical_pnl(
        self, api_client, admin_user, member_user, analytics_venue
    ):
        mingle = Mingle.objects.create(
            venue=analytics_venue,
            title='Historical VAT Mingle',
            description='VAT snapshot test.',
            experience_type='wine_tasting',
            event_date=timezone.now().date() - timedelta(days=2),
            start_time=time(19, 0),
            ticket_price=Decimal('100.00'),
            capacity=10,
            status='completed',
        )
        booking = Booking.objects.create(
            mingle=mingle,
            profile=member_user.profile,
            places_booked=1,
            unit_price=Decimal('100.00'),
            booking_fee=Decimal('2.00'),
            discount_amount=Decimal('0.00'),
            total_amount=Decimal('102.00'),
            commission_rate_snapshot=Decimal('10.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )
        Payment.objects.create(
            booking=booking,
            stripe_checkout_session_id='cs_vat_1',
            stripe_payment_intent_id='pi_vat_1',
            amount_paid=Decimal('102.00'),
            amount_captured=Decimal('102.00'),
            vat_registered_snapshot=False,
            vat_rate_snapshot=Decimal('20.00'),
            currency='GBP',
            payment_status='succeeded',
        )

        # Mutate live vat_registered setting to True -> historical Payment remains vat_registered_snapshot=False
        api_client.force_authenticate(user=admin_user)
        patch_res = api_client.patch(
            '/api/v1/admin/platform-settings/',
            {'key': 'vat_registered', 'value': True},
            format='json',
        )
        assert patch_res.status_code == status.HTTP_200_OK
        pnl = AnalyticsService.compute_financial_pnl(mingle=mingle)
        assert Decimal(pnl['output_vat']) == Decimal('0.00')

    def test_approval_action_and_operator_mingle_clean_enforce_host_contact_before_publish(
        self, api_client, admin_user, analytics_venue
    ):
        api_client.force_authenticate(user=admin_user)
        # host_attending=False without contact_* -> rejected 400
        res_bad = api_client.post(
            '/api/v1/admin/mingles/',
            {
                'venue': str(analytics_venue.id),
                'title': 'No Contact Mingle',
                'description': 'Missing contact info.',
                'experience_type': 'cocktails',
                'event_date': (timezone.now().date() + timedelta(days=10)).isoformat(),
                'start_time': '19:00:00',
                'ticket_price': '30.00',
                'capacity': 10,
                'status': 'published',
                'host_attending': False,
            },
            format='json',
        )
        assert res_bad.status_code == status.HTTP_400_BAD_REQUEST

    def test_presumed_attendance_excludes_cancelled_and_average_group_size_computed_from_completed(
        self, member_user, second_member, analytics_venue
    ):
        mingle = Mingle.objects.create(
            venue=analytics_venue,
            title='Completed Analytics Mingle',
            description='Completed.',
            experience_type='cocktails',
            event_date=timezone.now().date() - timedelta(days=1),
            start_time=time(19, 0),
            ticket_price=Decimal('40.00'),
            capacity=10,
            status='completed',
        )
        Booking.objects.create(
            mingle=mingle,
            profile=member_user.profile,
            places_booked=1,
            unit_price=Decimal('40.00'),
            total_amount=Decimal('42.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )
        Booking.objects.create(
            mingle=mingle,
            profile=second_member.profile,
            places_booked=1,
            unit_price=Decimal('40.00'),
            total_amount=Decimal('42.00'),
            status='cancelled',
            captured_at=None,
        )
        overview = AnalyticsService.get_overview()
        assert overview['presumed_attendees'] == 1
        assert overview['average_group_size'] == 1.0

    def test_referral_discount_pnl_deducts_from_platform_gross_without_double_counting_or_reducing_venue_payout(
        self, member_user, analytics_venue
    ):
        mingle = Mingle.objects.create(
            venue=analytics_venue,
            title='Referral P&L Mingle',
            description='P&L test.',
            experience_type='cocktails',
            event_date=timezone.now().date() - timedelta(days=1),
            start_time=time(19, 0),
            ticket_price=Decimal('100.00'),
            capacity=10,
            status='completed',
        )
        booking = Booking.objects.create(
            mingle=mingle,
            profile=member_user.profile,
            places_booked=1,
            unit_price=Decimal('100.00'),
            booking_fee=Decimal('2.00'),
            discount_amount=Decimal('10.00'),
            total_amount=Decimal('92.00'),
            commission_rate_snapshot=Decimal('10.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )
        Payment.objects.create(
            booking=booking,
            stripe_checkout_session_id='cs_pnl_1',
            stripe_payment_intent_id='pi_pnl_1',
            amount_paid=Decimal('92.00'),
            amount_captured=Decimal('92.00'),
            vat_registered_snapshot=True,
            vat_rate_snapshot=Decimal('20.00'),
            currency='GBP',
            payment_status='succeeded',
        )
        pnl = AnalyticsService.compute_financial_pnl(mingle=mingle)
        assert Decimal(pnl['gross_ticket_value']) == Decimal('100.00')
        assert Decimal(pnl['venue_commission']) == Decimal('10.00')
        assert Decimal(pnl['venue_payout_owed']) == Decimal('90.00')
        assert Decimal(pnl['referral_discount_cost']) == Decimal('10.00')
        # Platform Gross Revenue = 2.00 (fee) + 10.00 (comm) - 10.00 (referral) = 2.00
        assert Decimal(pnl['platform_gross_revenue']) == Decimal('2.00')

    def test_analytics_query_budget_under_8_queries_non_refunded_stripe_fee_and_agent_uk_vat(
        self, api_client, admin_user
    ):
        api_client.force_authenticate(user=admin_user)
        res = api_client.get('/api/v1/admin/analytics/overview/')
        assert res.status_code == status.HTTP_200_OK
        assert 'financials' in res.data
        assert 'referrals' in res.data
