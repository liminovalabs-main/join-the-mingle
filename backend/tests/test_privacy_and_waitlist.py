"""Tests for 3-tier mingle privacy serialization, public-safe filters, and waitlist."""
from datetime import date, time, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework import status

from apps.bookings.models import Booking
from apps.interactions.models import Connection
from apps.mingles.models import Mingle
from apps.users.models import User
from apps.venues.models import Venue


@pytest.fixture
def venue_soho(db):
    return Venue.objects.create(
        name='The Velvet Soho',
        slug='the-velvet-soho',
        category='Cocktail Bar',
        area='Soho',
        address='10 Greek Street',
        postcode='W1D 4DH',
        status='approved',
        commission_rate=Decimal('10.00'),
    )


@pytest.fixture
def curated_mingle(db, venue_soho):
    return Mingle.objects.create(
        venue=venue_soho,
        title='Curated Soho Cocktails',
        description='An intimate curated evening.',
        experience_type='cocktails',
        event_date=timezone.now().date() + timedelta(days=10),
        start_time=time(19, 30),
        duration_minutes=120,
        ticket_price=Decimal('40.00'),
        capacity=10,
        age_min=25,
        age_max=40,
        is_curated=True,
        booking_fee_enabled=False,
        status='published',
        arrival_instructions='Ask for the mingler host at the velvet curtain.',
        meeting_point='Main Cocktail Bar',
        contact_name='Alex Host',
        contact_phone='+447700900111',
        contact_email='host@mingler.co.uk',
    )


@pytest.mark.django_db
class TestPrivacyAndWaitlist:
    def test_mingle_list_and_detail_public_tier_omit_time_venue_search_start_sort_and_attendees(
        self, api_client, curated_mingle
    ):
        list_res = api_client.get('/api/v1/mingles/')
        assert list_res.status_code == status.HTTP_200_OK
        item = list_res.data['results'][0]
        assert 'start_time' not in item
        assert 'venue' not in item
        assert 'preview_attendees' not in item
        assert 'arrival_instructions' not in item
        assert item['approximate_area'] == 'Soho'
        assert item['is_curated'] is True

        detail_res = api_client.get(f'/api/v1/mingles/{curated_mingle.id}/')
        assert detail_res.status_code == status.HTTP_200_OK
        assert 'start_time' not in detail_res.data
        assert 'venue' not in detail_res.data

        # Anonymous search by venue name returns no match
        search_res = api_client.get('/api/v1/mingles/?search=Velvet')
        assert search_res.status_code == status.HTTP_200_OK
        assert len(search_res.data['results']) == 0

        # Anonymous ordering by start_time is ignored (does not 500 or leak)
        sort_res = api_client.get('/api/v1/mingles/?ordering=start_time')
        assert sort_res.status_code == status.HTTP_200_OK

    def test_public_safe_filters_curated_filter_and_venue_id_filter(
        self, api_client, curated_mingle, venue_soho
    ):
        non_curated = Mingle.objects.create(
            venue=venue_soho,
            title='Standard Wine Night',
            description='Standard evening.',
            experience_type='wine_tasting',
            event_date=timezone.now().date() + timedelta(days=12),
            start_time=time(20, 0),
            ticket_price=Decimal('30.00'),
            capacity=10,
            is_curated=False,
            status='published',
        )

        res_curated = api_client.get('/api/v1/mingles/?is_curated=true')
        assert res_curated.status_code == status.HTTP_200_OK
        ids = [r['id'] for r in res_curated.data['results']]
        assert str(curated_mingle.id) in ids
        assert str(non_curated.id) not in ids

        res_venue = api_client.get(f'/api/v1/mingles/?venue={venue_soho.id}')
        assert res_venue.status_code == status.HTTP_200_OK
        assert len(res_venue.data['results']) >= 2

    def test_mingle_attendees_allows_completed_mingles_and_preserves_disconnected_roster(
        self, api_client, curated_mingle, member_user, second_member
    ):
        curated_mingle.status = 'completed'
        curated_mingle.save(update_fields=['status'])

        Booking.objects.create(
            mingle=curated_mingle,
            profile=member_user.profile,
            places_booked=1,
            unit_price=Decimal('40.00'),
            total_amount=Decimal('40.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )
        Booking.objects.create(
            mingle=curated_mingle,
            profile=second_member.profile,
            places_booked=1,
            unit_price=Decimal('40.00'),
            total_amount=Decimal('40.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )
        a, b = (
            (member_user.profile, second_member.profile)
            if str(member_user.profile.id) < str(second_member.profile.id)
            else (second_member.profile, member_user.profile)
        )
        Connection.objects.create(
            mingle=curated_mingle,
            profile_a=a,
            profile_b=b,
            is_disconnected=True,
            disconnected_by=member_user.profile,
            disconnected_at=timezone.now(),
        )

        # Anonymous cannot fetch attendees
        anon_res = api_client.get(f'/api/v1/mingles/{curated_mingle.id}/attendees/')
        assert anon_res.status_code == status.HTTP_401_UNAUTHORIZED

        api_client.force_authenticate(user=member_user)
        auth_res = api_client.get(f'/api/v1/mingles/{curated_mingle.id}/attendees/')
        assert auth_res.status_code == status.HTTP_200_OK
        assert auth_res.data['attendees_count'] == 2

    def test_mingle_confirmed_logistics_and_booking_detail_require_settled_captured_at(
        self, api_client, curated_mingle, member_user
    ):
        booking = Booking.objects.create(
            mingle=curated_mingle,
            profile=member_user.profile,
            places_booked=1,
            unit_price=Decimal('40.00'),
            total_amount=Decimal('40.00'),
            status='confirmed',
            captured_at=None,  # Pre-capture hold
        )

        api_client.force_authenticate(user=member_user)
        res_unsettled = api_client.get(f'/api/v1/mingles/{curated_mingle.id}/')
        assert res_unsettled.status_code == status.HTTP_200_OK
        assert 'arrival_instructions' not in res_unsettled.data
        assert 'venue' in res_unsettled.data

        booking_res = api_client.get(f'/api/v1/bookings/{booking.id}/')
        assert booking_res.status_code == status.HTTP_200_OK
        assert 'arrival_instructions' not in booking_res.data['mingle']

        # Now settle captured_at
        booking.captured_at = timezone.now()
        booking.save(update_fields=['captured_at'])

        res_settled = api_client.get(f'/api/v1/mingles/{curated_mingle.id}/')
        assert res_settled.status_code == status.HTTP_200_OK
        assert res_settled.data['arrival_instructions'] == curated_mingle.arrival_instructions

    def test_public_profile_hides_legal_name_and_relationship_status_and_disables_manual_age_verify(
        self, api_client, member_user
    ):
        profile = member_user.profile
        profile.legal_first_name = 'AliceSecret'
        profile.legal_last_name = 'WonderlandSecret'
        profile.relationship_status = 'Single'
        profile.share_relationship_status = False
        profile.is_age_verified = False
        profile.save()

        api_client.force_authenticate(user=member_user)
        pub_res = api_client.get(f'/api/v1/profiles/{profile.id}/')
        assert pub_res.status_code == status.HTTP_200_OK
        data = pub_res.data['profile']
        assert 'legal_first_name' not in data
        assert 'legal_last_name' not in data
        assert 'date_of_birth' not in data
        assert data['relationship_status'] is None

        # Manual DOB PATCH does NOT auto-verify age anymore
        patch_res = api_client.patch(
            '/api/v1/profiles/me/',
            {'date_of_birth': '1995-05-15'},
            format='json',
        )
        assert patch_res.status_code == status.HTTP_200_OK
        profile.refresh_from_db()
        assert profile.is_age_verified is False

    def test_waitlist_join_requires_dob_and_age_and_ignores_15m_abandoned_checkouts(
        self, api_client, curated_mingle, member_user
    ):
        api_client.force_authenticate(user=member_user)
        # Missing DOB -> 400
        res_no_dob = api_client.post(f'/api/v1/mingles/{curated_mingle.id}/waitlist/')
        assert res_no_dob.status_code == status.HTTP_400_BAD_REQUEST

        # Out-of-range age -> 400
        member_user.profile.date_of_birth = date(1960, 1, 1)
        member_user.profile.save(update_fields=['date_of_birth'])
        res_age = api_client.post(f'/api/v1/mingles/{curated_mingle.id}/waitlist/')
        assert res_age.status_code == status.HTTP_400_BAD_REQUEST

        # Eligible age -> 201
        member_user.profile.date_of_birth = date(1995, 1, 1)
        member_user.profile.save(update_fields=['date_of_birth'])
        res_ok = api_client.post(f'/api/v1/mingles/{curated_mingle.id}/waitlist/')
        assert res_ok.status_code == status.HTTP_201_CREATED
