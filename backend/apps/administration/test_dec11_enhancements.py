"""Tests for Dec 11 client meeting & Dec 8–14 email enhancements."""
from datetime import date, time, timedelta
from decimal import Decimal
import pytest
from django.utils import timezone
from rest_framework import exceptions
from rest_framework.test import APIClient

from apps.administration.analytics_service import AnalyticsService
from apps.administration.services import PlatformSettingService
from apps.bookings.models import Booking
from apps.bookings.services import BookingService, GroupBookingService
from apps.mingles.models import ExperienceCategory, Mingle
from apps.payments.models import Payment
from apps.users.models import Profile, User
from apps.users.verification_services import TwilioSMSService
from apps.venues.models import Venue


@pytest.mark.django_db
class TestDec11Enhancements:
    def _make_admin(self):
        return User.objects.create_user(
            email='admin-dec11@mingler.co.uk',
            password='Password123!',
            role='admin',
            is_staff=True,
        )

    def _make_member(self, email='member-dec11@example.com', verified=False):
        user = User.objects.create_user(
            email=email,
            password='Password123!',
            role='member',
        )
        profile, _ = Profile.objects.get_or_create(user=user, defaults={'display_name': 'Alex'})
        profile.display_name = 'Alex'
        profile.date_of_birth = date(1995, 5, 15)
        profile.mobile_number = '+447700900111'
        profile.mobile_verified_at = timezone.now()
        if verified:
            profile.identity_status = 'verified'
            profile.is_age_verified = True
            profile.identity_verified_at = timezone.now()
        profile.save()
        return user, profile

    def _make_venue(self, area='Battersea Power Station'):
        return Venue.objects.create(
            name='Bon Bon Pottery',
            slug='bon-bon-pottery-dec11',
            category='Arts & Culture',
            area=area,
            address='Circus Road West',
            postcode='SW11 8AH',
            description='Welcoming riverside ceramics studio.',
            status='approved',
            commission_rate=Decimal('15.00'),
        )

    def test_public_platform_config_and_custom_category_sync(self):
        admin = self._make_admin()
        self._make_venue(area='Battersea Power Station')
        client = APIClient()

        res = client.get('/api/v1/core/platform-config/')
        assert res.status_code == 200
        assert res.data['require_identity_verification'] is False
        assert 'Battersea Power Station' in res.data['areas']
        assert any(c['slug'] == 'cultural' for c in res.data['categories'])

        # Admin creates a brand-new custom category
        client.force_authenticate(user=admin)
        cat_res = client.post('/api/v1/admin/categories/', {'label': 'Pottery & Ceramics'}, format='json')
        assert cat_res.status_code == 201
        assert cat_res.data['category']['slug'] == 'pottery_ceramics'

        # Verify public platform-config immediately serves the new category
        client.force_authenticate(user=None)
        res2 = client.get('/api/v1/core/platform-config/')
        assert any(c['slug'] == 'pottery_ceramics' for c in res2.data['categories'])

    def test_toggleable_stripe_identity_gate(self):
        admin = self._make_admin()
        _, unverified_profile = self._make_member(verified=False)

        # Default OFF: unverified member passes verification gate
        PlatformSettingService.set_setting('require_identity_verification', False, admin)
        GroupBookingService._ensure_member_verified(unverified_profile)

        # Toggle ON: unverified member is blocked
        PlatformSettingService.set_setting('require_identity_verification', True, admin)
        with pytest.raises(exceptions.ValidationError) as exc:
            GroupBookingService._ensure_member_verified(unverified_profile)
        assert 'identity_status' in exc.value.detail

    def test_curated_custom_margin_and_split_stripe_pnl(self):
        admin = self._make_admin()
        venue = self._make_venue()
        _, verified_profile = self._make_member(verified=True)

        # Create curated Mingle with fixed £8.00 platform margin per ticket
        mingle = Mingle.objects.create(
            venue=venue,
            title='Curated Fixed Margin Supper',
            description='Intimate dinner',
            experience_type='dinner',
            event_date=date.today() + timedelta(days=10),
            start_time=time(19, 0),
            duration_minutes=120,
            ticket_price=Decimal('40.00'),
            capacity=10,
            status='published',
            is_curated=True,
            curated_margin_type='fixed',
            curated_margin_value=Decimal('8.00'),
            booking_fee_enabled=True,
            host_attending=True,
            host_user=admin,
        )

        booking = BookingService.create_booking(verified_profile, mingle.id, places_booked=2)
        assert booking.commission_amount_snapshot == Decimal('16.00')
        assert booking.commission_rate_snapshot == Decimal('20.00')

        # Mark booking confirmed & captured + Payment succeeded
        booking.status = 'confirmed'
        booking.captured_at = timezone.now()
        booking.save()
        Payment.objects.create(
            booking=booking,
            stripe_checkout_session_id='cs_test_dec11_pnl',
            stripe_payment_intent_id='pi_test_dec11_pnl',
            amount_paid=Decimal('84.00'),
            amount_captured=Decimal('84.00'),
            payment_status='succeeded',
            vat_registered_snapshot=False,
        )

        PlatformSettingService.set_setting('stripe_identity_unit_fee', '1.50', admin)
        pnl = AnalyticsService.compute_financial_pnl(days='30')
        assert pnl['venue_commission'] == '16.00'
        assert pnl['stripe_identity_checks_count'] == 1
        assert pnl['stripe_identity_fees'] == '1.50'
        assert Decimal(pnl['stripe_processing_fees']) > Decimal('0.00')
        assert Decimal(pnl['stripe_fees']) == (
            Decimal(pnl['stripe_processing_fees']) + Decimal(pnl['stripe_identity_fees'])
        )
        step_names = [s['step'] for s in pnl['waterfall_steps']]
        assert 'Stripe Checkout Fees' in step_names
        assert 'Stripe Identity Fees' in step_names

    def test_admin_mingle_inherits_venue_image_when_not_uploaded(self):
        admin = self._make_admin()
        venue = self._make_venue()
        venue.hero_image = 'venues/bonbon-cover.jpg'
        venue.save(update_fields=['hero_image'])

        client = APIClient()
        client.force_authenticate(user=admin)
        res = client.post(
            '/api/v1/admin/mingles/',
            {
                'title': 'Pottery & Wine Night',
                'venue': str(venue.id),
                'experience_type': 'cultural',
                'event_date': (date.today() + timedelta(days=12)).isoformat(),
                'start_time': '19:00:00',
                'duration_minutes': 120,
                'ticket_price': '32.00',
                'capacity': 10,
                'age_min': 25,
                'age_max': 45,
                'status': 'published',
                'host_attending': True,
                'contact_email': 'hello@mingler.co.uk',
                'contact_phone': '+447700900123',
                'inherit_venue_image': True,
            },
            format='json',
        )
        assert res.status_code == 201
        created = Mingle.objects.get(id=res.data['mingle']['id'])
        assert str(created.hero_image) == 'venues/bonbon-cover.jpg'

    def test_international_mobile_country_codes_allowed(self):
        assert TwilioSMSService.normalize_and_validate_number('+44 7700 900123') == '+447700900123'
        assert TwilioSMSService.normalize_and_validate_number('+1 415 555 0199') == '+14155550199'
        assert TwilioSMSService.normalize_and_validate_number('+33 6 12 34 56 78') == '+33612345678'
        assert TwilioSMSService.normalize_and_validate_number('+61 412 345 678') == '+61412345678'
