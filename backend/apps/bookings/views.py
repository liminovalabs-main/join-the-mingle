"""Views for the Bookings domain (standard, group checkout, invitations, and calendar)."""
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from rest_framework import filters, generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.bookings.models import Booking
from apps.bookings.serializers import (
    AcceptInvitationSerializer,
    BookingCancelSerializer,
    BookingDetailSerializer,
    CreateBookingSerializer,
    GroupCheckoutSerializer,
)
from apps.bookings.services import BookingService, GroupBookingService
from apps.core.pagination import StandardResultsPagination
from apps.notifications.calendar import CalendarService
from apps.users.permissions import IsActiveAccount


class BookingCreateView(generics.CreateAPIView):
    """Reserve 1 to 4 seats for an upcoming Mingle with concurrency-safe locking."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]
    serializer_class = CreateBookingSerializer

    @extend_schema(
        request=CreateBookingSerializer,
        responses={201: BookingDetailSerializer},
        description="Reserve places for a Mingle.",
    )
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        profile = request.user.profile
        booking = serializer.save(profile=profile)

        response_data = BookingDetailSerializer(booking, context={'request': request}).data
        return Response(
            {
                'success': True,
                'message': 'Reservation created successfully. Pending payment.',
                'booking': response_data,
            },
            status=status.HTTP_201_CREATED,
        )


class GroupCheckoutView(APIView):
    """Initiate a 1–4 seat group checkout with identity, mobile, and FEFO referral checks."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]
    throttle_scope = 'checkout_attempt'

    def post(self, request):
        serializer = GroupCheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = GroupBookingService.create_group_checkout(
            profile=request.user.profile,
            mingle_id=str(data['mingle_id']),
            places=data['places'],
            guest_emails=data.get('guest_emails'),
            guest_profile_ids=[str(pid) for pid in data.get('guest_profile_ids', [])],
            booking_mode=data.get('booking_mode', 'unified'),
            terms_accepted_at=data.get('terms_accepted_at'),
            terms_version=data.get('terms_version', 'placeholder-v0'),
            sms_verification_token=data.get('sms_verification_token'),
        )
        booking = result['booking']

        if result.get('session_id', '').startswith('cs_mock_'):
            from apps.payments.views import StripeCheckoutView
            StripeCheckoutView._apply_mock_settlement(booking, result['session_id'])
            booking.refresh_from_db()

        return Response(
            {
                'success': True,
                'booking': BookingDetailSerializer(booking, context={'request': request}).data,
                'session_id': result['session_id'],
                'checkout_url': result['checkout_url'],
            },
            status=status.HTTP_201_CREATED,
        )


class InvitationDetailView(APIView):
    """Preview a held group seat invitation via `invite_token`."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def get(self, request, invite_token):
        booking = get_object_or_404(
            Booking.objects.select_related('mingle', 'mingle__venue', 'parent_booking', 'parent_booking__profile'),
            invite_token=invite_token,
        )
        if booking.invited_email and booking.invited_email.lower() != request.user.email.lower():
            return Response(
                {'success': False, 'error': {'message': 'This invitation was issued to a different email address.'}},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(
            {
                'success': True,
                'invitation': BookingDetailSerializer(booking, context={'request': request}).data,
                'host_display_name': (
                    booking.parent_booking.profile.display_name
                    if booking.parent_booking and booking.parent_booking.profile
                    else 'A mingler member'
                ),
            },
            status=status.HTTP_200_OK,
        )


class InvitationAcceptView(APIView):
    """Accept a held group seat invitation after identity and first-booking SMS checks."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def post(self, request, invite_token):
        booking = get_object_or_404(Booking, invite_token=invite_token)
        if booking.invited_email and booking.invited_email.lower() != request.user.email.lower():
            return Response(
                {'success': False, 'error': {'message': 'This invitation was issued to a different email address.'}},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = AcceptInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = GroupBookingService.accept_group_invitation(
            guest_profile=request.user.profile,
            invite_token=invite_token,
            terms_accepted_at=data.get('terms_accepted_at'),
            terms_version=data.get('terms_version', 'placeholder-v0'),
            sms_verification_token=data.get('sms_verification_token'),
        )
        if result.get('session_id', '') and str(result['session_id']).startswith('cs_mock_'):
            from apps.payments.views import StripeCheckoutView
            StripeCheckoutView._apply_mock_settlement(result['booking'], result['session_id'])
            result['booking'].refresh_from_db()
            result['status'] = result['booking'].status

        return Response(
            {
                'success': True,
                'status': result['status'],
                'checkout_url': result['checkout_url'],
                'session_id': result.get('session_id'),
                'booking': BookingDetailSerializer(result['booking'], context={'request': request}).data,
            },
            status=status.HTTP_200_OK,
        )


class AbandonCheckoutView(APIView):
    """Abandon a `checkout_pending` hold and release any reserved referral reward."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def post(self, request, id):
        booking = GroupBookingService.abandon_checkout(profile=request.user.profile, booking_id=str(id))
        return Response(
            {
                'success': True,
                'booking': BookingDetailSerializer(booking, context={'request': request}).data,
            },
            status=status.HTTP_200_OK,
        )


class MyBookingsListView(generics.ListAPIView):
    """List all reservations made by the authenticated member."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]
    serializer_class = BookingDetailSerializer
    pagination_class = StandardResultsPagination
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['status']
    ordering_fields = ['created_at', 'mingle__event_date']
    ordering = ['-created_at']

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return Booking.objects.none()
        return (
            Booking.objects.filter(profile=self.request.user.profile)
            .select_related('mingle', 'mingle__venue')
            .prefetch_related('child_bookings', 'child_bookings__profile')
            .order_by('-created_at')
        )


class BookingDetailView(generics.RetrieveAPIView):
    """Retrieve details of a specific reservation."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]
    serializer_class = BookingDetailSerializer
    lookup_field = 'id'

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return Booking.objects.none()
        if self.request.user.role == 'admin':
            return Booking.objects.all().select_related('mingle', 'mingle__venue').prefetch_related('child_bookings')
        return (
            Booking.objects.filter(profile=self.request.user.profile)
            .select_related('mingle', 'mingle__venue')
            .prefetch_related('child_bookings')
        )


class BookingCancelView(APIView):
    """Cancel an upcoming reservation and release reserved capacity."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]
    serializer_class = BookingCancelSerializer

    @extend_schema(
        request=BookingCancelSerializer,
        responses={200: BookingDetailSerializer},
        description="Cancel a reservation before event start and release seats.",
    )
    def post(self, request, id):
        serializer = BookingCancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        booking = get_object_or_404(Booking, id=id)
        cancelled_booking = BookingService.cancel_booking(booking=booking, profile=request.user.profile)

        response_data = BookingDetailSerializer(cancelled_booking, context={'request': request}).data
        return Response(
            {
                'success': True,
                'message': 'Booking cancelled successfully. Capacity released.',
                'booking': response_data,
            },
            status=status.HTTP_200_OK,
        )


class BookingCalendarView(APIView):
    """Download an RFC 5545 .ics calendar invitation for a confirmed Booking."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    @extend_schema(description="Downloads an .ics calendar event file for a confirmed Booking.")
    def get(self, request, id):
        booking = get_object_or_404(Booking.objects.select_related('mingle__venue', 'profile__user'), id=id)

        is_owner = booking.profile and booking.profile.user == request.user
        if not is_owner and request.user.role != 'admin':
            return Response(
                {'success': False, 'error': {'message': "You do not have permission to access this calendar invite."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        if booking.status != 'confirmed':
            return Response(
                {'success': False, 'error': {'message': "Calendar invites are only available for confirmed reservations."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ics_content = CalendarService.generate_ics(booking)
        response = HttpResponse(ics_content, content_type='text/calendar; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="mingler-{str(booking.id)[:8]}.ics"'
        return response
