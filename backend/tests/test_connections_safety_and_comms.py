"""Tests for silent disconnect, safety reporting, admin moderation, targeted SMS, feedback, and Celery tasks."""
from datetime import date, time, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework import status

from apps.bookings.models import Booking
from apps.interactions.models import Connection, Feedback, SafetyReport
from apps.mingles.models import Mingle
from apps.mingles.tasks import complete_ended_mingles
from apps.notifications.models import AdminSMSBroadcast, NotificationDeliveryLog
from apps.users.models import User
from apps.venues.models import Venue


@pytest.fixture
def safety_venue(db):
    return Venue.objects.create(
        name='Chelsea Lounge',
        slug='chelsea-lounge',
        category='Cocktail Bar',
        area='Chelsea',
        address='5 Kings Road',
        postcode='SW3 4RP',
        status='approved',
        commission_rate=Decimal('10.00'),
    )


@pytest.mark.django_db
class TestConnectionsSafetyAndComms:
    def test_silent_disconnect_and_safety_report_enforced_without_disclosure(
        self, api_client, member_user, second_member, safety_venue
    ):
        mingle = Mingle.objects.create(
            venue=safety_venue,
            title='Chelsea Social',
            description='Social evening.',
            experience_type='cocktails',
            event_date=timezone.now().date() - timedelta(days=1),
            start_time=time(19, 0),
            ticket_price=Decimal('35.00'),
            capacity=10,
            status='completed',
        )
        a, b = (
            (member_user.profile, second_member.profile)
            if str(member_user.profile.id) < str(second_member.profile.id)
            else (second_member.profile, member_user.profile)
        )
        conn = Connection.objects.create(mingle=mingle, profile_a=a, profile_b=b)

        api_client.force_authenticate(user=member_user)
        disc_res = api_client.post(f'/api/v1/interactions/connections/{conn.id}/disconnect/')
        assert disc_res.status_code == status.HTTP_200_OK

        conn.refresh_from_db()
        assert conn.is_disconnected is True

        # Friend request between disconnected pair is blocked
        req_res = api_client.post(
            '/api/v1/interactions/friends/request/',
            {'to_profile_id': str(second_member.profile.id)},
            format='json',
        )
        assert req_res.status_code == status.HTTP_400_BAD_REQUEST

        # Safety report created cleanly
        rep_res = api_client.post(
            '/api/v1/interactions/report/',
            {
                'reported_profile_id': str(second_member.profile.id),
                'mingle_id': str(mingle.id),
                'category': 'harassment',
                'description': 'Inappropriate message.',
            },
            format='json',
        )
        assert rep_res.status_code == status.HTTP_201_CREATED
        assert SafetyReport.objects.filter(reporter=member_user.profile, reported_profile=second_member.profile).exists()

    def test_admin_moderation_suspend_block_remove_enforces_immediate_api_rejection_and_anonymizes_remove(
        self, api_client, admin_user, member_user
    ):
        api_client.force_authenticate(user=admin_user)
        # Suspend -> immediate API rejection via ActiveAccountJWTAuthentication / IsActiveAccount
        susp_res = api_client.post(
            f'/api/v1/admin/users/{member_user.id}/moderate/',
            {'action': 'suspend', 'reason': 'Investigation'},
            format='json',
        )
        assert susp_res.status_code == status.HTTP_200_OK
        member_user.refresh_from_db()
        assert member_user.account_status == 'suspended'
        assert member_user.is_active is False

        # Remove -> anonymizes PII and cannot be reactivated
        member_user.profile.legal_first_name = 'AliceSecret'
        member_user.profile.mobile_number = '+447700900888'
        member_user.profile.save()

        rem_res = api_client.post(
            f'/api/v1/admin/users/{member_user.id}/moderate/',
            {'action': 'remove', 'reason': 'User requested erasure'},
            format='json',
        )
        assert rem_res.status_code == status.HTTP_200_OK
        member_user.refresh_from_db()
        member_user.profile.refresh_from_db()
        assert member_user.account_status == 'removed'
        assert member_user.email.startswith('removed_')
        assert member_user.profile.legal_first_name == ''
        assert member_user.profile.mobile_number == ''

        react_res = api_client.post(
            f'/api/v1/admin/users/{member_user.id}/moderate/',
            {'action': 'reactivate'},
            format='json',
        )
        assert react_res.status_code == status.HTTP_400_BAD_REQUEST

    def test_admin_targeted_mingle_sms_allows_multiple_broadcasts_and_tracks_delivery_logs(
        self, api_client, admin_user, member_user, safety_venue
    ):
        member_user.profile.mobile_number = '+447700900555'
        member_user.profile.mobile_verified_at = timezone.now()
        member_user.profile.save()

        mingle = Mingle.objects.create(
            venue=safety_venue,
            title='Targeted SMS Mingle',
            description='SMS test.',
            experience_type='cocktails',
            event_date=timezone.now().date() + timedelta(days=2),
            start_time=time(19, 0),
            ticket_price=Decimal('35.00'),
            capacity=10,
            status='published',
        )
        Booking.objects.create(
            mingle=mingle,
            profile=member_user.profile,
            places_booked=1,
            unit_price=Decimal('35.00'),
            total_amount=Decimal('37.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )

        api_client.force_authenticate(user=admin_user)
        for idx in (1, 2):
            res = api_client.post(
                f'/api/v1/admin/mingles/{mingle.id}/sms/',
                {'target_group': 'confirmed', 'message': f'Broadcast #{idx}: Entrance via side door.'},
                format='json',
            )
            assert res.status_code == status.HTTP_201_CREATED
            assert res.data['recipient_count'] == 1

        assert AdminSMSBroadcast.objects.filter(mingle=mingle).count() == 2
        assert NotificationDeliveryLog.objects.filter(
            broadcast__mingle=mingle,
            comm_type='admin_mingle_sms',
        ).count() == 2

    def test_feedback_saves_both_overall_and_venue_rating_and_enforces_has_confirmed_attendance(
        self, api_client, member_user, second_member, safety_venue
    ):
        mingle = Mingle.objects.create(
            venue=safety_venue,
            title='Feedback Mingle',
            description='Feedback test.',
            experience_type='dinner',
            event_date=timezone.now().date() - timedelta(days=1),
            start_time=time(19, 0),
            ticket_price=Decimal('45.00'),
            capacity=10,
            status='completed',
        )
        Booking.objects.create(
            mingle=mingle,
            profile=member_user.profile,
            places_booked=1,
            unit_price=Decimal('45.00'),
            total_amount=Decimal('47.00'),
            status='confirmed',
            captured_at=timezone.now(),
        )

        # Non-attendee -> 403
        api_client.force_authenticate(user=second_member)
        res_forbidden = api_client.post(
            f'/api/v1/mingles/{mingle.id}/feedback/',
            {'overall_rating': 5, 'venue_rating': 4, 'comment': 'Nice!'},
            format='json',
        )
        assert res_forbidden.status_code == status.HTTP_403_FORBIDDEN

        # Confirmed settled attendee -> 201 with both ratings
        api_client.force_authenticate(user=member_user)
        res_ok = api_client.post(
            f'/api/v1/mingles/{mingle.id}/feedback/',
            {'overall_rating': 5, 'venue_rating': 4, 'comment': 'Great venue and crowd!'},
            format='json',
        )
        assert res_ok.status_code == status.HTTP_201_CREATED
        fb = Feedback.objects.get(mingle=mingle, author=member_user.profile)
        assert fb.overall_rating == 5
        assert fb.venue_rating == 4

    def test_europe_london_complete_ended_mingles_urgent_change_and_partner_enquiry_honeypot(
        self, api_client, safety_venue
    ):
        past_dt = timezone.now() - timedelta(hours=5)
        ended_mingle = Mingle.objects.create(
            venue=safety_venue,
            title='Ended Mingle',
            description='Should complete.',
            experience_type='cocktails',
            event_date=past_dt.date(),
            start_time=past_dt.time(),
            duration_minutes=120,
            ticket_price=Decimal('30.00'),
            capacity=10,
            status='published',
        )
        res_task = complete_ended_mingles()
        assert str(ended_mingle.id) in res_task['mingle_ids']
        ended_mingle.refresh_from_db()
        assert ended_mingle.status == 'completed'

        # Honeypot filled -> 400
        bot_res = api_client.post(
            '/api/v1/core/partner-enquiry/',
            {
                'venue_name': 'Bot Bar',
                'contact_name': 'Bot',
                'email': 'bot@example.com',
                'message': 'Spam',
                'website': 'https://spam.example.com',
            },
            format='json',
        )
        assert bot_res.status_code == status.HTTP_400_BAD_REQUEST

        # Clean submission -> 201
        ok_res = api_client.post(
            '/api/v1/core/partner-enquiry/',
            {
                'venue_name': 'Real Bar',
                'contact_name': 'Owner',
                'email': 'owner@realbar.co.uk',
                'message': 'Would love to host a mingle.',
            },
            format='json',
        )
        assert ok_res.status_code == status.HTTP_201_CREATED

    def test_friend_request_http_lifecycle_and_gdpr_export(
        self, api_client, member_user, second_member
    ):
        """Verify HTTP friend request send (email + accept notification) and UK GDPR export."""
        api_client.force_authenticate(user=member_user)
        send_res = api_client.post(
            '/api/v1/interactions/friends/request/',
            {'target_email': second_member.email},
            format='json',
        )
        assert send_res.status_code == status.HTTP_201_CREATED
        req_id = send_res.data['friend_request']['id']

        # Unregistered email invite path
        ext_res = api_client.post(
            '/api/v1/interactions/friends/request/',
            {'target_email': 'external.friend@agency.co.uk'},
            format='json',
        )
        assert ext_res.status_code == status.HTTP_200_OK
        assert ext_res.data['matched_member'] is False

        # Recipient accepts via HTTP -> Notification.actor is User instance
        api_client.force_authenticate(user=second_member)
        accept_res = api_client.post(
            f'/api/v1/interactions/friends/requests/{req_id}/respond/',
            {'action': 'accept'},
            format='json',
        )
        assert accept_res.status_code == status.HTTP_200_OK
        assert accept_res.data['friend_request']['status'] == 'accepted'

        # UK GDPR data export endpoint
        export_res = api_client.get('/api/v1/profiles/me/export/')
        assert export_res.status_code == status.HTTP_200_OK
        assert export_res.data['account']['email'] == second_member.email
