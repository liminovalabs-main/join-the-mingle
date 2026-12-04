"""Views for authentication and user profiles.

Provides endpoints for registration, login, token refresh, private profile management,
and UK GDPR-compliant public attendee profile inspection.
"""
import os
from typing import List
import uuid

from django.conf import settings
from django.shortcuts import get_object_or_404

from drf_spectacular.utils import extend_schema, inline_serializer, OpenApiParameter
from rest_framework import generics, permissions, serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView

from apps.users.models import EmailVerificationCode, PasswordResetCode, Profile, SocialAccount, User
from apps.users.serializers import (
    LogoutSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    PasswordResetVerifyCodeSerializer,
    PrivateProfileSerializer,
    PublicProfileSerializer,
    ResendVerificationSerializer,
    SocialAccountSerializer,
    SocialAuthUrlSerializer,
    SocialLoginSerializer,
    UserLoginSerializer,
    UserRegistrationSerializer,
    VerifyEmailSerializer,
)
from apps.users.services import send_password_reset_email, send_verification_email
from apps.users.social_services import SocialAuthService


class RegisterView(generics.CreateAPIView):
    """Register a new member and trigger email verification."""

    serializer_class = UserRegistrationSerializer
    permission_classes = [permissions.AllowAny]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        profile_data = PrivateProfileSerializer(user.profile).data

        response_data = {
            'success': True,
            'message': 'Account created successfully. A 6-digit verification code has been sent to your email. Please verify your email to activate your account.',
            'user': {
                'id': str(user.id),
                'email': user.email,
                'role': user.role,
                'is_active': user.is_active,
                'is_email_verified': user.is_email_verified,
            },
            'profile': profile_data,
        }

        return Response(response_data, status=status.HTTP_201_CREATED)


class VerifyEmailView(APIView):
    """Verify a user's email address using the 6-digit OTP code."""

    permission_classes = [permissions.AllowAny]
    serializer_class = VerifyEmailSerializer

    @extend_schema(request=VerifyEmailSerializer)
    def post(self, request):
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = serializer.validated_data['user']
        verification = serializer.validated_data.get('verification')

        user.is_email_verified = True
        user.is_active = True
        user.save(update_fields=['is_email_verified', 'is_active'])

        if verification:
            verification.is_used = True
            verification.save(update_fields=['is_used'])

        refresh = RefreshToken.for_user(user)
        refresh['role'] = user.role
        profile_data = PrivateProfileSerializer(user.profile).data

        return Response(
            {
                'success': True,
                'message': 'Email verified successfully. Your account is now active.',
                'tokens': {
                    'refresh': str(refresh),
                    'access': str(refresh.access_token),
                },
                'user': {
                    'id': str(user.id),
                    'email': user.email,
                    'role': user.role,
                    'is_active': True,
                    'is_email_verified': True,
                },
                'profile': profile_data,
            },
            status=status.HTTP_200_OK,
        )


class ResendVerificationCodeView(APIView):
    """Resend a fresh 6-digit email verification OTP with 60s cooldown."""

    permission_classes = [permissions.AllowAny]
    serializer_class = ResendVerificationSerializer

    @extend_schema(request=ResendVerificationSerializer)
    def post(self, request):
        serializer = ResendVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = serializer.validated_data['user']
        code = EmailVerificationCode.generate_code_for_user(user)
        send_verification_email(user, code)

        response_data = {
            'success': True,
            'message': 'A new 6-digit verification code has been sent to your email.',
        }

        return Response(response_data, status=status.HTTP_200_OK)


class PasswordResetRequestView(APIView):
    """Request a 6-digit OTP code to reset account password."""

    permission_classes = [permissions.AllowAny]
    serializer_class = PasswordResetRequestSerializer

    @extend_schema(request=PasswordResetRequestSerializer)
    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = serializer.validated_data['user']
        code = PasswordResetCode.generate_code_for_user(user)
        send_password_reset_email(user, code)

        response_data = {
            'success': True,
            'message': 'A 6-digit password reset code has been sent to your email.',
        }

        return Response(response_data, status=status.HTTP_200_OK)


class PasswordResetVerifyCodeView(APIView):
    """Verify that a 6-digit password reset OTP is valid before showing password form."""

    permission_classes = [permissions.AllowAny]
    serializer_class = PasswordResetVerifyCodeSerializer

    @extend_schema(request=PasswordResetVerifyCodeSerializer)
    def post(self, request):
        serializer = PasswordResetVerifyCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        return Response(
            {
                'success': True,
                'message': 'Verification code is valid. You may now set a new password.',
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    """Set a new password using the verified 6-digit OTP code."""

    permission_classes = [permissions.AllowAny]
    serializer_class = PasswordResetConfirmSerializer

    @extend_schema(request=PasswordResetConfirmSerializer)
    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            {
                'success': True,
                'message': 'Your password has been reset successfully. You can now log in with your new password.',
            },
            status=status.HTTP_200_OK,
        )


class LoginView(APIView):
    """Authenticate with email and password to obtain JWT tokens."""

    permission_classes = [permissions.AllowAny]
    serializer_class = UserLoginSerializer

    @extend_schema(request=UserLoginSerializer)
    def post(self, request):
        serializer = UserLoginSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        validated_data = serializer.validated_data

        user = validated_data['user']
        tokens = validated_data['tokens']
        profile_data = PrivateProfileSerializer(user.profile).data

        return Response(
            {
                'success': True,
                'message': 'Login successful.',
                'tokens': tokens,
                'user': {
                    'id': str(user.id),
                    'email': user.email,
                    'role': user.role,
                    'is_active': user.is_active,
                    'is_email_verified': user.is_email_verified,
                },
                'profile': profile_data,
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """Blacklist the provided refresh token to securely invalidate the session."""

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = LogoutSerializer

    @extend_schema(request=LogoutSerializer)
    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        refresh_token = serializer.validated_data['refresh']

        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
            return Response({'success': True, 'message': 'Logged out successfully.'}, status=status.HTTP_200_OK)
        except Exception:
            return Response(
                {'success': False, 'error': {'message': 'Invalid or expired token.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )


class MyProfileView(generics.RetrieveUpdateAPIView):
    """Retrieve or update the authenticated user's private profile."""

    serializer_class = PrivateProfileSerializer
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_object(self):
        import secrets
        from apps.users.models import Profile

        profile = Profile.objects.select_related('user').get(user=self.request.user)
        if not profile.referral_code:
            for _ in range(5):
                candidate = f"MING-{secrets.token_hex(4).upper()}"
                if not Profile.objects.filter(referral_code=candidate).exists():
                    profile.referral_code = candidate
                    profile.save(update_fields=['referral_code'])
                    break
        return profile

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance)
        return Response({'success': True, 'profile': serializer.data})

    def perform_update(self, serializer):
        serializer.save()

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', True)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        instance.refresh_from_db()
        return Response({
            'success': True,
            'message': 'Profile updated successfully.',
            'profile': self.get_serializer(instance).data,
        })


class GDPRDataExportView(APIView):
    """Export the authenticated member's UK GDPR personal data archive as JSON."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from django.utils import timezone
        from apps.bookings.models import Booking
        from apps.interactions.models import Connection, FriendRequest
        from apps.referrals.models import ReferralReward
        from apps.users.models import Profile

        profile = Profile.objects.select_related('user').get(user=request.user)
        bookings = list(
            Booking.objects.filter(profile=profile)
            .select_related('mingle')
            .values(
                'id',
                'mingle__title',
                'mingle__event_date',
                'places_booked',
                'total_amount',
                'status',
                'created_at',
            )
        )
        connections = list(
            Connection.objects.filter(models_q := (
                __import__('django.db.models', fromlist=['Q']).Q(profile_a=profile)
                | __import__('django.db.models', fromlist=['Q']).Q(profile_b=profile)
            ), is_disconnected=False).values('id', 'mingle__title', 'share_future_bookings', 'created_at')
        )
        friends_count = FriendRequest.objects.filter(
            __import__('django.db.models', fromlist=['Q']).Q(sender=profile)
            | __import__('django.db.models', fromlist=['Q']).Q(receiver=profile),
            status='accepted',
        ).count()
        rewards = list(
            ReferralReward.objects.filter(referrer=profile).values(
                'id', 'discount_percent', 'status', 'earned_at', 'expires_at'
            )
        )
        return Response(
            {
                'success': True,
                'exported_at': timezone.now().isoformat(),
                'account': {
                    'id': str(request.user.id),
                    'email': request.user.email,
                    'role': request.user.role,
                    'created_at': request.user.created_at.isoformat(),
                },
                'profile': PrivateProfileSerializer(profile).data,
                'bookings': bookings,
                'mutual_connections': connections,
                'accepted_friends_count': friends_count,
                'referral_rewards': rewards,
            }
        )


class GDPRAccountDeleteView(APIView):
    """Anonymize PII and deactivate the authenticated account under UK GDPR Right to Erasure."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        import uuid
        from django.utils import timezone
        from apps.users.models import Profile

        user = request.user
        profile = Profile.objects.filter(user=user).first()
        anon_tag = uuid.uuid4().hex[:10]

        if profile:
            profile.display_name = 'Deleted Member'
            profile.legal_first_name = ''
            profile.legal_last_name = ''
            profile.bio = ''
            profile.interests = []
            profile.instagram_handle = ''
            profile.linkedin_url = ''
            profile.mobile_number = ''
            profile.mobile_verified_at = None
            profile.date_of_birth = None
            profile.referral_code = None
            profile.marketing_consent = False
            profile.notifications_enabled = False
            profile.save()

        user.email = f"deleted-{anon_tag}@anonymized.mingler.local"
        user.is_active = False
        user.account_status = 'deactivated'
        user.account_status_reason = f"Self-service UK GDPR erasure at {timezone.now().isoformat()}"
        user.set_unusable_password()
        user.save()

        return Response(
            {
                'success': True,
                'message': 'Your personal data has been anonymized and your account has been permanently closed.',
            }
        )


class PublicProfileListView(APIView):
    """Batch-fetch sanitized public attendee profiles by UUIDs.

    UK GDPR Compliance:
        Strictly applies PublicProfileSerializer so date_of_birth,
        email, and account credentials are never transmitted.
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        parameters=[
            OpenApiParameter(
                name='ids',
                description='Comma-separated list of profile UUIDs',
                required=False,
                type=str,
            )
        ],
        responses={200: PublicProfileSerializer(many=True)},
    )
    def get(self, request):
        ids_str = request.query_params.get('ids', '')
        if not ids_str:
            return Response({'success': True, 'profiles': []})

        id_list = [raw_id.strip() for raw_id in ids_str.split(',') if raw_id.strip()]
        valid_uuids: List[uuid.UUID] = []
        for raw_id in id_list:
            try:
                valid_uuids.append(uuid.UUID(raw_id))
            except ValueError:
                continue

        profiles = Profile.objects.filter(id__in=valid_uuids)
        serializer = PublicProfileSerializer(profiles, many=True)
        return Response({'success': True, 'profiles': serializer.data})


class PublicProfileDetailView(APIView):
    """Retrieve a single sanitized public attendee profile by UUID.

    Also returns the upcoming published mingles this member is attending,
    matching Base44 PersonProfile.
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        responses={200: PublicProfileSerializer},
        description="Fetch a sanitized public profile for a confirmed member.",
    )
    def get(self, request, id):
        profile = get_object_or_404(Profile, id=id)
        profile_data = PublicProfileSerializer(profile).data

        from datetime import date
        from apps.bookings.models import Booking
        now_date = date.today()

        confirmed_bookings = (
            Booking.objects.filter(
                profile=profile,
                status='confirmed',
                mingle__status='published',
                mingle__event_date__gte=now_date,
            )
            .select_related('mingle', 'mingle__venue')
            .order_by('mingle__event_date', 'mingle__start_time')
        )

        attending = []
        for b in confirmed_bookings:
            m = b.mingle
            hero_url = None
            if m.hero_image:
                str_hero = str(m.hero_image)
                if str_hero.startswith(('http://', 'https://')):
                    hero_url = str_hero
                elif hasattr(m.hero_image, 'url'):
                    hero_url = request.build_absolute_uri(m.hero_image.url)

            attending.append({
                'id': str(m.id),
                'title': m.title,
                'experience_type': m.experience_type,
                'event_date': str(m.event_date),
                'start_time': str(m.start_time),
                'hero_image': hero_url,
                'venue_name': m.venue.name if m.venue else '',
                'venue_area': m.venue.area if m.venue else '',
            })

        return Response({
            'success': True,
            'profile': profile_data,
            'attending_mingles': attending,
        }, status=status.HTTP_200_OK)


class SocialAuthUrlView(APIView):
    """Return the OAuth2 authorization consent URL for a given provider."""

    permission_classes = [permissions.AllowAny]
    serializer_class = SocialAuthUrlSerializer

    @extend_schema(
        parameters=[
            OpenApiParameter(name='provider', description='google, apple, facebook, instagram, tiktok, or linkedin', required=True, type=str),
            OpenApiParameter(name='redirect_uri', description='Callback URL on the frontend', required=True, type=str),
            OpenApiParameter(name='state', description='Optional CSRF state parameter', required=False, type=str),
        ],
    )
    def get(self, request):
        serializer = SocialAuthUrlSerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)

        provider = serializer.validated_data['provider']
        redirect_uri = serializer.validated_data['redirect_uri']
        state = serializer.validated_data.get('state')

        auth_url = SocialAuthService.get_authorization_url(
            provider_name=provider,
            redirect_uri=redirect_uri,
            state=state,
        )
        return Response(
            {
                'success': True,
                'provider': provider,
                'authorization_url': auth_url,
            },
            status=status.HTTP_200_OK,
        )


class SocialLoginView(APIView):
    """Authenticate or register a user via OAuth2 social provider (Google, Apple, Facebook, Instagram, TikTok, LinkedIn)."""

    permission_classes = [permissions.AllowAny]
    serializer_class = SocialLoginSerializer

    @extend_schema(request=SocialLoginSerializer)
    def post(self, request):
        serializer = SocialLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        user, is_new_user = SocialAuthService.authenticate(
            provider_name=data['provider'],
            token=data.get('token'),
            code=data.get('code'),
            redirect_uri=data.get('redirect_uri'),
            email=data.get('email'),
            terms_accepted_at=data.get('terms_accepted_at'),
            privacy_accepted_at=data.get('privacy_accepted_at'),
            terms_version=data.get('terms_version'),
            privacy_version=data.get('privacy_version'),
            marketing_consent=data.get('marketing_consent', False),
            referral_code=data.get('referral_code'),
        )

        refresh = RefreshToken.for_user(user)
        refresh['email'] = user.email
        refresh['role'] = user.role
        refresh['is_email_verified'] = user.is_email_verified

        tokens = {
            'access': str(refresh.access_token),
            'refresh': str(refresh),
        }
        profile_data = PrivateProfileSerializer(user.profile).data

        return Response(
            {
                'success': True,
                'message': 'Welcome to Mingler! Account created successfully.' if is_new_user else 'Social login successful.',
                'is_new_user': is_new_user,
                'provider': data['provider'],
                'tokens': tokens,
                'user': {
                    'id': str(user.id),
                    'email': user.email,
                    'role': user.role,
                    'is_active': user.is_active,
                    'is_email_verified': user.is_email_verified,
                },
                'profile': profile_data,
            },
            status=status.HTTP_200_OK,
        )


class SocialAccountListView(generics.ListAPIView):
    """List all social accounts linked to the authenticated user."""

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = SocialAccountSerializer
    queryset = SocialAccount.objects.none()

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return SocialAccount.objects.none()
        return self.request.user.social_accounts.all()

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset()
        serializer = self.get_serializer(queryset, many=True)
        return Response({'success': True, 'social_accounts': serializer.data})


class SocialAccountDisconnectView(APIView):
    """Disconnect a linked social account from the current user."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        request=None,
        parameters=[
            OpenApiParameter(
                name='provider',
                location=OpenApiParameter.PATH,
                description='Provider to unlink (e.g. google, apple, facebook, instagram, tiktok, linkedin)',
                type=str,
            )
        ],
        responses={
            200: inline_serializer(
                name='SocialAccountDisconnectResponse',
                fields={
                    'success': serializers.BooleanField(),
                    'message': serializers.CharField(),
                },
            )
        },
    )
    def delete(self, request, provider):
        provider_clean = (provider or '').strip().lower()
        social_acc = request.user.social_accounts.filter(provider=provider_clean).first()
        if not social_acc:
            return Response(
                {
                    'success': False,
                    'error': {'message': f"No connected {provider_clean.title()} account found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        if not request.user.has_usable_password() and request.user.social_accounts.count() <= 1:
            return Response(
                {
                    'success': False,
                    'error': {
                        'message': "Cannot disconnect your only login method. Please set an account password first."
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        social_acc.delete()
        return Response(
            {
                'success': True,
                'message': f"Successfully disconnected your {provider_clean.title()} account.",
            },
            status=status.HTTP_200_OK,
        )


class IdentitySessionView(APIView):
    """Initiate a Stripe Identity VerificationSession with optional checkout draft persistence."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from apps.users.verification_services import StripeIdentityService

        checkout_draft = request.data.get('checkout_draft')
        return_url = request.data.get('return_url')
        result = StripeIdentityService.create_verification_session(
            user=request.user,
            checkout_draft=checkout_draft,
            return_url=return_url,
        )
        return Response({'success': True, **result}, status=status.HTTP_200_OK)


class IdentityStatusView(APIView):
    """Retrieve and sync the authenticated user's Stripe Identity status and optional draft."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.users.verification_services import StripeIdentityService

        draft_id = request.query_params.get('draft')
        result = StripeIdentityService.get_status_and_sync(
            user=request.user,
            draft_id=draft_id,
        )
        return Response({'success': True, **result}, status=status.HTTP_200_OK)


class SMSSendOTPView(APIView):
    """Send a Twilio Verify OTP for first-booking or first-acceptance mobile verification."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'sms_send'

    def post(self, request):
        from apps.users.verification_services import TwilioSMSService

        result = TwilioSMSService.send_otp(
            user=request.user,
            mobile_number=request.data.get('mobile_number', ''),
            mingle_id=request.data.get('mingle_id'),
            invite_token=request.data.get('invite_token'),
            places=int(request.data.get('places', 1) or 1),
        )
        return Response({'success': True, **result}, status=status.HTTP_200_OK)


class SMSVerifyOTPView(APIView):
    """Verify a Twilio Verify OTP and return a single-use `sms_verification_token`."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'sms_verify'

    def post(self, request):
        from apps.users.verification_services import TwilioSMSService

        result = TwilioSMSService.verify_otp(
            user=request.user,
            mobile_number=request.data.get('mobile_number', ''),
            code=request.data.get('code', ''),
        )
        return Response({'success': True, **result}, status=status.HTTP_200_OK)

