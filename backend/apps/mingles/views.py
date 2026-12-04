"""Mingle catalog, 3-tier detail, attendees roster, waitlist, and venue proposal views."""
from django.core.exceptions import PermissionDenied, ValidationError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.bookings.models import Booking
from apps.core.pagination import StandardResultsPagination
from apps.mingles.filters import (
    MingleFilter,
    PublicSafeOrderingFilter,
    PublicSafeSearchFilter,
)
from apps.mingles.models import Mingle
from apps.mingles.serializers import (
    MingleAuthenticatedSerializer,
    MingleConfirmedSerializer,
    MingleProposalSerializer,
    MinglePublicSerializer,
    VenueMingleSerializer,
)
from apps.mingles.services import MingleProposalService, WaitlistService
from apps.users.permissions import IsActiveAccount
from apps.users.models import Profile
from apps.users.serializers import PublicProfileSerializer
from apps.users.verification_services import _calculate_age_years
from apps.venues.models import Venue
from apps.venues.permissions import IsAssignedVenueManager


class MingleListView(generics.ListAPIView):
    """Browse published & completed Mingles with 3-tier privacy serialization."""

    permission_classes = [permissions.AllowAny]
    pagination_class = StandardResultsPagination
    filter_backends = [DjangoFilterBackend, PublicSafeSearchFilter, PublicSafeOrderingFilter]
    filterset_class = MingleFilter
    ordering = ['event_date', 'start_time']

    def get_serializer_class(self):
        if self.request and self.request.user and self.request.user.is_authenticated:
            return MingleAuthenticatedSerializer
        return MinglePublicSerializer

    def get_queryset(self):
        qs = (
            Mingle.objects.filter(status__in=['published', 'completed'])
            .select_related('venue')
            .prefetch_related('bookings')
        )
        include_past = self.request.query_params.get('include_past', '').lower() in ('true', '1')
        upcoming_only = self.request.query_params.get('upcoming_only', '').lower()
        if include_past or upcoming_only in ('false', '0'):
            return qs
        return qs.filter(event_date__gte=timezone.now().date())


class MingleDetailView(generics.RetrieveAPIView):
    """Retrieve a Mingle using Public, Authenticated, or Confirmed & Settled tier."""

    permission_classes = [permissions.AllowAny]
    lookup_field = 'id'

    def get_serializer_class(self):
        user = getattr(self.request, 'user', None)
        if not user or not user.is_authenticated:
            return MinglePublicSerializer

        mingle_id = self.kwargs.get('id')
        has_settled = Booking.objects.filter(
            mingle_id=mingle_id,
            profile__user=user,
            status='confirmed',
            captured_at__isnull=False,
        ).exists()
        if has_settled or user.is_staff or user.role == 'admin':
            return MingleConfirmedSerializer
        return MingleAuthenticatedSerializer

    def get_queryset(self):
        return (
            Mingle.objects.filter(status__in=['published', 'completed'])
            .select_related('venue')
            .prefetch_related('bookings')
        )


class MingleAttendeesView(APIView):
    """Authenticated attendee roster (settled confirmed active accounts; preserves silent disconnects)."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    @extend_schema(
        responses={200: PublicProfileSerializer(many=True)},
        description="Returns list of confirmed attendee profiles for this Mingle (UK GDPR sanitized).",
    )
    def get(self, request, id):
        mingle = get_object_or_404(Mingle, id=id, status__in=['published', 'completed'])

        attendee_profiles = (
            Profile.objects.filter(
                bookings__mingle=mingle,
                bookings__status='confirmed',
                bookings__captured_at__isnull=False,
                user__account_status='active',
            )
            .distinct()
            .order_by('display_name')
        )

        serializer = PublicProfileSerializer(attendee_profiles, many=True)
        return Response(
            {
                'success': True,
                'mingle_id': str(mingle.id),
                'mingle_title': mingle.title,
                'attendees_count': attendee_profiles.count(),
                'attendees': serializer.data,
            },
            status=status.HTTP_200_OK,
        )


class MingleWaitlistView(APIView):
    """Join or leave a Mingle waitlist (requires DOB in mingle age range)."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def post(self, request, id):
        mingle = get_object_or_404(Mingle, id=id, status='published')
        profile = request.user.profile
        if not profile.date_of_birth:
            return Response(
                {'success': False, 'error': {'message': 'Date of birth is required to join the waitlist.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        age = _calculate_age_years(profile.date_of_birth, on_date=mingle.event_date)
        if age < mingle.age_min or age > mingle.age_max:
            return Response(
                {'success': False, 'error': {'message': f'This mingle is for ages {mingle.age_min}–{mingle.age_max}.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        entry = WaitlistService.join_waitlist(profile=profile, mingle=mingle)
        return Response(
            {'success': True, 'waitlist_id': str(entry.id), 'mingle_id': str(mingle.id)},
            status=status.HTTP_201_CREATED,
        )

    def delete(self, request, id):
        mingle = get_object_or_404(Mingle, id=id)
        WaitlistService.leave_waitlist(profile=request.user.profile, mingle=mingle)
        return Response({'success': True}, status=status.HTTP_200_OK)


class MingleProposalCreateView(APIView):
    """Submit a Mingle experience proposal for founder review."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount, IsAssignedVenueManager]

    @extend_schema(
        tags=['Mingles'],
        summary='Submit a Mingle Proposal',
        request=MingleProposalSerializer,
        responses={201: MingleProposalSerializer},
    )
    def post(self, request):
        serializer = MingleProposalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            mingle = MingleProposalService.submit_proposal(
                user=request.user,
                validated_data=serializer.validated_data,
            )
            data = MingleProposalSerializer(mingle).data
            return Response(
                {**data, 'success': True, 'mingle': data},
                status=status.HTTP_201_CREATED,
            )
        except ValidationError as e:
            return Response({'success': False, 'error': {'message': str(e)}}, status=status.HTTP_400_BAD_REQUEST)
        except PermissionDenied as e:
            return Response({'success': False, 'error': {'message': str(e)}}, status=status.HTTP_403_FORBIDDEN)


class VenueMingleListView(generics.ListAPIView):
    """List all mingles for a specific venue (for venue manager dashboard)."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount, IsAssignedVenueManager]
    serializer_class = VenueMingleSerializer
    pagination_class = StandardResultsPagination
    queryset = Mingle.objects.none()

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return Mingle.objects.none()
        venue_id = self.kwargs.get('venue_id')
        venue = get_object_or_404(Venue, id=venue_id)
        self.check_object_permissions(self.request, venue)
        return (
            Mingle.objects.filter(venue=venue)
            .select_related('venue')
            .prefetch_related('bookings')
            .order_by('-event_date', '-start_time')
        )
