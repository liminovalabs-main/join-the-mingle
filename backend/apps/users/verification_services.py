"""Identity and mobile verification services for Project Mingler.

Provides:
- `StripeIdentityService`: Stripe Identity VerificationSession creation (with
  `verification_flow` and Redis-backed `checkout_draft_id` resume state),
  strict 4-step DOB/name evaluation, 1-retry DOB self-correction, and admin review
  escalation. Zero ID document images are ever stored.
- `TwilioSMSService`: First-booking / first-invite-acceptance E.164 mobile
  verification via Twilio Verify with country-code allowlisting, 60s Redis
  cooldown, pre-send capacity/age guards, and single-use `sms_verification_token`.
"""
from datetime import date
import logging
import re
import uuid
from typing import Any, Dict, Optional

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from rest_framework import exceptions
import stripe

from apps.users.models import Profile, User

logger = logging.getLogger(__name__)

E164_RE = re.compile(r'^\+[1-9]\d{6,14}$')
CHECKOUT_DRAFT_PREFIX = 'stripe_identity_draft'
SMS_COOLDOWN_PREFIX = 'twilio_sms_cooldown'
SMS_TOKEN_PREFIX = 'twilio_sms_token'


def _calculate_age_years(dob: date, on_date: Optional[date] = None) -> int:
    """Compute completed age in years on `on_date` (default today)."""
    today = on_date or timezone.localdate()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def _extract_verified_dob(verified_outputs: Any) -> Optional[date]:
    """Extract a `datetime.date` from Stripe `verified_outputs.dob`."""
    if not verified_outputs:
        return None
    dob_obj = (
        verified_outputs.get('dob')
        if isinstance(verified_outputs, dict)
        else getattr(verified_outputs, 'dob', None)
    )
    if not dob_obj:
        return None
    year = dob_obj.get('year') if isinstance(dob_obj, dict) else getattr(dob_obj, 'year', None)
    month = dob_obj.get('month') if isinstance(dob_obj, dict) else getattr(dob_obj, 'month', None)
    day = dob_obj.get('day') if isinstance(dob_obj, dict) else getattr(dob_obj, 'day', None)
    if not (year and month and day):
        return None
    try:
        return date(int(year), int(month), int(day))
    except (TypeError, ValueError):
        return None


def _extract_verified_names(verified_outputs: Any) -> tuple[str, str]:
    """Extract `(first_name, last_name)` from Stripe `verified_outputs`."""
    if not verified_outputs:
        return '', ''
    first_name = (
        verified_outputs.get('first_name', '')
        if isinstance(verified_outputs, dict)
        else getattr(verified_outputs, 'first_name', '') or ''
    )
    last_name = (
        verified_outputs.get('last_name', '')
        if isinstance(verified_outputs, dict)
        else getattr(verified_outputs, 'last_name', '') or ''
    )
    return (first_name or '').strip(), (last_name or '').strip()


def _is_stripe_configured() -> bool:
    """Return True when a real Stripe secret key is configured."""
    key = getattr(settings, 'STRIPE_SECRET_KEY', '') or ''
    return bool(key) and 'placeholder' not in key.lower() and 'changeme' not in key.lower()


def _is_twilio_configured() -> bool:
    """Return True when Twilio credentials and Verify Service SID are configured."""
    sid = getattr(settings, 'TWILIO_ACCOUNT_SID', '') or ''
    token = getattr(settings, 'TWILIO_AUTH_TOKEN', '') or ''
    verify_sid = getattr(settings, 'TWILIO_VERIFY_SERVICE_SID', '') or ''
    return bool(sid and token and verify_sid)


class StripeIdentityService:
    """Orchestrates Stripe Identity VerificationSessions and DOB/name validation."""

    DRAFT_TTL_SECONDS = 3600

    @classmethod
    def _draft_cache_key(cls, draft_id: str) -> str:
        return f'{CHECKOUT_DRAFT_PREFIX}:{draft_id}'

    @classmethod
    def _build_return_url(
        cls,
        base_return_url: Optional[str],
        checkout_draft: Optional[Dict[str, Any]],
        draft_id: Optional[str],
    ) -> str:
        """Build a return URL embedding resume query parameters."""
        frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
        if not base_return_url:
            if checkout_draft and checkout_draft.get('invite_token'):
                base = f"{frontend_url}/invite/{checkout_draft['invite_token']}"
            elif checkout_draft and checkout_draft.get('mingle_id'):
                base = f"{frontend_url}/checkout/{checkout_draft['mingle_id']}"
            else:
                base = f"{frontend_url}/my-mingler"
        else:
            base = base_return_url

        separator = '&' if '?' in base else '?'
        if checkout_draft and checkout_draft.get('invite_token'):
            params = 'resume_invite=1'
        else:
            params = 'resume_checkout=1'
        if draft_id:
            params = f'{params}&draft={draft_id}'
        return f'{base}{separator}{params}'

    @classmethod
    def create_verification_session(
        cls,
        user: User,
        checkout_draft: Optional[Dict[str, Any]] = None,
        return_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Initiate a Stripe Identity VerificationSession for `user`.

        Requires `legal_first_name`, `legal_last_name`, and `date_of_birth` to be
        populated on the user's profile before calling Stripe.
        """
        profile = user.profile
        if not (profile.legal_first_name or '').strip() or not (profile.legal_last_name or '').strip():
            raise exceptions.ValidationError({
                'legal_name': 'Legal first and last name are required before starting identity verification.'
            })
        if not profile.date_of_birth:
            raise exceptions.ValidationError({
                'date_of_birth': 'Date of birth is required before starting identity verification.'
            })

        if profile.identity_status == 'verified' and profile.is_age_verified:
            return {
                'already_verified': True,
                'identity_status': profile.identity_status,
                'session_id': profile.stripe_identity_session_id,
                'url': None,
                'checkout_draft_id': None,
            }
        if profile.identity_status == 'failed_underage':
            raise exceptions.ValidationError({
                'identity_status': 'Members must be 18 or older to attend mingler events.'
            })
        if profile.identity_status == 'pending_admin_review':
            raise exceptions.ValidationError({
                'identity_status': (
                    'Your identity verification is pending admin review following multiple '
                    'date-of-birth mismatches.'
                )
            })

        draft_id: Optional[str] = None
        if checkout_draft is not None:
            draft_id = uuid.uuid4().hex
            cache.set(
                cls._draft_cache_key(draft_id),
                {'user_id': str(user.id), 'draft': checkout_draft},
                timeout=cls.DRAFT_TTL_SECONDS,
            )

        resolved_return_url = cls._build_return_url(return_url, checkout_draft, draft_id)
        flow_id = getattr(settings, 'STRIPE_IDENTITY_FLOW_ID', 'vf_1UfGMTLbgQxDuUBx0fkvB2Qs')

        if _is_stripe_configured():
            stripe.api_key = settings.STRIPE_SECRET_KEY
            try:
                session = stripe.identity.VerificationSession.create(
                    verification_flow=flow_id,
                    return_url=resolved_return_url,
                    metadata={
                        'user_id': str(user.id),
                        'profile_id': str(profile.id),
                    },
                )
                session_id = session.id
                session_url = session.url
            except stripe.error.StripeError as exc:
                logger.exception('Stripe Identity session creation failed: %s', exc)
                raise exceptions.ValidationError({
                    'stripe_identity': 'Unable to initiate identity verification. Please try again.'
                })
        else:
            session_id = f'vs_mock_{uuid.uuid4().hex[:16]}'
            session_url = resolved_return_url

        profile.stripe_identity_session_id = session_id
        profile.identity_status = 'pending'
        profile.save(update_fields=['stripe_identity_session_id', 'identity_status', 'updated_at'])

        return {
            'already_verified': False,
            'identity_status': profile.identity_status,
            'session_id': session_id,
            'url': session_url,
            'checkout_draft_id': draft_id,
        }

    @classmethod
    def get_draft(cls, user: User, draft_id: Optional[str]) -> Optional[Dict[str, Any]]:
        """Retrieve a user-bound checkout draft from Redis if valid."""
        if not draft_id:
            return None
        payload = cache.get(cls._draft_cache_key(draft_id))
        if not payload or str(payload.get('user_id')) != str(user.id):
            return None
        return payload.get('draft')

    @classmethod
    def _retrieve_stripe_session(cls, session_id: str) -> Any:
        """Fetch a VerificationSession with `verified_outputs` expanded."""
        stripe.api_key = settings.STRIPE_SECRET_KEY
        return stripe.identity.VerificationSession.retrieve(
            session_id,
            expand=['verified_outputs'],
        )

    @classmethod
    def get_status_and_sync(cls, user: User, draft_id: Optional[str] = None) -> Dict[str, Any]:
        """Sync pending Stripe Identity session if applicable and return current status."""
        profile = user.profile
        if (
            profile.stripe_identity_session_id
            and profile.identity_status in ('pending', 'unverified', 'failed')
            and _is_stripe_configured()
            and not profile.stripe_identity_session_id.startswith('vs_mock_')
        ):
            try:
                session = cls._retrieve_stripe_session(profile.stripe_identity_session_id)
                session_status = getattr(session, 'status', None) or (
                    session.get('status') if isinstance(session, dict) else None
                )
                if session_status == 'verified':
                    cls.evaluate_session(session)
                    profile.refresh_from_db()
            except Exception as exc:
                logger.warning('Failed to sync Stripe Identity session %s: %s', profile.stripe_identity_session_id, exc)

        return {
            'identity_status': profile.identity_status,
            'is_age_verified': profile.is_age_verified,
            'dob_mismatch_count': profile.dob_mismatch_count,
            'name_discrepancy_flagged': profile.name_discrepancy_flagged,
            'name_discrepancy_note': profile.name_discrepancy_note,
            'identity_verified_at': profile.identity_verified_at,
            'checkout_draft': cls.get_draft(user, draft_id),
        }

    @classmethod
    def evaluate_session(cls, session_or_id: Any) -> Optional[Profile]:
        """Evaluate a completed Stripe Identity VerificationSession safely inside a lock."""
        if isinstance(session_or_id, str):
            session = cls._retrieve_stripe_session(session_or_id)
        else:
            session = session_or_id

        session_id = session.get('id') if isinstance(session, dict) else getattr(session, 'id', '')
        metadata = session.get('metadata', {}) if isinstance(session, dict) else getattr(session, 'metadata', {}) or {}
        verified_outputs = (
            session.get('verified_outputs')
            if isinstance(session, dict)
            else getattr(session, 'verified_outputs', None)
        )
        if not verified_outputs and _is_stripe_configured() and session_id and not str(session_id).startswith('vs_mock_'):
            session = cls._retrieve_stripe_session(session_id)
            verified_outputs = getattr(session, 'verified_outputs', None)

        profile_id = metadata.get('profile_id') if isinstance(metadata, dict) else None
        user_id = metadata.get('user_id') if isinstance(metadata, dict) else None

        with transaction.atomic():
            qs = Profile.objects.select_for_update()
            if profile_id:
                profile = qs.filter(id=profile_id).first()
            elif user_id:
                profile = qs.filter(user_id=user_id).first()
            else:
                profile = qs.filter(stripe_identity_session_id=session_id).first()

            if not profile:
                logger.warning('Stripe Identity session %s did not match any profile.', session_id)
                return None

            if profile.processed_identity_session_id == session_id:
                return profile

            return cls._apply_verified_outputs(
                profile=profile,
                verified_outputs=verified_outputs,
                session_id=session_id,
                is_recheck=False,
            )

    @classmethod
    def recheck_existing_identity_session(cls, profile: Profile) -> Profile:
        """Re-evaluate the stored Stripe Identity session after a 1-retry DOB self-edit."""
        if not profile.stripe_identity_session_id:
            raise exceptions.ValidationError({
                'identity_status': 'No Stripe Identity session exists to re-verify.'
            })

        session = cls._retrieve_stripe_session(profile.stripe_identity_session_id)
        verified_outputs = (
            session.get('verified_outputs')
            if isinstance(session, dict)
            else getattr(session, 'verified_outputs', None)
        )

        with transaction.atomic():
            locked_profile = Profile.objects.select_for_update().get(id=profile.id)
            return cls._apply_verified_outputs(
                profile=locked_profile,
                verified_outputs=verified_outputs,
                session_id=locked_profile.stripe_identity_session_id,
                is_recheck=True,
            )

    @classmethod
    def _apply_verified_outputs(
        cls,
        profile: Profile,
        verified_outputs: Any,
        session_id: str,
        is_recheck: bool,
    ) -> Profile:
        """Apply strict 4-branch DOB & non-blocking name evaluation to a locked `Profile`."""
        verified_dob = _extract_verified_dob(verified_outputs)

        # 1. Missing DOB from verified outputs -> retryable failure, no mismatch increment
        if verified_dob is None:
            profile.identity_status = 'failed'
            profile.save(update_fields=['identity_status', 'updated_at'])
            return profile

        # 2. Underage check -> hard block
        if _calculate_age_years(verified_dob) < 18:
            profile.identity_status = 'failed_underage'
            profile.is_age_verified = False
            profile.processed_identity_session_id = session_id
            profile.save(update_fields=[
                'identity_status',
                'is_age_verified',
                'processed_identity_session_id',
                'updated_at',
            ])
            return profile

        # 3. Exact DOB match -> verify + flag any legal name discrepancy (non-blocking)
        if profile.date_of_birth == verified_dob:
            profile.identity_status = 'verified'
            profile.is_age_verified = True
            profile.identity_verified_at = timezone.now()
            profile.processed_identity_session_id = session_id

            v_first, v_last = _extract_verified_names(verified_outputs)
            expected_first = (profile.legal_first_name or '').strip().lower()
            expected_last = (profile.legal_last_name or '').strip().lower()
            if (v_first and v_first.lower() != expected_first) or (
                v_last and v_last.lower() != expected_last
            ):
                profile.name_discrepancy_flagged = True
                profile.name_discrepancy_note = (
                    f'Document name "{v_first} {v_last}".strip() differed from profile legal name.'
                ).replace('".strip()', '"')
            else:
                profile.name_discrepancy_flagged = False
                profile.name_discrepancy_note = ''

            profile.save(update_fields=[
                'identity_status',
                'is_age_verified',
                'identity_verified_at',
                'processed_identity_session_id',
                'name_discrepancy_flagged',
                'name_discrepancy_note',
                'updated_at',
            ])
            return profile

        # 4. DOB mismatch -> 1 self-correction retry, then admin review
        profile.dob_mismatch_count = (profile.dob_mismatch_count or 0) + 1
        profile.processed_identity_session_id = session_id
        if profile.dob_mismatch_count == 1 and not is_recheck:
            profile.identity_status = 'dob_mismatch_retry'
            profile.save(update_fields=[
                'dob_mismatch_count',
                'processed_identity_session_id',
                'identity_status',
                'updated_at',
            ])
            cls._send_dob_mismatch_email(profile)
        else:
            profile.identity_status = 'pending_admin_review'
            profile.save(update_fields=[
                'dob_mismatch_count',
                'processed_identity_session_id',
                'identity_status',
                'updated_at',
            ])
        return profile

    @staticmethod
    def _send_dob_mismatch_email(profile: Profile) -> None:
        """Dispatch the `identity_dob_mismatch` email notification safely."""
        try:
            from apps.notifications.services import NotificationService
            NotificationService.send_identity_dob_mismatch_email(profile)
        except Exception as exc:
            logger.warning('Could not send identity_dob_mismatch email for %s: %s', profile.id, exc)


class TwilioSMSService:
    """Handles first-booking / first-acceptance E.164 mobile verification via Twilio Verify."""

    COOLDOWN_SECONDS = 60
    TOKEN_TTL_SECONDS = 900

    @classmethod
    def normalize_and_validate_number(cls, mobile_number: str) -> str:
        """Validate E.164 format and `ALLOWED_SMS_COUNTRY_CODES` allowlist."""
        cleaned = re.sub(r'[\s\-()]', '', (mobile_number or '').strip())
        if not E164_RE.match(cleaned):
            raise exceptions.ValidationError({
                'mobile_number': 'Enter a valid E.164 mobile number (e.g. +447700900123).'
            })
        allowed_codes = getattr(settings, 'ALLOWED_SMS_COUNTRY_CODES', ['+44'])
        if allowed_codes and not any(cleaned.startswith(code) for code in allowed_codes):
            raise exceptions.ValidationError({
                'mobile_number': f"Mobile numbers must begin with an allowed country code ({', '.join(allowed_codes)})."
            })
        return cleaned

    @classmethod
    def _precheck_mingle_eligibility(
        cls,
        user: User,
        mingle_id: Optional[str] = None,
        invite_token: Optional[str] = None,
        places: int = 1,
    ) -> None:
        """Check mingle capacity, age, and optional gender composition before sending SMS."""
        if not mingle_id and not invite_token:
            return
        from apps.mingles.models import Mingle
        from apps.bookings.models import Booking

        mingle = None
        if invite_token:
            booking = Booking.objects.select_related('mingle').filter(invite_token=invite_token).first()
            if not booking:
                raise exceptions.NotFound('Invitation not found.')
            mingle = booking.mingle
        elif mingle_id:
            mingle = Mingle.objects.filter(id=mingle_id).first()
            if not mingle:
                raise exceptions.NotFound('Mingle not found.')

        if mingle.status != 'published':
            raise exceptions.ValidationError({'mingle': 'This mingle is not open for booking.'})

        from apps.bookings.services import BookingService
        if not invite_token and BookingService.calculate_spots_remaining(mingle) < places:
            raise exceptions.ValidationError({'places': 'Not enough spots remaining on this mingle.'})

        profile = user.profile
        if profile.date_of_birth:
            age = _calculate_age_years(profile.date_of_birth)
            if age < mingle.age_min or age > mingle.age_max:
                raise exceptions.ValidationError({
                    'age': f'This mingle is for ages {mingle.age_min}–{mingle.age_max}.'
                })

        if getattr(settings, 'FEATURE_GENDER_COMPOSITION_GUARD', False) and mingle.gender_target:
            if profile.gender and profile.gender != mingle.gender_target:
                raise exceptions.ValidationError({
                    'gender': 'This mingle has reached its gender composition target.'
                })

    @classmethod
    def send_otp(
        cls,
        user: User,
        mobile_number: str,
        mingle_id: Optional[str] = None,
        invite_token: Optional[str] = None,
        places: int = 1,
    ) -> Dict[str, Any]:
        """Send a Twilio Verify SMS OTP if mobile verification is needed."""
        normalized = cls.normalize_and_validate_number(mobile_number)
        profile = user.profile

        if profile.mobile_verified_at is not None and profile.mobile_number == normalized:
            return {
                'already_verified': True,
                'mobile_number': profile.mobile_number,
                'cooldown_seconds': 0,
            }

        cls._precheck_mingle_eligibility(user, mingle_id=mingle_id, invite_token=invite_token, places=places)

        # Ensure uniqueness across active non-removed profiles
        conflict = (
            Profile.objects.filter(mobile_number=normalized)
            .exclude(id=profile.id)
            .exclude(user__account_status='removed')
            .exists()
        )
        if conflict:
            raise exceptions.ValidationError({
                'mobile_number': 'This mobile number is already associated with another account.'
            })

        cooldown_key = f'{SMS_COOLDOWN_PREFIX}:{user.id}:{normalized}'
        if cache.get(cooldown_key):
            raise exceptions.Throttled(detail='Please wait 60 seconds before requesting another verification code.')

        if _is_twilio_configured():
            from twilio.base.exceptions import TwilioRestException
            from twilio.rest import Client

            client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
            try:
                client.verify.v2.services(settings.TWILIO_VERIFY_SERVICE_SID).verifications.create(
                    to=normalized,
                    channel='sms',
                )
            except TwilioRestException as exc:
                logger.warning('Twilio Verify send failed for user %s: %s', user.id, exc)
                if getattr(exc, 'code', None) in (60410, 60203, 60200):
                    raise exceptions.ValidationError({
                        'mobile_number': 'Unable to send verification code to this number. Please check and try again.'
                    })
                raise exceptions.ValidationError({'sms': 'Failed to dispatch verification SMS.'})

        cache.set(cooldown_key, '1', timeout=cls.COOLDOWN_SECONDS)
        return {
            'already_verified': False,
            'sent': True,
            'mobile_number': normalized,
            'cooldown_seconds': cls.COOLDOWN_SECONDS,
        }

    @classmethod
    def verify_otp(cls, user: User, mobile_number: str, code: str) -> Dict[str, Any]:
        """Verify an OTP via Twilio Verify, stamp `mobile_verified_at`, and issue a single-use token."""
        normalized = cls.normalize_and_validate_number(mobile_number)
        cleaned_code = (code or '').strip()
        if not cleaned_code:
            raise exceptions.ValidationError({'code': 'Verification code is required.'})

        if _is_twilio_configured():
            from twilio.base.exceptions import TwilioRestException
            from twilio.rest import Client

            client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
            try:
                check = client.verify.v2.services(settings.TWILIO_VERIFY_SERVICE_SID).verification_checks.create(
                    to=normalized,
                    code=cleaned_code,
                )
                approved = getattr(check, 'status', '') == 'approved'
            except TwilioRestException as exc:
                logger.warning('Twilio Verify check failed for user %s: %s', user.id, exc)
                raise exceptions.ValidationError({'code': 'Invalid or expired verification code.'})
        else:
            approved = cleaned_code == '123456' or len(cleaned_code) == 6

        if not approved:
            raise exceptions.ValidationError({'code': 'Invalid or expired verification code.'})

        profile = user.profile
        profile.mobile_number = normalized
        profile.mobile_verified_at = timezone.now()
        profile.save(update_fields=['mobile_number', 'mobile_verified_at', 'updated_at'])

        token = uuid.uuid4().hex
        cache.set(
            f'{SMS_TOKEN_PREFIX}:{token}',
            {'user_id': str(user.id), 'mobile_number': normalized},
            timeout=cls.TOKEN_TTL_SECONDS,
        )
        return {
            'verified': True,
            'mobile_number': normalized,
            'mobile_verified_at': profile.mobile_verified_at,
            'sms_verification_token': token,
        }

    @classmethod
    def consume_verification_token(cls, user: User, token: Optional[str]) -> bool:
        """Atomically consume a single-use `sms_verification_token` for `user`."""
        if not token:
            return False
        key = f'{SMS_TOKEN_PREFIX}:{token}'
        payload = None
        if hasattr(cache, 'getdel'):
            payload = cache.getdel(key)
        else:
            payload = cache.get(key)
            if payload is not None:
                cache.delete(key)
        if not payload:
            return False
        return str(payload.get('user_id')) == str(user.id)
