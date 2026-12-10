import datetime
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.administration.models import AdminAuditLog
from apps.bookings.models import Booking
from apps.core.models import PartnerEnquiry, SupportEnquiry
from apps.mingles.models import Mingle
from apps.referrals.models import ReferralReward
from apps.interactions.models import SafetyReport
from apps.venues.models import Venue


@pytest.mark.django_db
class TestAdminOperatorSuite:
    @pytest.fixture
    def sample_data(self, member_user):
        venue = Venue.objects.create(
            name='Soho Salon',
            slug='soho-salon-suite',
            category='Cocktail Lounge',
            area='Soho',
            address='12 Frith Street',
            postcode='W1D 4RQ',
            description='Intimate cocktail salon',
            status='approved',
            commission_rate=Decimal('10.00'),
        )
        mingle = Mingle.objects.create(
            venue=venue,
            title='Soho Supper Club',
            description='Curated dinner',
            experience_type='dinner',
            event_date=datetime.date.today() - datetime.timedelta(days=5),
            start_time=datetime.time(19, 30),
            duration_minutes=120,
            ticket_price=Decimal('40.00'),
            capacity=12,
            min_attendance=6,
            age_min=25,
            age_max=45,
            status='completed',
        )
        booking = Booking.objects.create(
            mingle=mingle,
            profile=member_user.profile,
            status='confirmed',
            places_booked=1,
            unit_price=Decimal('40.00'),
            booking_fee=Decimal('1.50'),
            discount_amount=Decimal('0.00'),
            total_amount=Decimal('41.50'),
            commission_rate_snapshot=Decimal('10.00'),
            captured_at=timezone.now(),
        )
        return venue, mingle, member_user.profile, booking

    def test_known_no_show_reconciles_attendance_and_writes_audit_log(
        self, api_client, admin_user, sample_data
    ):
        api_client.force_authenticate(user=admin_user)
        _, mingle, member_p, booking = sample_data

        # Baseline presumed attendance = 1
        ov_before = api_client.get('/api/v1/admin/analytics/overview/?days=30')
        assert ov_before.status_code == 200
        assert ov_before.data['presumed_attendees'] == 1

        # Create an unredeemed referral reward earned from this mingle
        reward = ReferralReward.objects.create(
            referrer=member_p,
            source_mingle=mingle,
            discount_percent=10,
            status='available',
            earned_at=timezone.now(),
            expires_at=timezone.now() + datetime.timedelta(days=90),
        )

        # Mark booking as audited Known No-Show
        res = api_client.post(
            f'/api/v1/admin/bookings/{booking.id}/no-show/',
            {'is_known_no_show': True, 'reason': 'Venue host confirmed did not attend'},
            format='json',
        )
        assert res.status_code == 200
        assert res.data['is_known_no_show'] is True

        # Presumed attendance must now drop to 0
        ov_after = api_client.get('/api/v1/admin/analytics/overview/?days=30')
        assert ov_after.status_code == 200
        assert ov_after.data['presumed_attendees'] == 0

        # Unredeemed referral reward should be reconciled (cancelled)
        reward.refresh_from_db()
        assert reward.status in ('cancelled', 'expired')

        # Audit log entry must exist
        assert AdminAuditLog.objects.filter(
            action_type='booking.no_show_toggle', target_id=str(booking.id)
        ).exists()

    def test_cohorts_and_action_center_endpoints(self, api_client, admin_user, sample_data):
        api_client.force_authenticate(user=admin_user)

        cohorts_res = api_client.get('/api/v1/admin/analytics/cohorts/?days=90')
        assert cohorts_res.status_code == 200
        assert cohorts_res.data['cohorts']['unique_presumed_attendees'] == 1
        assert len(cohorts_res.data['venue_rankings']) >= 1

        action_res = api_client.get('/api/v1/admin/action-center/')
        assert action_res.status_code == 200
        assert 'counts' in action_res.data
        assert 'at_risk_mingles' in action_res.data['counts']

    def test_partner_support_enquiries_safety_and_manual_referrals(
        self, api_client, admin_user, member_user, second_member, sample_data
    ):
        api_client.force_authenticate(user=admin_user)
        _, mingle, member_p, _ = sample_data

        pe = PartnerEnquiry.objects.create(
            venue_name='Chelsea Cellars',
            contact_name='Oliver',
            email='oliver@chelseacellars.co.uk',
            area='Chelsea',
            message='Interested in hosting wine tastings',
        )
        se = SupportEnquiry.objects.create(
            name='Grace',
            email='grace@example.com',
            subject='Booking query',
            message='How do 24h holds work?',
        )
        sr = SafetyReport.objects.create(
            reporter=second_member.profile,
            reported_profile=member_p,
            mingle=mingle,
            reason='Inappropriate behaviour',
            details='Test confidential report',
        )

        assert api_client.get('/api/v1/admin/partner-enquiries/').status_code == 200
        assert (
            api_client.patch(
                f'/api/v1/admin/partner-enquiries/{pe.id}/',
                {'status': 'contacted'},
                format='json',
            ).status_code
            == 200
        )

        assert api_client.get('/api/v1/admin/support-enquiries/').status_code == 200
        assert (
            api_client.patch(
                f'/api/v1/admin/support-enquiries/{se.id}/',
                {'status': 'resolved'},
                format='json',
            ).status_code
            == 200
        )

        assert api_client.get('/api/v1/admin/safety-reports/').status_code == 200
        sr_res = api_client.patch(
            f'/api/v1/admin/safety-reports/{sr.id}/',
            {'status': 'resolved', 'admin_notes': 'Reviewed and closed'},
            format='json',
        )
        assert sr_res.status_code == 200
        assert sr_res.data['status'] == 'resolved'

        # Manual referral grant + revoke
        grant_res = api_client.post(
            '/api/v1/admin/referrals/grant/',
            {
                'profile_id': str(member_p.id),
                'mingle_id': str(mingle.id),
                'discount_percent': 15,
                'reason': 'Goodwill VIP credit',
            },
            format='json',
        )
        assert grant_res.status_code == 201
        reward_id = grant_res.data['reward']['id']

        revoke_res = api_client.post(
            f'/api/v1/admin/referrals/{reward_id}/revoke/',
            {'reason': 'Issued in error'},
            format='json',
        )
        assert revoke_res.status_code == 200

        # Audit logs endpoint lists our operator actions
        audit_res = api_client.get('/api/v1/admin/audit-logs/')
        assert audit_res.status_code == 200
        assert len(audit_res.data['results']) >= 3

    def test_admin_mingle_and_venue_multipart_hero_image_upload(
        self, api_client, admin_user, sample_data
    ):
        import io
        from PIL import Image
        from django.core.files.uploadedfile import SimpleUploadedFile

        api_client.force_authenticate(user=admin_user)
        venue, _, _, _ = sample_data

        def make_test_png(name: str) -> SimpleUploadedFile:
            buf = io.BytesIO()
            Image.new('RGB', (64, 64), color=(255, 92, 98)).save(buf, format='PNG')
            buf.seek(0)
            return SimpleUploadedFile(name, buf.read(), content_type='image/png')

        # 1. Upload cover photo when creating a Partner Venue
        venue_res = api_client.post(
            '/api/v1/admin/venues/',
            {
                'name': 'Mayfair Photo Bar',
                'category': 'Wine Bar',
                'area': 'Mayfair',
                'address': '10 Mount St',
                'postcode': 'W1K 2TH',
                'description': 'Chic Mayfair lounge',
                'commission_rate': '10.0',
                'status': 'approved',
                'hero_image': make_test_png('venue-cover.png'),
            },
            format='multipart',
        )
        assert venue_res.status_code == 201
        created_venue_id = venue_res.data['id']

        venues_list = api_client.get('/api/v1/admin/venues/')
        assert venues_list.status_code == 200
        matched_venue = next(v for v in venues_list.data['results'] if v['id'] == created_venue_id)
        assert matched_venue['hero_image'] is not None

        # 2. Upload cover photo when creating and updating a Mingle
        mingle_res = api_client.post(
            '/api/v1/admin/mingles/',
            {
                'venue': str(venue.id),
                'title': 'Photo Supper Club',
                'description': 'Dinner with cover photo',
                'experience_type': 'dinner',
                'event_date': (datetime.date.today() + datetime.timedelta(days=10)).isoformat(),
                'start_time': '19:30:00',
                'duration_minutes': 120,
                'ticket_price': '45.00',
                'capacity': 12,
                'min_attendance': 6,
                'age_min': 25,
                'age_max': 45,
                'status': 'published',
                'contact_name': 'Venue Host',
                'contact_email': 'host@sohosalon.co.uk',
                'contact_phone': '+442079460000',
                'hero_image': make_test_png('mingle-cover.png'),
            },
            format='multipart',
        )
        assert mingle_res.status_code == 201, mingle_res.data
        assert mingle_res.data['mingle']['hero_image'] is not None
        mingle_id = mingle_res.data['mingle']['id']

        patch_res = api_client.patch(
            f'/api/v1/admin/mingles/{mingle_id}/',
            {
                'title': 'Updated Photo Supper Club',
                'hero_image': make_test_png('mingle-cover-v2.png'),
            },
            format='multipart',
        )
        assert patch_res.status_code == 200
        assert patch_res.data['mingle']['title'] == 'Updated Photo Supper Club'
        assert patch_res.data['mingle']['hero_image'] is not None

    def test_client_email_requirements_pending_feedback_gender_guard_intent_and_conn_toggle(
        self, api_client, admin_user, member_user, second_member, sample_data
    ):
        from apps.interactions.models import Connection, MingleSelection
        from apps.bookings.services import BookingService
        from rest_framework import exceptions as drf_exc

        venue, completed_mingle, member_p, _ = sample_data

        # 1. Pending feedback prompt detects incoming selection ("Someone wants to mingle with you again")
        MingleSelection.objects.create(
            mingle=completed_mingle,
            selector=second_member.profile,
            target=member_p,
        )
        api_client.force_authenticate(user=member_user)
        pf_res = api_client.get('/api/v1/interactions/pending-feedback/')
        assert pf_res.status_code == 200
        assert pf_res.data['pending']['mingle_id'] == str(completed_mingle.id)
        assert pf_res.data['pending']['has_incoming_selection'] is True

        # 2. Per-connection event notification toggle (default ON -> toggle OFF without disconnecting)
        conn = Connection.objects.create(
            mingle=completed_mingle,
            profile_a=member_p,
            profile_b=second_member.profile,
        )
        assert conn.notify_profile_a_events is True
        toggle_res = api_client.patch(
            f'/api/v1/interactions/connections/{conn.id}/notifications/',
            {'notify_on_my_events': False},
            format='json',
        )
        assert toggle_res.status_code == 200
        assert toggle_res.data['notify_on_my_events'] is False
        conn.refresh_from_db()
        assert conn.notify_profile_a_events is False
        assert conn.disconnected_at is None

        # 3. Admin creates Mingle with multiple custom intent_tags & gender_target={"Male": 0}
        api_client.force_authenticate(user=admin_user)
        create_res = api_client.post(
            '/api/v1/admin/mingles/',
            {
                'venue': str(venue.id),
                'title': 'Balanced London Wine Night',
                'description': 'Balanced social mingle',
                'experience_type': 'wine_tasting',
                'event_date': (datetime.date.today() + datetime.timedelta(days=14)).isoformat(),
                'start_time': '19:00:00',
                'duration_minutes': 120,
                'ticket_price': '40.00',
                'capacity': 10,
                'min_attendance': 4,
                'age_min': 26,
                'age_max': 42,
                'status': 'published',
                'host_attending': True,
                'contact_name': 'Mingler Host',
                'contact_email': 'host@mingler.co.uk',
                'contact_phone': '+442079460000',
                'intent_tags': ['Social', 'Open to Romance', 'New to London'],
                'gender_target': {'Female': 5, 'Male': 0},
                'gender_tolerance': 0,
            },
            format='json',
        )
        assert create_res.status_code == 201, create_res.data
        assert create_res.data['mingle']['intent_tags'] == ['Social', 'Open to Romance', 'New to London']

        balanced_mingle = Mingle.objects.get(id=create_res.data['mingle']['id'])
        second_member.profile.gender = 'male'
        second_member.profile.save(update_fields=['gender'])
        with pytest.raises(drf_exc.ValidationError):
            BookingService.create_booking(
                profile=second_member.profile,
                mingle_id=str(balanced_mingle.id),
                places_booked=1,
            )

    def test_timed_and_permanent_member_suspension_with_email_and_auto_expiry(
        self, api_client, admin_user, second_member
    ):
        from django.core import mail
        from django.utils import timezone

        api_client.force_authenticate(user=admin_user)

        # 1. Missing reason on suspend returns 400
        bad_res = api_client.post(
            f'/api/v1/admin/users/{second_member.id}/moderate/',
            {'action': 'suspend', 'duration_days': 7, 'reason': ''},
            format='json',
        )
        assert bad_res.status_code == 400

        # 2. Timed 7-day suspension sets suspended_until & sends branded email with reason
        mail.outbox.clear()
        timed_res = api_client.post(
            f'/api/v1/admin/users/{second_member.id}/moderate/',
            {
                'action': 'suspend',
                'duration_days': 7,
                'permanent': False,
                'reason': 'Repeated late cancellations without notice.',
            },
            format='json',
        )
        assert timed_res.status_code == 200, timed_res.data
        assert timed_res.data['account_status'] == 'suspended'
        assert timed_res.data['suspended_until'] is not None
        assert timed_res.data['is_permanent_suspension'] is False

        assert len(mail.outbox) == 1
        sent = mail.outbox[0]
        assert '7 days' in sent.subject
        assert 'Repeated late cancellations without notice.' in sent.body
        html_alt = next((b for b, m in sent.alternatives if m == 'text/html'), '')
        assert 'mingler-logo-transparent.png' in html_alt
        assert 'Repeated late cancellations without notice.' in html_alt

        # 3. Expired timed suspension auto-lifts on check
        second_member.refresh_from_db()
        second_member.suspended_until = timezone.now() - datetime.timedelta(minutes=5)
        second_member.save(update_fields=['suspended_until'])
        assert second_member.lift_expired_suspension_if_needed() is True
        second_member.refresh_from_db()
        assert second_member.account_status == 'active'
        assert second_member.is_active is True
        assert second_member.suspended_until is None

        # 4. Permanent suspension sets suspended_until=None & sends permanent email
        mail.outbox.clear()
        perm_res = api_client.post(
            f'/api/v1/admin/users/{second_member.id}/moderate/',
            {
                'action': 'suspend',
                'permanent': True,
                'reason': 'Severe violation of community safety rules.',
            },
            format='json',
        )
        assert perm_res.status_code == 200, perm_res.data
        assert perm_res.data['account_status'] == 'suspended'
        assert perm_res.data['suspended_until'] is None
        assert perm_res.data['is_permanent_suspension'] is True
        assert len(mail.outbox) == 1
        assert 'permanently suspended' in mail.outbox[0].subject.lower()
        assert 'Severe violation of community safety rules.' in mail.outbox[0].body

    def test_admin_delete_mingle_and_venue_with_active_booking_protection(
        self, api_client, admin_user, sample_data
    ):
        venue, booked_mingle, _, _ = sample_data
        api_client.force_authenticate(user=admin_user)

        # 1. Deleting a Mingle with an active confirmed booking returns 409
        blocked_mingle_res = api_client.delete(f'/api/v1/admin/mingles/{booked_mingle.id}/')
        assert blocked_mingle_res.status_code == 409

        # 2. Deleting a Venue whose Mingle has an active booking returns 409
        blocked_venue_res = api_client.delete(f'/api/v1/admin/venues/{venue.id}/?cascade=true')
        assert blocked_venue_res.status_code == 409

        # 3. Deleting an unbooked draft Mingle succeeds and writes AdminAuditLog
        draft_venue = Venue.objects.create(
            name='Temp Test Studio',
            category='Arts',
            area='Chelsea',
            address='1 Test Rd',
            postcode='SW3 1AA',
            status='approved',
            commission_rate=Decimal('10.00'),
        )
        draft_mingle = Mingle.objects.create(
            venue=draft_venue,
            title='Disposable Draft Mingle',
            description='Test',
            experience_type='cultural',
            event_date=datetime.date.today() + datetime.timedelta(days=20),
            start_time=datetime.time(19, 0),
            duration_minutes=90,
            ticket_price=Decimal('25.00'),
            capacity=10,
            min_attendance=4,
            age_min=24,
            age_max=40,
            status='draft',
        )
        del_mingle_res = api_client.delete(f'/api/v1/admin/mingles/{draft_mingle.id}/')
        assert del_mingle_res.status_code == 200
        assert not Mingle.objects.filter(id=draft_mingle.id).exists()
        assert AdminAuditLog.objects.filter(action_type='mingle.delete', target_id=draft_mingle.id).exists()

        # 4. Deleting an empty Venue succeeds and writes AdminAuditLog
        del_venue_res = api_client.delete(f'/api/v1/admin/venues/{draft_venue.id}/')
        assert del_venue_res.status_code == 200
        assert not Venue.objects.filter(id=draft_venue.id).exists()
        assert AdminAuditLog.objects.filter(action_type='venue.delete', target_id=draft_venue.id).exists()
