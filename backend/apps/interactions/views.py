"""Views for post-mingle feedback, venue reviews, attendee selections, and connections."""
from django.db.models import Q
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.interactions.models import Connection, Feedback, VenueReview
from apps.interactions.permissions import HasConfirmedAttendance
from apps.interactions.serializers import (
    ConnectionSerializer,
    FeedbackSerializer,
    MingleSelectionSerializer,
    VenueReviewSerializer,
)
from apps.interactions.services import MatchingService
from apps.mingles.models import Mingle
from apps.venues.models import Venue


class MingleFeedbackCreateView(APIView):
    """Submit post-mingle experience feedback.

    Attendance-gated: only confirmed attendees can submit feedback (Fixes Base44 Defect #4).
    """

    permission_classes = [permissions.IsAuthenticated, HasConfirmedAttendance]

    @extend_schema(
        tags=['Interactions'],
        summary='Submit Mingle Experience Feedback',
        description='Submits 1-5 star rating and feedback for a Mingle. Requires confirmed attendance.',
        request=FeedbackSerializer,
        responses={
            201: FeedbackSerializer,
            400: OpenApiResponse(description='Feedback already submitted or validation error.'),
            403: OpenApiResponse(description='User did not hold a confirmed ticket for this Mingle.'),
            404: OpenApiResponse(description='Mingle not found.'),
        },
    )
    def post(self, request, id):
        try:
            mingle = Mingle.objects.get(id=id)
        except Mingle.DoesNotExist:
            return Response({'error': {'message': "Mingle experience not found."}}, status=status.HTTP_404_NOT_FOUND)

        profile = request.user.profile
        if Feedback.objects.filter(mingle=mingle, author=profile).exists():
            return Response(
                {'error': {'message': "You have already submitted feedback for this experience."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = FeedbackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        feedback = serializer.save(author=profile, mingle=mingle)

        return Response(
            {
                'success': True,
                'message': "Thank you! Your feedback has been recorded.",
                'feedback': FeedbackSerializer(feedback).data,
            },
            status=status.HTTP_201_CREATED,
        )


class VenueReviewCreateView(APIView):
    """List or submit reviews for a London Venue (Fixes Base44 Defect #7 by maintaining 3NF)."""

    def get_permissions(self):
        if self.request.method in permissions.SAFE_METHODS:
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated()]

    @extend_schema(
        tags=['Interactions'],
        summary='List Venue Reviews',
        description='Returns all reviews for a venue in London.',
        responses={200: VenueReviewSerializer(many=True)},
    )
    def get(self, request, slug):
        try:
            venue = Venue.objects.get(slug=slug)
        except Venue.DoesNotExist:
            try:
                venue = Venue.objects.get(id=slug)
            except (Venue.DoesNotExist, ValueError):
                return Response({'error': {'message': "Venue not found."}}, status=status.HTTP_404_NOT_FOUND)

        reviews = VenueReview.objects.filter(venue=venue).order_by('-created_at')
        serializer = VenueReviewSerializer(reviews, many=True)
        return Response(
            {
                'success': True,
                'venue_id': str(venue.id),
                'venue_name': venue.name,
                'count': reviews.count(),
                'results': serializer.data,
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=['Interactions'],
        summary='Submit Venue Review',
        description='Submits a 1-5 star review for a venue in London.',
        request=VenueReviewSerializer,
        responses={
            201: VenueReviewSerializer,
            400: OpenApiResponse(description='Review already submitted or validation error.'),
            404: OpenApiResponse(description='Venue not found.'),
        },
    )
    def post(self, request, slug):
        try:
            venue = Venue.objects.get(slug=slug)
        except Venue.DoesNotExist:
            try:
                venue = Venue.objects.get(id=slug)
            except (Venue.DoesNotExist, ValueError):
                return Response({'error': {'message': "Venue not found."}}, status=status.HTTP_404_NOT_FOUND)

        profile = request.user.profile
        if VenueReview.objects.filter(venue=venue, author=profile).exists():
            return Response(
                {'error': {'message': "You have already reviewed this venue."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = VenueReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        review = serializer.save(author=profile, venue=venue)

        return Response(
            {
                'success': True,
                'message': "Venue review published successfully.",
                'review': VenueReviewSerializer(review).data,
            },
            status=status.HTTP_201_CREATED,
        )


class MingleSelectionCreateView(APIView):
    """Submit attendee selections for mutual matching after a Mingle.

    Attendance-gated: only confirmed attendees can submit selections.
    """

    permission_classes = [permissions.IsAuthenticated, HasConfirmedAttendance]

    @extend_schema(
        tags=['Interactions'],
        summary='Submit Post-Mingle Attendee Selections',
        description='Submit interest selections for other attendees. When mutual, a Connection is automatically created.',
        request=MingleSelectionSerializer,
        responses={
            200: OpenApiResponse(description='Selections evaluated and mutual connections formed if matched.'),
            403: OpenApiResponse(description='User did not hold a confirmed ticket for this Mingle.'),
            404: OpenApiResponse(description='Mingle not found.'),
        },
    )
    def post(self, request, id):
        try:
            mingle = Mingle.objects.get(id=id)
        except Mingle.DoesNotExist:
            return Response({'error': {'message': "Mingle experience not found."}}, status=status.HTTP_404_NOT_FOUND)

        serializer = MingleSelectionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        target_ids = serializer.validated_data['target_profile_ids']
        recorded, matches = MatchingService.record_selections_and_evaluate(
            mingle=mingle,
            selector_profile=request.user.profile,
            target_profile_ids=target_ids,
        )

        return Response(
            {
                'success': True,
                'message': "Selections submitted successfully.",
                'selections_recorded': recorded,
                'new_mutual_connections': matches,
            },
            status=status.HTTP_200_OK,
        )


class ConnectionListView(generics.ListAPIView):
    """List all mutual Connections formed for the authenticated member."""

    serializer_class = ConnectionSerializer
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=['Interactions'],
        summary='List My Mutual Connections',
        description='Retrieves all mutual Connections formed from completed Mingles.',
    )
    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return Connection.objects.none()

        profile = self.request.user.profile
        return Connection.objects.filter(
            Q(profile_a=profile) | Q(profile_b=profile),
            is_disconnected=False,
        ).select_related('mingle', 'profile_a', 'profile_b').order_by('-created_at')


class ConnectionCelebrateView(APIView):
    """Mark a mutual connection as celebrated."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=['Interactions'],
        summary='Mark Connection Celebrated',
        description='Marks the connection celebration screen as viewed by the member.',
        request=None,
        responses={200: OpenApiResponse(description="Connection marked as celebrated.")},
    )
    def post(self, request, id):
        profile = request.user.profile
        try:
            connection = Connection.objects.get(
                Q(id=id) & (Q(profile_a=profile) | Q(profile_b=profile))
            )
        except Connection.DoesNotExist:
            return Response({'error': {'message': "Connection not found."}}, status=status.HTTP_404_NOT_FOUND)

        connection.is_celebrated = True
        connection.save(update_fields=['is_celebrated', 'updated_at'])

        return Response({'success': True, 'is_celebrated': True}, status=status.HTTP_200_OK)


class ConnectionDisconnectView(APIView):
    """Silently disconnect a Connection without notifying the other member."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, id):
        from apps.interactions.services import ConnectionSafetyService
        ConnectionSafetyService.disconnect_connection(
            actor_profile=request.user.profile,
            connection_id=str(id),
        )
        return Response({'success': True, 'disconnected': True}, status=status.HTTP_200_OK)


class ConnectionSharingView(APIView):
    """Toggle `share_future_bookings` on an active Connection."""

    permission_classes = [permissions.IsAuthenticated]

    def patch(self, request, id):
        profile = request.user.profile
        conn = Connection.objects.filter(
            Q(id=id) & (Q(profile_a=profile) | Q(profile_b=profile)),
            is_disconnected=False,
        ).first()
        if not conn:
            return Response({'error': {'message': 'Connection not found.'}}, status=status.HTTP_404_NOT_FOUND)
        share_val = bool(request.data.get('share_future_bookings', False))
        conn.share_future_bookings = share_val
        conn.save(update_fields=['share_future_bookings', 'updated_at'])
        return Response({'success': True, 'share_future_bookings': conn.share_future_bookings})


class FriendListView(APIView):
    """List accepted friends and pending incoming/outgoing friend requests."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.interactions.models import FriendRequest
        from apps.interactions.serializers import FriendRequestSerializer
        from apps.interactions.services import SocialSafetyPolicy
        from apps.users.serializers import PublicProfileSerializer

        profile = request.user.profile
        accepted = FriendRequest.objects.filter(
            Q(sender=profile) | Q(receiver=profile),
            status='accepted',
        ).select_related('sender__user', 'receiver__user')

        friends = []
        seen_ids = set()
        for req in accepted:
            other = req.receiver if req.sender_id == profile.id else req.sender
            if (
                other.id not in seen_ids
                and getattr(other.user, 'account_status', 'active') == 'active'
                and not SocialSafetyPolicy.is_disconnected(profile, other)
            ):
                seen_ids.add(other.id)
                friends.append(other)

        incoming = FriendRequest.objects.filter(
            receiver=profile,
            status='pending',
        ).select_related('sender', 'receiver')

        outgoing = FriendRequest.objects.filter(
            sender=profile,
            status='pending',
        ).select_related('sender', 'receiver')

        return Response(
            {
                'success': True,
                'friends': PublicProfileSerializer(friends, many=True, context={'request': request}).data,
                'incoming_requests': FriendRequestSerializer(incoming, many=True, context={'request': request}).data,
                'outgoing_requests': FriendRequestSerializer(outgoing, many=True, context={'request': request}).data,
            },
            status=status.HTTP_200_OK,
        )


class FriendSearchView(APIView):
    """Search active verified members by display name or exact email (rate-limited)."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'friend_search'

    def get(self, request):
        from apps.users.models import Profile
        from apps.users.serializers import PublicProfileSerializer
        from apps.interactions.services import SocialSafetyPolicy

        q = (request.query_params.get('q') or '').strip()
        if len(q) < 2:
            return Response({'success': True, 'results': []})

        profile = request.user.profile
        candidates = (
            Profile.objects.select_related('user')
            .filter(user__account_status='active')
            .exclude(id=profile.id)
            .filter(Q(display_name__icontains=q) | Q(user__email__iexact=q))[:10]
        )
        safe_results = [p for p in candidates if not SocialSafetyPolicy.is_disconnected(profile, p)]
        serialized = PublicProfileSerializer(safe_results, many=True, context={'request': request}).data
        for idx, p in enumerate(safe_results):
            serialized[idx]['is_connected_friend'] = SocialSafetyPolicy.are_connected_friends(profile, p)
            serialized[idx]['matched_by_email'] = p.user.email.lower() == q.lower()
        return Response(
            {
                'success': True,
                'results': serialized,
            }
        )


class FriendRequestCreateView(APIView):
    """Send a friend request to another active member by `to_profile_id` or `target_email`."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        import hashlib
        from django.conf import settings
        from django.core.cache import cache
        from django.core.mail import send_mail
        from apps.interactions.serializers import FriendRequestSerializer
        from apps.interactions.services import FriendshipService, SocialSafetyPolicy
        from apps.notifications.models import Notification
        from apps.users.models import Profile

        sender_profile = request.user.profile
        target_email = (request.data.get('target_email') or '').strip().lower()
        to_profile_id = request.data.get('to_profile_id')

        if target_email:
            if target_email == request.user.email.lower():
                return Response(
                    {'error': {'message': 'You cannot send a friend request to yourself.'}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            to_profile = (
                Profile.objects.select_related('user')
                .filter(user__email__iexact=target_email, user__account_status='active')
                .first()
            )
            if to_profile and not SocialSafetyPolicy.is_disconnected(sender_profile, to_profile):
                req = FriendshipService.send_request(from_profile=sender_profile, to_profile=to_profile)
                Notification.objects.create(
                    recipient=to_profile.user,
                    actor=request.user,
                    notification_type='friend_request',
                    title=f"{sender_profile.display_name or 'A mingler'} sent you a friend request",
                    message="Open My Connections to accept or decline.",
                    action_url="/my-mingler?tab=connections",
                )
                return Response(
                    {
                        'success': True,
                        'status': 'request_dispatched',
                        'matched_member': True,
                        'message': f"Friend request sent to {to_profile.display_name}!",
                        'friend_request': FriendRequestSerializer(req).data,
                    },
                    status=status.HTTP_201_CREATED,
                )

            # Unregistered email -> send 30-day throttled join invitation email
            email_hash = hashlib.sha256(target_email.encode()).hexdigest()
            cache_key = f"external_invite_sent:{email_hash}"
            if not cache.get(cache_key):
                cache.set(cache_key, True, timeout=30 * 86400)
                frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
                ref_param = (
                    f"?ref={sender_profile.referral_code}"
                    if getattr(sender_profile, 'referral_code', '')
                    else ''
                )
                from apps.notifications.email_branding import render_plain_text_as_branded_email

                invite_subject = f"{sender_profile.display_name or 'Your friend'} invited you to join mingler"
                invite_body = (
                    f"Hello,\n\n{sender_profile.display_name or 'Your friend'} wants to attend "
                    f"London Mingles with you on mingler — The Physical Social Network.\n\n"
                    f"Create your free account here: {frontend_url}/browse{ref_param}\n\n— mingler"
                )
                invite_html = render_plain_text_as_branded_email(
                    heading=invite_subject,
                    text_body=invite_body,
                    badge="You're Invited",
                    cta_label="Join mingler",
                    cta_url=f"{frontend_url}/browse{ref_param}",
                )
                try:
                    send_mail(
                        subject=invite_subject,
                        message=invite_body,
                        from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'hello@mingler.co.uk'),
                        recipient_list=[target_email],
                        html_message=invite_html,
                        fail_silently=True,
                    )
                except Exception:
                    pass

            return Response(
                {
                    'success': True,
                    'status': 'request_dispatched',
                    'matched_member': False,
                    'message': (
                        "If this email is registered on mingler, your friend request has been delivered; "
                        "otherwise we've emailed them an invitation to join you!"
                    ),
                },
                status=status.HTTP_200_OK,
            )

        to_profile = Profile.objects.select_related('user').filter(id=to_profile_id).first()
        if not to_profile:
            return Response({'error': {'message': 'Member not found.'}}, status=status.HTTP_404_NOT_FOUND)
        req = FriendshipService.send_request(from_profile=sender_profile, to_profile=to_profile)
        Notification.objects.create(
            recipient=to_profile.user,
            actor=request.user,
            notification_type='friend_request',
            title=f"{sender_profile.display_name or 'A mingler'} sent you a friend request",
            message="Open My Connections to accept or decline.",
            action_url="/my-mingler?tab=connections",
        )
        return Response(
            {'success': True, 'friend_request': FriendRequestSerializer(req).data},
            status=status.HTTP_201_CREATED,
        )


class FriendRequestRespondView(APIView):
    """Accept or decline a pending friend request."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, id):
        from apps.interactions.serializers import FriendRequestSerializer
        from apps.interactions.services import FriendshipService
        from apps.notifications.models import Notification

        req = FriendshipService.respond_to_request(
            recipient_profile=request.user.profile,
            request_id=str(id),
            action=request.data.get('action', ''),
        )
        if req.status == 'accepted':
            Notification.objects.create(
                recipient=req.sender.user,
                actor=request.user,
                notification_type='friend_accepted',
                title=f"{request.user.profile.display_name or 'Your friend'} accepted your friend request!",
                message="You can now book mingles together or split group tickets.",
                action_url="/my-mingler?tab=connections",
            )
        return Response({'success': True, 'friend_request': FriendRequestSerializer(req).data})


class SafetyReportCreateView(APIView):
    """Submit a member safety report (with optional silent disconnect)."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from apps.interactions.serializers import SafetyReportSerializer
        from apps.interactions.services import ConnectionSafetyService
        from apps.users.models import Profile

        reported_id = request.data.get('reported_profile_id') or request.data.get('reported_profile')
        reported = Profile.objects.filter(id=reported_id).first()
        if not reported:
            return Response({'error': {'message': 'Reported profile not found.'}}, status=status.HTTP_404_NOT_FOUND)

        mingle = None
        if request.data.get('mingle_id') or request.data.get('mingle'):
            mingle = Mingle.objects.filter(id=request.data.get('mingle_id') or request.data.get('mingle')).first()

        report = ConnectionSafetyService.submit_safety_report(
            reporter_profile=request.user.profile,
            reported_profile=reported,
            category=request.data.get('reason') or request.data.get('category', 'other'),
            description=request.data.get('details') or request.data.get('description', ''),
            mingle=mingle,
            also_disconnect=bool(request.data.get('also_disconnect', False)),
        )
        return Response(
            {'success': True, 'report': SafetyReportSerializer(report).data},
            status=status.HTTP_201_CREATED,
        )


class PendingFeedbackPromptView(APIView):
    """Returns the user's most recent completed Mingle awaiting feedback + incoming selection signal."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from datetime import timedelta
        from django.utils import timezone
        from apps.bookings.models import Booking
        from apps.interactions.models import Feedback, MingleSelection

        profile = request.user.profile
        cutoff_date = timezone.now().date() - timedelta(days=30)

        completed_bookings = (
            Booking.objects.select_related('mingle')
            .filter(
                profile=profile,
                status='confirmed',
                captured_at__isnull=False,
                is_known_no_show=False,
                mingle__status='completed',
                mingle__event_date__gte=cutoff_date,
            )
            .order_by('-mingle__event_date')
        )

        reviewed_ids = set(
            Feedback.objects.filter(author=profile).values_list('mingle_id', flat=True)
        )

        for b in completed_bookings:
            if b.mingle_id in reviewed_ids:
                continue
            has_incoming_selection = MingleSelection.objects.filter(
                mingle_id=b.mingle_id,
                target=profile,
            ).exists()
            return Response({
                'success': True,
                'pending': {
                    'mingle_id': str(b.mingle_id),
                    'mingle_title': b.mingle.title,
                    'event_date': b.mingle.event_date.isoformat(),
                    'has_incoming_selection': has_incoming_selection,
                },
            })

        return Response({'success': True, 'pending': None})


class ConnectionNotificationsView(APIView):
    """Toggle whether a connected Mingler receives notifications about the caller's upcoming Mingles."""

    permission_classes = [permissions.IsAuthenticated]

    def patch(self, request, id):
        from django.db.models import Q
        from apps.interactions.models import Connection

        profile = request.user.profile
        conn = (
            Connection.objects.filter(id=id, disconnected_at__isnull=True)
            .filter(Q(profile_a=profile) | Q(profile_b=profile))
            .first()
        )
        if not conn:
            return Response(
                {'error': {'message': 'Connection not found.'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        enabled = bool(request.data.get('notify_on_my_events', True))
        if conn.profile_a_id == profile.id:
            conn.notify_profile_a_events = enabled
            conn.save(update_fields=['notify_profile_a_events', 'updated_at'])
        else:
            conn.notify_profile_b_events = enabled
            conn.save(update_fields=['notify_profile_b_events', 'updated_at'])

        return Response({
            'success': True,
            'connection_id': str(conn.id),
            'notify_on_my_events': enabled,
        })
