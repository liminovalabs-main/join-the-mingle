"""Tests for Stripe Identity DOB/name verification and Twilio Verify first-booking SMS."""
from datetime import date
from unittest.mock import MagicMock, patch

import pytest
from django.test import override_settings
from django.utils import timezone
from rest_framework import status

from apps.users.verification_services import StripeIdentityService


@pytest.mark.django_db
class TestVerificationFlows:
    def test_stripe_identity_flow_id_dob_compare_1_retry_and_2nd_mismatch_admin_pause(
        self, api_client, member_user
    ):
        profile = member_user.profile
        profile.legal_first_name = 'Alice'
        profile.legal_last_name = 'Smith'
        profile.date_of_birth = date(1995, 5, 15)
        profile.save()

        api_client.force_authenticate(user=member_user)

        with override_settings(STRIPE_SECRET_KEY='sk_test_live_mocked', STRIPE_IDENTITY_FLOW_ID='vf_1UfGMTLbgQxDuUBx0fkvB2Qs'), \
             patch('stripe.identity.VerificationSession.create') as mock_create:
            mock_create.return_value = MagicMock(
                id='vs_test_123',
                url='https://verify.stripe.com/start/vs_test_123',
            )
            res = api_client.post(
                '/api/v1/profiles/verification/identity/session/',
                {'checkout_draft': {'mingle_id': 'abc', 'places': 2}},
                format='json',
            )
            assert res.status_code == status.HTTP_200_OK
            assert res.data['session_id'] == 'vs_test_123'
            assert res.data['checkout_draft_id']
            call_kwargs = mock_create.call_args.kwargs
            assert call_kwargs['verification_flow'] == 'vf_1UfGMTLbgQxDuUBx0fkvB2Qs'
            assert 'resume_checkout=1' in call_kwargs['return_url']

        # 1st mismatch -> dob_mismatch_retry
        session_payload = {
            'id': 'vs_test_123',
            'metadata': {'profile_id': str(profile.id), 'user_id': str(member_user.id)},
            'verified_outputs': {
                'dob': {'year': 1994, 'month': 5, 'day': 15},
                'first_name': 'Alice',
                'last_name': 'Smith',
            },
        }
        StripeIdentityService.evaluate_session(session_payload)
        profile.refresh_from_db()
        assert profile.identity_status == 'dob_mismatch_retry'
        assert profile.dob_mismatch_count == 1

        # 1 self-edit with still-wrong DOB -> 2nd mismatch -> pending_admin_review
        with override_settings(STRIPE_SECRET_KEY='sk_test_live_mocked'), \
             patch('stripe.identity.VerificationSession.retrieve', return_value=session_payload):
            patch_res = api_client.patch(
                '/api/v1/profiles/me/',
                {'date_of_birth': '1993-05-15'},
                format='json',
            )
            assert patch_res.status_code == status.HTTP_200_OK

        profile.refresh_from_db()
        assert profile.identity_status == 'pending_admin_review'
        assert profile.dob_mismatch_count == 2

        # Further DOB edits are locked while pending_admin_review
        locked_res = api_client.patch(
            '/api/v1/profiles/me/',
            {'date_of_birth': '1994-05-15'},
            format='json',
        )
        assert locked_res.status_code == status.HTTP_400_BAD_REQUEST

    def test_stripe_identity_flags_legal_name_discrepancy_without_blocking_eligible_booking(
        self, member_user
    ):
        profile = member_user.profile
        profile.legal_first_name = 'Alice'
        profile.legal_last_name = 'Smith'
        profile.date_of_birth = date(1995, 5, 15)
        profile.save()

        StripeIdentityService.evaluate_session({
            'id': 'vs_name_flag_1',
            'metadata': {'profile_id': str(profile.id), 'user_id': str(member_user.id)},
            'verified_outputs': {
                'dob': {'year': 1995, 'month': 5, 'day': 15},
                'first_name': 'Alicia',
                'last_name': 'Smyth',
            },
        })
        profile.refresh_from_db()
        assert profile.identity_status == 'verified'
        assert profile.is_age_verified is True
        assert profile.name_discrepancy_flagged is True
        assert 'Alicia Smyth' in profile.name_discrepancy_note

    def test_twilio_verify_sms_runs_first_booking_only_and_resets_on_number_change(
        self, api_client, member_user
    ):
        api_client.force_authenticate(user=member_user)

        # Send OTP in mock mode
        send_res = api_client.post(
            '/api/v1/profiles/verification/sms/send/',
            {'mobile_number': '+447700900123'},
            format='json',
        )
        assert send_res.status_code == status.HTTP_200_OK
        assert send_res.data['sent'] is True

        # Verify OTP -> stamps mobile_verified_at & returns single-use token
        verify_res = api_client.post(
            '/api/v1/profiles/verification/sms/verify/',
            {'mobile_number': '+447700900123', 'code': '123456'},
            format='json',
        )
        assert verify_res.status_code == status.HTTP_200_OK
        assert verify_res.data['verified'] is True
        assert verify_res.data['sms_verification_token']

        # Subsequent send for same number returns already_verified=True
        second_send = api_client.post(
            '/api/v1/profiles/verification/sms/send/',
            {'mobile_number': '+447700900123'},
            format='json',
        )
        assert second_send.status_code == status.HTTP_200_OK
        assert second_send.data['already_verified'] is True

        # Changing mobile_number via PATCH /profiles/me/ resets mobile_verified_at
        patch_res = api_client.patch(
            '/api/v1/profiles/me/',
            {'mobile_number': '+447700900999'},
            format='json',
        )
        assert patch_res.status_code == status.HTTP_200_OK
        member_user.profile.refresh_from_db()
        assert member_user.profile.mobile_verified_at is None
