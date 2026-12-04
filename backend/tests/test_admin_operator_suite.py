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
