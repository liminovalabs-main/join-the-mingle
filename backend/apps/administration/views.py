"""Views for platform administration, founder approvals, and settings management."""
from decimal import Decimal
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import generics, permissions, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.administration.models import PlatformSetting
from apps.administration.serializers import (
    CommissionSettingUpdateSerializer,
    MingleApprovalActionSerializer,
    MingleApprovalQueueSerializer,
    PlatformSettingSerializer,
    VenueApprovalActionSerializer,
    VenueApprovalQueueSerializer,
)
from apps.administration.services import ApprovalService, PlatformSettingService
from apps.core.pagination import StandardResultsPagination
from apps.core.permissions import IsPlatformAdmin
from apps.mingles.models import Mingle
from apps.venues.models import Venue


class PendingVenueListView(generics.ListAPIView):
    """List all pending venue registrations awaiting founder approval."""

    permission_classes = [IsPlatformAdmin]
    serializer_class = VenueApprovalQueueSerializer
    pagination_class = StandardResultsPagination

    @extend_schema(
        tags=['Administration'],
        summary='List Pending Venues for Approval',
        description='Founder approval queue: returns all venues currently awaiting verification.',
        responses={200: VenueApprovalQueueSerializer(many=True)},
    )
    def get_queryset(self):
        return (
            Venue.objects.filter(status='pending')
            .prefetch_related('members__user__profile')
            .order_by('-created_at')
        )


class VenueApprovalActionView(APIView):
    """Approve or reject a pending venue registration."""

    permission_classes = [IsPlatformAdmin]

    @extend_schema(
        tags=['Administration'],
        summary='Decide on Pending Venue Registration',
        description='Allows a platform founder to approve (publishes live) or reject a venue application.',
        request=VenueApprovalActionSerializer,
        responses={
            200: VenueApprovalQueueSerializer,
            400: OpenApiResponse(description='Invalid action or validation error.'),
            404: OpenApiResponse(description='Venue not found.'),
        },
    )
    def post(self, request, id):
        venue = generics.get_object_or_404(Venue, id=id)
        serializer = VenueApprovalActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        action = serializer.validated_data['action']
        updated_venue = ApprovalService.decide_venue(
            venue=venue,
            action=action,
            admin_user=request.user,
        )
        return Response(
            VenueApprovalQueueSerializer(updated_venue).data,
            status=status.HTTP_200_OK,
        )


class PendingMingleListView(generics.ListAPIView):
    """List all submitted Mingle proposals awaiting founder review."""

    permission_classes = [IsPlatformAdmin]
    serializer_class = MingleApprovalQueueSerializer
    pagination_class = StandardResultsPagination

    @extend_schema(
        tags=['Administration'],
        summary='List Mingle Proposals for Approval',
        description='Founder approval queue: returns all Mingle experiences submitted by venues.',
        responses={200: MingleApprovalQueueSerializer(many=True)},
    )
    def get_queryset(self):
        return (
            Mingle.objects.filter(status__in=['submitted', 'changes_requested'])
            .select_related('venue')
            .order_by('-created_at')
        )


class MingleApprovalActionView(APIView):
    """Approve, request changes, or reject a submitted Mingle proposal."""

    permission_classes = [IsPlatformAdmin]

    @extend_schema(
        tags=['Administration'],
        summary='Decide on Mingle Experience Proposal',
        description='Allows a founder to approve/publish, request modifications, or reject a Mingle.',
        request=MingleApprovalActionSerializer,
        responses={
            200: MingleApprovalQueueSerializer,
            400: OpenApiResponse(description='Invalid action or validation error.'),
            404: OpenApiResponse(description='Mingle not found.'),
        },
    )
    def post(self, request, id):
        mingle = generics.get_object_or_404(Mingle, id=id)
        serializer = MingleApprovalActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        action = serializer.validated_data['action']
        curator_notes = serializer.validated_data.get('curator_notes', '')

        updated_mingle = ApprovalService.decide_mingle(
            mingle=mingle,
            action=action,
            curator_notes=curator_notes,
            admin_user=request.user,
        )
        return Response(
            MingleApprovalQueueSerializer(updated_mingle).data,
            status=status.HTTP_200_OK,
        )


class PlatformCommissionSettingView(APIView):
    """Retrieve and dynamically update the platform commission fee."""

    permission_classes = [IsPlatformAdmin]

    @extend_schema(
        tags=['Administration'],
        summary='Get Platform Commission Settings',
        description='Returns current commission rate along with recent audit change logs.',
        responses={200: OpenApiResponse(description='Commission rate and history.')},
    )
    def get(self, request):
        current_rate = PlatformSettingService.get_setting(
            key=PlatformSettingService.COMMISSION_KEY,
            default=PlatformSettingService.DEFAULT_COMMISSION,
        )
        recent_history = PlatformSetting.objects.filter(
            key=PlatformSettingService.COMMISSION_KEY
        ).order_by('-created_at')[:10]
        settings_map = {
            'commission_rate': float(current_rate) if current_rate else 10.0,
            'booking_fee': PlatformSettingService.get_setting('booking_fee', '2.00'),
            'vat_registered': PlatformSettingService.get_setting('vat_registered', False),
            'vat_rate': PlatformSettingService.get_setting('vat_rate', '20.00'),
            'vat_model': PlatformSettingService.get_setting('vat_model', 'agent'),
            'require_identity_verification': bool(
                PlatformSettingService.get_setting('require_identity_verification', False)
            ),
            'require_sms_verification': bool(
                PlatformSettingService.get_setting('require_sms_verification', True)
            ),
            'stripe_identity_unit_fee': str(
                PlatformSettingService.get_setting('stripe_identity_unit_fee', '1.50')
            ),
        }

        return Response(
            {
                'success': True,
                'commission_rate': float(current_rate) if current_rate else 10.0,
                'history': PlatformSettingSerializer(recent_history, many=True).data,
                'settings': settings_map,
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=['Administration'],
        summary='Update Platform Commission or Launch Setting',
        description='Updates the platform commission percentage or a named platform setting with an immutable audit log.',
        request=CommissionSettingUpdateSerializer,
        responses={200: PlatformSettingSerializer},
    )
    def patch(self, request):
        if 'key' in request.data and 'value' in request.data:
            from apps.administration.services import AdminAuditService

            key = str(request.data['key'])
            value = request.data['value']
            notes = request.data.get('notes', '')
            setting = PlatformSettingService.set_setting(
                key=key,
                value=value,
                user=request.user,
                notes=notes,
            )
            AdminAuditService.log(
                actor=request.user,
                action_type='platform_setting.update',
                target_type='PlatformSetting',
                target_id=key,
                target_label=f'{key} = {value}',
                reason=notes or f'Updated {key} via Admin Settings',
            )
            return Response(
                {
                    'success': True,
                    'message': f"Platform setting '{key}' updated.",
                    'setting': PlatformSettingSerializer(setting).data,
                },
                status=status.HTTP_200_OK,
            )

        serializer = CommissionSettingUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        rate = serializer.validated_data['commission_rate']
        notes = serializer.validated_data.get('notes', '')

        setting = PlatformSettingService.set_setting(
            key=PlatformSettingService.COMMISSION_KEY,
            value=float(rate),
            user=request.user,
            notes=notes,
        )
        return Response(
            {
                'success': True,
                'message': f"Platform commission updated to {rate}%",
                'setting': PlatformSettingSerializer(setting).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminMingleListCreateView(APIView):
    """Operator CRUD list/create for Mingles (supports JSON and multipart image upload)."""

    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        from apps.administration.serializers import AdminMingleOperatorSerializer
        mingles = Mingle.objects.select_related('venue', 'host_user').order_by('-event_date', '-start_time')
        return Response({
            'success': True,
            'results': AdminMingleOperatorSerializer(mingles, many=True, context={'request': request}).data,
        })

    def post(self, request):
        from apps.administration.serializers import AdminMingleOperatorSerializer
        from apps.administration.services import AdminAuditService

        serializer = AdminMingleOperatorSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        mingle = serializer.save()

        # Auto-inherit Partner Venue cover photo if no custom Mingle photo was uploaded
        inherit_raw = str(request.data.get('inherit_venue_image', 'true')).lower()
        should_inherit = inherit_raw not in ('false', '0', 'no')
        if should_inherit and not mingle.hero_image and mingle.venue and mingle.venue.hero_image:
            mingle.hero_image = mingle.venue.hero_image
            mingle.save(update_fields=['hero_image', 'updated_at'])

        try:
            mingle.clean()
        except Exception as exc:
            mingle.delete()
            return Response({'success': False, 'error': {'message': str(exc)}}, status=status.HTTP_400_BAD_REQUEST)
        AdminAuditService.log(
            actor=request.user,
            action_type='mingle.create',
            target_type='Mingle',
            target_id=mingle.id,
            target_label=mingle.title,
            reason='Created Mingle via Admin Console',
        )
        return Response(
            {'success': True, 'mingle': AdminMingleOperatorSerializer(mingle, context={'request': request}).data},
            status=status.HTTP_201_CREATED,
        )


class AdminMingleDetailView(APIView):
    """Operator retrieve/update for a specific Mingle (supports JSON and multipart image upload)."""

    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, id):
        from apps.administration.serializers import AdminMingleOperatorSerializer
        mingle = get_object_or_404(Mingle, id=id)
        return Response({'success': True, 'mingle': AdminMingleOperatorSerializer(mingle, context={'request': request}).data})

    def patch(self, request, id):
        from apps.administration.serializers import AdminMingleOperatorSerializer
        from apps.administration.services import AdminAuditService
        from apps.mingles.services import MingleOperatorService

        mingle = get_object_or_404(Mingle, id=id)
        serializer = AdminMingleOperatorSerializer(mingle, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        updated = MingleOperatorService.update_operator_settings(mingle, serializer.validated_data)
        for field in ('title', 'description', 'experience_type', 'event_date', 'start_time', 'duration_minutes', 'ticket_price', 'capacity', 'age_min', 'age_max', 'hero_image', 'intent_tags', 'gender_target', 'gender_tolerance', 'status', 'curator_notes', 'cancellation_cutoff_hours'):
            if field in serializer.validated_data:
                setattr(updated, field, serializer.validated_data[field])
        updated.clean()
        updated.save()
        AdminAuditService.log(
            actor=request.user,
            action_type='mingle.update',
            target_type='Mingle',
            target_id=updated.id,
            target_label=updated.title,
            reason='Updated Mingle via Admin Console',
        )
        return Response({'success': True, 'mingle': AdminMingleOperatorSerializer(updated, context={'request': request}).data})

    def delete(self, request, id):
        from django.db import transaction
        from django.db.models.deletion import ProtectedError
        from apps.bookings.models import Booking
        from apps.administration.services import AdminAuditService

        mingle = get_object_or_404(Mingle, id=id)
        active_statuses = ('confirmed', 'pending', 'awaiting_payment', 'pending_invitee')
        active_count = Booking.objects.filter(
            mingle=mingle, status__in=active_statuses
        ).count()
        if active_count > 0:
            return Response(
                {
                    'success': False,
                    'error': (
                        f"Cannot delete '{mingle.title}' because it has {active_count} active "
                        f"booking{'s' if active_count != 1 else ''}. Cancel or refund those bookings first."
                    ),
                },
                status=status.HTTP_409_CONFLICT,
            )

        mingle_id = mingle.id
        mingle_title = mingle.title
        mingle_status = mingle.status
        mingle_date = str(mingle.event_date)
        venue_name = mingle.venue.name if mingle.venue_id else ''

        try:
            with transaction.atomic():
                # Clear non-active booking records (cancelled/refunded/expired) so PROTECT allows deletion
                Booking.objects.filter(mingle=mingle).delete()
                mingle.delete()
        except ProtectedError:
            return Response(
                {
                    'success': False,
                    'error': f"Cannot delete '{mingle_title}' because related financial or referral records depend on it.",
                },
                status=status.HTTP_409_CONFLICT,
            )

        AdminAuditService.log(
            actor=request.user,
            action_type='mingle.delete',
            target_type='Mingle',
            target_id=mingle_id,
            target_label=mingle_title,
            reason=str(request.data.get('reason') or 'Deleted Mingle via Admin Console'),
            metadata={
                'venue': venue_name,
                'event_date': mingle_date,
                'previous_status': mingle_status,
            },
        )
        return Response({'success': True, 'deleted_id': str(mingle_id)})


class AdminMingleCancelView(APIView):
    """Admin cancellation of a Mingle with full refunds/voids."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        from apps.bookings.models import Booking
        from apps.bookings.services import GroupBookingService
        from apps.administration.services import AdminAuditService

        mingle = get_object_or_404(Mingle, id=id)
        mingle.status = 'cancelled'
        mingle.save(update_fields=['status', 'updated_at'])
        AdminAuditService.log(
            actor=request.user,
            action_type='mingle.cancel',
            target_type='Mingle',
            target_id=mingle.id,
            target_label=mingle.title,
            reason=str(request.data.get('reason') or 'Manual founder cancellation with full attendee refunds'),
        )

        for booking in Booking.objects.filter(
            mingle=mingle,
            status__in=['checkout_pending', 'provisional_hold', 'pending', 'pending_guest_verification', 'confirmed'],
            profile__isnull=False,
        ).select_related('profile__user'):
            try:
                GroupBookingService.cancel_booking(
                    booking=booking,
                    profile=booking.profile,
                    is_venue_cancellation=True,
                )
            except Exception:
                pass
        return Response({'success': True, 'status': 'cancelled'})


class AdminMingleSMSView(APIView):
    """List past targeted SMS broadcasts & delivery logs or dispatch a new broadcast."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request, id):
        from apps.notifications.models import AdminSMSBroadcast, NotificationDeliveryLog
        from apps.notifications.serializers import NotificationDeliveryLogSerializer

        mingle = get_object_or_404(Mingle, id=id)
        broadcasts = AdminSMSBroadcast.objects.filter(mingle=mingle).order_by('-created_at')
        logs = NotificationDeliveryLog.objects.filter(broadcast__mingle=mingle).select_related('user__profile').order_by('-created_at')
        return Response({
            'success': True,
            'broadcasts': [
                {
                    'id': str(b.id),
                    'recipient_scope': b.recipient_scope,
                    'message': b.message,
                    'total_recipients': b.total_recipients,
                    'sent_count': b.sent_count,
                    'failed_count': b.failed_count,
                    'created_at': b.created_at,
                }
                for b in broadcasts
            ],
            'delivery_logs': NotificationDeliveryLogSerializer(logs, many=True).data,
        })

    def post(self, request, id):
        from apps.administration.serializers import AdminMingleSMSSerializer
        from apps.administration.services import AdminSMSService

        mingle = get_object_or_404(Mingle, id=id)
        serializer = AdminMingleSMSSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        broadcast = AdminSMSService.send_mingle_sms(
            mingle=mingle,
            target_group=serializer.validated_data['target_group'],
            message=serializer.validated_data['message'],
            admin_user=request.user,
        )
        return Response(
            {
                'success': True,
                'broadcast_id': str(broadcast.id),
                'recipient_count': broadcast.total_recipients,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminUserListView(APIView):
    """List members for admin moderation."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from django.db.models import Count, Q
        from apps.users.models import User

        users = (
            User.objects.select_related('profile')
            .filter(role='member')
            .annotate(
                bookings_count=Count(
                    'profile__bookings',
                    filter=Q(profile__bookings__status='confirmed', profile__bookings__captured_at__isnull=False),
                    distinct=True,
                ),
            )
            .order_by('-created_at')[:150]
        )
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(u.id),
                    'profile_id': str(u.profile.id) if hasattr(u, 'profile') else None,
                    'email': u.email,
                    'account_status': u.account_status,
                    'account_status_reason': u.account_status_reason,
                    'suspended_until': u.suspended_until.isoformat() if u.suspended_until else None,
                    'is_permanent_suspension': u.is_permanent_suspension,
                    'display_name': u.profile.display_name if hasattr(u, 'profile') else '',
                    'identity_status': u.profile.identity_status if hasattr(u, 'profile') else '',
                    'mobile_verified': bool(u.profile.mobile_verified_at) if hasattr(u, 'profile') else False,
                    'referral_code': u.profile.referral_code if hasattr(u, 'profile') else None,
                    'bookings_count': u.bookings_count,
                    'created_at': u.created_at,
                }
                for u in users
            ],
        })


class AdminUserModerateView(APIView):
    """Suspend, block, remove, or reactivate a member account."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        from apps.administration.serializers import AdminUserModerationSerializer
        from apps.administration.services import AdminModerationService
        from apps.users.models import User

        target_user = get_object_or_404(User, id=id)
        serializer = AdminUserModerationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from apps.administration.services import AdminAuditService

        updated = AdminModerationService.moderate_user(
            target_user=target_user,
            action=serializer.validated_data['action'],
            reason=serializer.validated_data.get('reason', ''),
            admin_user=request.user,
            duration_days=serializer.validated_data.get('duration_days'),
            permanent=serializer.validated_data.get('permanent', False),
        )
        AdminAuditService.log(
            actor=request.user,
            action_type=f"user.{serializer.validated_data['action']}",
            target_type='User',
            target_id=updated.id,
            target_label=updated.email,
            reason=serializer.validated_data.get('reason', ''),
            metadata={
                'account_status': updated.account_status,
                'duration_days': serializer.validated_data.get('duration_days'),
                'permanent': bool(serializer.validated_data.get('permanent', False)),
                'suspended_until': updated.suspended_until.isoformat() if updated.suspended_until else None,
            },
        )
        return Response({
            'success': True,
            'user_id': str(updated.id),
            'account_status': updated.account_status,
            'suspended_until': updated.suspended_until.isoformat() if updated.suspended_until else None,
            'is_permanent_suspension': updated.is_permanent_suspension,
        })


class AdminIdentityReviewListView(APIView):
    """List profiles queued for admin DOB mismatch review or name discrepancy."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from django.db.models import Q
        from apps.users.models import Profile

        profiles = Profile.objects.select_related('user').filter(
            Q(identity_status='pending_admin_review') | Q(name_discrepancy_flagged=True)
        ).order_by('-updated_at')
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(p.id),
                    'user_id': str(p.user_id),
                    'email': p.user.email,
                    'display_name': p.display_name,
                    'legal_first_name': p.legal_first_name,
                    'legal_last_name': p.legal_last_name,
                    'date_of_birth': p.date_of_birth,
                    'identity_status': p.identity_status,
                    'dob_mismatch_count': p.dob_mismatch_count,
                    'name_discrepancy_flagged': p.name_discrepancy_flagged,
                    'name_discrepancy_note': p.name_discrepancy_note,
                }
                for p in profiles
            ],
        })


class AdminIdentityReviewResolveView(APIView):
    """Resolve a pending identity review or clear a name discrepancy flag."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        from apps.administration.serializers import AdminIdentityReviewActionSerializer
        from apps.administration.services import AdminModerationService
        from apps.users.models import Profile

        profile = get_object_or_404(Profile, id=id)
        serializer = AdminIdentityReviewActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = AdminModerationService.resolve_identity_review(
            profile=profile,
            decision=serializer.validated_data['decision'],
            admin_user=request.user,
            corrected_dob=serializer.validated_data.get('corrected_dob'),
            clear_name_flag=serializer.validated_data.get('clear_name_flag', True),
        )
        return Response({
            'success': True,
            'profile_id': str(updated.id),
            'identity_status': updated.identity_status,
            'name_discrepancy_flagged': updated.name_discrepancy_flagged,
        })


class AdminReferralsView(APIView):
    """Admin visibility into referral rewards and expiry queue."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from apps.administration.analytics_service import AnalyticsService
        from apps.referrals.models import ReferralReward
        from apps.referrals.serializers import ReferralRewardSerializer

        rewards = ReferralReward.objects.select_related('referrer', 'source_mingle').prefetch_related('qualifying_friends').order_by('expires_at')[:100]
        return Response({
            'success': True,
            'summary': AnalyticsService.get_referral_summary(),
            'rewards': ReferralRewardSerializer(rewards, many=True).data,
        })


class AdminAnalyticsOverviewView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from apps.administration.analytics_service import AnalyticsService
        data = AnalyticsService.get_overview(
            days=request.query_params.get('days'),
            venue_id=request.query_params.get('venue_id'),
            experience_type=request.query_params.get('experience_type'),
        )
        return Response({'success': True, **data})


class AdminAnalyticsMinglesView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from apps.administration.analytics_service import AnalyticsService
        rows = AnalyticsService.get_mingle_breakdown(
            days=request.query_params.get('days'),
            venue_id=request.query_params.get('venue_id'),
            experience_type=request.query_params.get('experience_type'),
        )
        return Response({'success': True, 'mingles': rows})


class AdminAnalyticsPipelineView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from apps.administration.analytics_service import AnalyticsService
        data = AnalyticsService.get_pipeline_metrics(
            venue_id=request.query_params.get('venue_id'),
            experience_type=request.query_params.get('experience_type'),
        )
        return Response({'success': True, **data})


class AdminAnalyticsFinancialsView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from apps.administration.analytics_service import AnalyticsService
        data = AnalyticsService.compute_financial_pnl(
            days=request.query_params.get('days'),
            venue_id=request.query_params.get('venue_id'),
            experience_type=request.query_params.get('experience_type'),
        )
        return Response({'success': True, **data})
