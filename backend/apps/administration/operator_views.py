"""Extended Operator Management & Analytics Views for the Standalone Mingler Admin Console."""
from decimal import Decimal
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.administration.analytics_service import AnalyticsService
from apps.administration.models import AdminAuditLog
from apps.administration.services import (
    AdminAuditService,
    AdminBookingOperatorService,
    AdminReferralOperatorService,
)
from apps.bookings.models import Booking
from apps.core.models import PartnerEnquiry, SupportEnquiry
from apps.core.permissions import IsPlatformAdmin
from apps.interactions.models import Feedback, SafetyReport
from apps.mingles.models import Mingle, MingleWaitlist
from apps.notifications.models import NotificationDeliveryLog
from apps.referrals.models import ReferralReward
from apps.referrals.serializers import ReferralRewardSerializer
from apps.users.models import Profile
from apps.venues.models import Venue


class AdminAnalyticsCohortsView(APIView):
    """Read-only retention cohorts, mutual connections, ratings, and partner venue payouts."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        data = AnalyticsService.get_cohorts_and_venues(
            days=request.query_params.get('days'),
            venue_id=request.query_params.get('venue_id'),
            experience_type=request.query_params.get('experience_type'),
        )
        return Response({'success': True, **data})


class AdminActionCenterView(APIView):
    """Real-time operational queue counters for Admin Sidebar badges and Founder Action Center."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        return Response({'success': True, 'counts': AnalyticsService.get_action_center()})


class AdminMingleRosterView(APIView):
    """Full booking roster, 24h holds, known no-show status, and waitlist for a specific Mingle."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request, id):
        mingle = get_object_or_404(Mingle.objects.select_related('venue'), id=id)
        bookings = (
            Booking.objects.filter(mingle=mingle)
            .select_related('profile__user', 'parent_booking__profile', 'payment', 'no_show_marked_by')
            .order_by('-created_at')
        )
        waitlist = (
            MingleWaitlist.objects.filter(mingle=mingle)
            .select_related('profile__user')
            .order_by('created_at')
        )

        return Response({
            'success': True,
            'mingle': {
                'id': str(mingle.id),
                'title': mingle.title,
                'status': mingle.status,
                'event_date': mingle.event_date.isoformat(),
                'capacity': mingle.capacity,
                'min_attendance': mingle.min_attendance,
            },
            'bookings': [
                {
                    'id': str(b.id),
                    'status': b.status,
                    'settlement_mode': b.settlement_mode,
                    'places_booked': b.places_booked,
                    'unit_price': str(b.unit_price),
                    'booking_fee': str(b.booking_fee),
                    'discount_amount': str(b.discount_amount),
                    'total_amount': str(b.total_amount),
                    'profile_id': str(b.profile_id) if b.profile_id else None,
                    'display_name': b.profile.display_name if b.profile_id else (b.invited_email or 'Invited Guest'),
                    'email': b.profile.user.email if b.profile_id else b.invited_email,
                    'invited_email': b.invited_email,
                    'parent_booking_id': str(b.parent_booking_id) if b.parent_booking_id else None,
                    'hold_expires_at': b.hold_expires_at.isoformat() if b.hold_expires_at else None,
                    'captured_at': b.captured_at.isoformat() if b.captured_at else None,
                    'is_known_no_show': b.is_known_no_show,
                    'no_show_reason': b.no_show_reason,
                    'no_show_marked_by': b.no_show_marked_by.email if b.no_show_marked_by_id else None,
                    'no_show_marked_at': b.no_show_marked_at.isoformat() if b.no_show_marked_at else None,
                    'created_at': b.created_at.isoformat(),
                }
                for b in bookings
            ],
            'waitlist': [
                {
                    'id': str(w.id),
                    'profile_id': str(w.profile_id),
                    'display_name': w.profile.display_name,
                    'email': w.profile.user.email,
                    'notified_at': w.notified_at.isoformat() if w.notified_at else None,
                    'created_at': w.created_at.isoformat(),
                }
                for w in waitlist
            ],
        })


class AdminMingleDuplicateView(APIView):
    """Clone an existing Mingle as a new draft (+7 days) for fast recurring event creation."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        from datetime import timedelta
        from apps.administration.serializers import AdminMingleOperatorSerializer

        src = get_object_or_404(Mingle, id=id)
        clone = Mingle.objects.create(
            venue=src.venue,
            title=f"{src.title} (Copy)",
            description=src.description,
            experience_type=src.experience_type,
            event_date=src.event_date + timedelta(days=7),
            start_time=src.start_time,
            duration_minutes=src.duration_minutes,
            ticket_price=src.ticket_price,
            capacity=src.capacity,
            min_attendance=src.min_attendance,
            age_min=src.age_min,
            age_max=src.age_max,
            hero_image=src.hero_image,
            cancellation_cutoff_hours=src.cancellation_cutoff_hours,
            is_curated=src.is_curated,
            curated_margin_type=src.curated_margin_type,
            curated_margin_value=src.curated_margin_value,
            booking_fee_enabled=src.booking_fee_enabled,
            referral_earn_enabled=src.referral_earn_enabled,
            referral_redeem_enabled=src.referral_redeem_enabled,
            intent_tags=list(src.intent_tags or []),
            gender_target=src.gender_target,
            gender_tolerance=src.gender_tolerance,
            host_attending=src.host_attending,
            host_user=src.host_user,
            contact_name=src.contact_name,
            contact_email=src.contact_email,
            contact_phone=src.contact_phone,
            meeting_point=src.meeting_point,
            arrival_instructions=src.arrival_instructions,
            status='draft',
        )
        AdminAuditService.log(
            actor=request.user,
            action_type='mingle.duplicate',
            target_type='Mingle',
            target_id=clone.id,
            target_label=clone.title,
            reason=f'Cloned from {src.id}',
        )
        return Response(
            {'success': True, 'mingle': AdminMingleOperatorSerializer(clone).data},
            status=status.HTTP_201_CREATED,
        )


class AdminBookingListView(APIView):
    """Searchable ledger of bookings, 24h invitation holds, refunds, and waitlist summary."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = (
            Booking.objects.select_related('mingle__venue', 'profile__user', 'parent_booking__profile', 'payment')
            .order_by('-created_at')
        )
        status_param = (request.query_params.get('status') or '').strip()
        mingle_id = (request.query_params.get('mingle_id') or '').strip()
        search = (request.query_params.get('q') or '').strip()

        if status_param == 'holds':
            qs = qs.filter(status__in=['pending', 'pending_guest_verification', 'checkout_pending', 'provisional_hold'])
        elif status_param == 'no_show':
            qs = qs.filter(is_known_no_show=True)
        elif status_param:
            qs = qs.filter(status=status_param)

        if mingle_id:
            qs = qs.filter(mingle_id=mingle_id)
        if search:
            qs = qs.filter(
                Q(mingle__title__icontains=search)
                | Q(profile__display_name__icontains=search)
                | Q(profile__user__email__icontains=search)
                | Q(invited_email__icontains=search)
            )

        summary_agg = Booking.objects.aggregate(
            total_records=Count('id'),
            confirmed_places=Count('id', filter=Q(status='confirmed', captured_at__isnull=False)),
            active_holds=Count('id', filter=Q(status__in=['pending', 'pending_guest_verification'])),
            known_no_shows=Count('id', filter=Q(is_known_no_show=True)),
            refunded_count=Count('id', filter=Q(status='refunded')),
        )
        unique_people = (
            Booking.objects.filter(status='confirmed', captured_at__isnull=False, profile__isnull=False)
            .values('profile_id')
            .distinct()
            .count()
        )
        waitlist_total = MingleWaitlist.objects.count()

        items = list(qs[:150])
        return Response({
            'success': True,
            'summary': {
                **summary_agg,
                'unique_people': unique_people,
                'waitlist_total': waitlist_total,
            },
            'results': [
                {
                    'id': str(b.id),
                    'mingle_id': str(b.mingle_id),
                    'mingle_title': b.mingle.title,
                    'mingle_date': b.mingle.event_date.isoformat(),
                    'mingle_status': b.mingle.status,
                    'venue_name': b.mingle.venue.name if b.mingle.venue else '',
                    'status': b.status,
                    'settlement_mode': b.settlement_mode,
                    'places_booked': b.places_booked,
                    'unit_price': str(b.unit_price),
                    'booking_fee': str(b.booking_fee),
                    'discount_amount': str(b.discount_amount),
                    'total_amount': str(b.total_amount),
                    'profile_id': str(b.profile_id) if b.profile_id else None,
                    'display_name': b.profile.display_name if b.profile_id else (b.invited_email or 'Invited Guest'),
                    'email': b.profile.user.email if b.profile_id else b.invited_email,
                    'invited_email': b.invited_email,
                    'parent_booking_id': str(b.parent_booking_id) if b.parent_booking_id else None,
                    'hold_expires_at': b.hold_expires_at.isoformat() if b.hold_expires_at else None,
                    'captured_at': b.captured_at.isoformat() if b.captured_at else None,
                    'is_known_no_show': b.is_known_no_show,
                    'no_show_reason': b.no_show_reason,
                    'payment_status': b.payment.payment_status if hasattr(b, 'payment') and b.payment else None,
                    'amount_refunded': str(b.payment.amount_refunded) if hasattr(b, 'payment') and b.payment else '0.00',
                    'created_at': b.created_at.isoformat(),
                }
                for b in items
            ],
        })


class AdminBookingNoShowView(APIView):
    """Audited operator toggle for Known No-Show on a settled confirmed booking."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        booking = get_object_or_404(Booking.objects.select_related('mingle', 'profile'), id=id)
        is_no_show = bool(request.data.get('is_known_no_show', True))
        reason = str(request.data.get('reason') or '')
        updated = AdminBookingOperatorService.toggle_known_no_show(
            booking=booking,
            is_no_show=is_no_show,
            reason=reason,
            admin_user=request.user,
        )
        return Response({
            'success': True,
            'booking_id': str(updated.id),
            'is_known_no_show': updated.is_known_no_show,
            'no_show_reason': updated.no_show_reason,
        })


class AdminBookingRefundOverrideView(APIView):
    """Compassionate / operator manual refund & cancellation override."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        booking = get_object_or_404(Booking.objects.select_related('mingle', 'profile'), id=id)
        reason = str(request.data.get('reason') or '')
        updated = AdminBookingOperatorService.manual_refund_or_cancel(
            booking=booking,
            reason=reason,
            admin_user=request.user,
        )
        return Response({
            'success': True,
            'booking_id': str(updated.id),
            'status': updated.status,
        })


class AdminBookingExtendHoldView(APIView):
    """Extend an active 24h invitation hold by +12h/+24h (clamped to event_start - 1h)."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        booking = get_object_or_404(Booking.objects.select_related('mingle', 'profile'), id=id)
        extra_hours = int(request.data.get('extra_hours') or 12)
        reason = str(request.data.get('reason') or '')
        updated = AdminBookingOperatorService.extend_invitation_hold(
            booking=booking,
            extra_hours=extra_hours,
            reason=reason,
            admin_user=request.user,
        )
        return Response({
            'success': True,
            'booking_id': str(updated.id),
            'hold_expires_at': updated.hold_expires_at.isoformat() if updated.hold_expires_at else None,
        })


class AdminVenueListCreateView(APIView):
    """Full partner venues directory + create endpoint for operators."""

    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        venues = Venue.objects.all().order_by('name')
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(v.id),
                    'name': v.name,
                    'slug': v.slug,
                    'category': v.category,
                    'area': v.area,
                    'address': v.address,
                    'postcode': v.postcode,
                    'description': v.description,
                    'hero_image': (
                        v.hero_image.name
                        if v.hero_image and str(v.hero_image.name).startswith(('http://', 'https://', '/'))
                        else (request.build_absolute_uri(v.hero_image.url) if v.hero_image else None)
                    ),
                    'status': v.status,
                    'commission_rate': float(v.commission_rate),
                    'mingles_count': v.mingles.count(),
                    'created_at': v.created_at.isoformat(),
                }
                for v in venues
            ],
        })

    def post(self, request):
        name = (request.data.get('name') or '').strip()
        if not name:
            return Response({'error': {'message': 'Venue name is required.'}}, status=status.HTTP_400_BAD_REQUEST)
        venue = Venue.objects.create(
            name=name,
            category=(request.data.get('category') or 'Experience Studio').strip(),
            area=(request.data.get('area') or 'London').strip(),
            address=(request.data.get('address') or '').strip(),
            postcode=(request.data.get('postcode') or '').strip(),
            description=(request.data.get('description') or '').strip(),
            status=request.data.get('status') or 'approved',
            commission_rate=Decimal(str(request.data.get('commission_rate') or '10.00')),
        )
        if 'hero_image' in request.FILES:
            venue.hero_image = request.FILES['hero_image']
            venue.save(update_fields=['hero_image'])
        elif isinstance(request.data.get('hero_image'), str) and request.data.get('hero_image').strip():
            venue.hero_image = request.data.get('hero_image').strip()
            venue.save(update_fields=['hero_image'])

        AdminAuditService.log(
            actor=request.user,
            action_type='venue.create',
            target_type='Venue',
            target_id=venue.id,
            target_label=venue.name,
            reason='Created via Admin Console',
        )
        return Response({'success': True, 'id': str(venue.id), 'name': venue.name}, status=status.HTTP_201_CREATED)


class AdminVenueDetailView(APIView):
    """Edit partner venue details, status, or commercial commission rate."""

    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def patch(self, request, id):
        venue = get_object_or_404(Venue, id=id)
        prev_comm = float(venue.commission_rate)
        prev_status = venue.status

        for field in ('name', 'category', 'area', 'address', 'postcode', 'description', 'status'):
            if field in request.data:
                setattr(venue, field, str(request.data[field]).strip())
        if 'commission_rate' in request.data:
            venue.commission_rate = Decimal(str(request.data['commission_rate']))
        if 'hero_image' in request.FILES:
            venue.hero_image = request.FILES['hero_image']
        elif isinstance(request.data.get('hero_image'), str) and request.data.get('hero_image').strip():
            venue.hero_image = request.data.get('hero_image').strip()

        venue.save()
        AdminAuditService.log(
            actor=request.user,
            action_type='venue.update',
            target_type='Venue',
            target_id=venue.id,
            target_label=venue.name,
            reason=str(request.data.get('reason') or 'Updated venue profile'),
            metadata={
                'before': {'commission_rate': prev_comm, 'status': prev_status},
                'after': {'commission_rate': float(venue.commission_rate), 'status': venue.status},
            },
        )
        return Response({
            'success': True,
            'id': str(venue.id),
            'name': venue.name,
            'status': venue.status,
            'commission_rate': float(venue.commission_rate),
        })

    def delete(self, request, id):
        from django.db import transaction
        from django.db.models.deletion import ProtectedError

        venue = get_object_or_404(Venue, id=id)
        cascade = str(request.query_params.get('cascade', '')).lower() in ('1', 'true', 'yes')
        active_statuses = ('confirmed', 'pending', 'awaiting_payment', 'pending_invitee')

        linked_mingles = Mingle.objects.filter(venue=venue)
        linked_count = linked_mingles.count()
        active_bookings = Booking.objects.filter(
            mingle__venue=venue, status__in=active_statuses
        ).count()

        if active_bookings > 0:
            return Response(
                {
                    'success': False,
                    'error': (
                        f"Cannot delete '{venue.name}' because its Mingles have {active_bookings} active "
                        f"booking{'s' if active_bookings != 1 else ''}. Cancel or refund those bookings first."
                    ),
                },
                status=status.HTTP_409_CONFLICT,
            )

        if linked_count > 0 and not cascade:
            return Response(
                {
                    'success': False,
                    'error': (
                        f"'{venue.name}' still has {linked_count} linked "
                        f"Mingle{'s' if linked_count != 1 else ''}. Confirm cascade deletion to remove them too."
                    ),
                    'linked_mingles_count': linked_count,
                },
                status=status.HTTP_409_CONFLICT,
            )

        venue_id = venue.id
        venue_name = venue.name

        try:
            with transaction.atomic():
                if linked_count > 0:
                    Booking.objects.filter(mingle__venue=venue).delete()
                    linked_mingles.delete()
                venue.delete()
        except ProtectedError:
            return Response(
                {
                    'success': False,
                    'error': f"Cannot delete '{venue_name}' because historical records still reference it.",
                },
                status=status.HTTP_409_CONFLICT,
            )

        AdminAuditService.log(
            actor=request.user,
            action_type='venue.delete',
            target_type='Venue',
            target_id=venue_id,
            target_label=venue_name,
            reason=str(request.data.get('reason') or 'Deleted partner venue via Admin Console'),
            metadata={'cascade_deleted_mingles': linked_count if cascade else 0},
        )
        return Response({'success': True, 'deleted_id': str(venue_id)})


class AdminPartnerEnquiryListView(APIView):
    """List persisted venue partnership enquiries from /partner."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        rows = PartnerEnquiry.objects.all().order_by('-created_at')[:100]
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(r.id),
                    'venue_name': r.venue_name,
                    'contact_name': r.contact_name,
                    'email': r.email,
                    'phone': r.phone,
                    'area': r.area,
                    'website_link': r.website_link,
                    'message': r.message,
                    'status': r.status,
                    'admin_notes': r.admin_notes,
                    'created_at': r.created_at.isoformat(),
                }
                for r in rows
            ],
        })


class AdminPartnerEnquiryDetailView(APIView):
    """Update partnership enquiry pipeline status and admin notes."""

    permission_classes = [IsPlatformAdmin]

    def patch(self, request, id):
        enq = get_object_or_404(PartnerEnquiry, id=id)
        if 'status' in request.data:
            enq.status = str(request.data['status'])
        if 'admin_notes' in request.data:
            enq.admin_notes = str(request.data['admin_notes'])
        enq.save(update_fields=['status', 'admin_notes', 'updated_at'])
        AdminAuditService.log(
            actor=request.user,
            action_type='partner_enquiry.update',
            target_type='PartnerEnquiry',
            target_id=enq.id,
            target_label=enq.venue_name,
            reason=f'Status -> {enq.status}',
        )
        return Response({'success': True, 'id': str(enq.id), 'status': enq.status})


class AdminSafetyReportListView(APIView):
    """Confidential member safety reports queue for founders."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        reports = (
            SafetyReport.objects.select_related(
                'reporter__user', 'reported_profile__user', 'mingle', 'resolved_by'
            )
            .order_by('-created_at')[:100]
        )
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(r.id),
                    'reporter_name': r.reporter.display_name,
                    'reporter_email': r.reporter.user.email,
                    'reported_user_id': str(r.reported_profile.user_id),
                    'reported_profile_id': str(r.reported_profile_id),
                    'reported_name': r.reported_profile.display_name,
                    'reported_email': r.reported_profile.user.email,
                    'reported_account_status': r.reported_profile.user.account_status,
                    'mingle_title': r.mingle.title if r.mingle_id else None,
                    'reason': r.reason,
                    'details': r.details,
                    'status': r.status,
                    'admin_notes': r.admin_notes,
                    'resolved_by': r.resolved_by.email if r.resolved_by_id else None,
                    'created_at': r.created_at.isoformat(),
                }
                for r in reports
            ],
        })


class AdminSafetyReportDetailView(APIView):
    """Transition a SafetyReport (open -> under_review -> resolved) with audit notes."""

    permission_classes = [IsPlatformAdmin]

    def patch(self, request, id):
        report = get_object_or_404(SafetyReport.objects.select_related('reported_profile'), id=id)
        prev = report.status
        if 'status' in request.data:
            report.status = str(request.data['status'])
        if 'admin_notes' in request.data:
            report.admin_notes = str(request.data['admin_notes'])
        if report.status == 'resolved':
            report.resolved_by = request.user
        report.save(update_fields=['status', 'admin_notes', 'resolved_by', 'updated_at'])

        AdminAuditService.log(
            actor=request.user,
            action_type='safety_report.update',
            target_type='SafetyReport',
            target_id=report.id,
            target_label=f'Report on {report.reported_profile.display_name}',
            reason=report.admin_notes or f'Status {prev} -> {report.status}',
            metadata={'before': {'status': prev}, 'after': {'status': report.status}},
        )
        return Response({'success': True, 'id': str(report.id), 'status': report.status})


class AdminSupportEnquiryListView(APIView):
    """List public support / FAQ enquiries."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        rows = SupportEnquiry.objects.all().order_by('-created_at')[:100]
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(r.id),
                    'name': r.name,
                    'email': r.email,
                    'subject': r.subject,
                    'message': r.message,
                    'status': r.status,
                    'admin_notes': r.admin_notes,
                    'created_at': r.created_at.isoformat(),
                }
                for r in rows
            ],
        })


class AdminSupportEnquiryDetailView(APIView):
    """Resolve or annotate a public support enquiry."""

    permission_classes = [IsPlatformAdmin]

    def patch(self, request, id):
        enq = get_object_or_404(SupportEnquiry, id=id)
        if 'status' in request.data:
            enq.status = str(request.data['status'])
        if 'admin_notes' in request.data:
            enq.admin_notes = str(request.data['admin_notes'])
        enq.save(update_fields=['status', 'admin_notes', 'updated_at'])
        return Response({'success': True, 'id': str(enq.id), 'status': enq.status})


class AdminFeedbackListView(APIView):
    """List private post-mingle experience & venue ratings and comments."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        rows = (
            Feedback.objects.select_related('author__user', 'mingle__venue')
            .order_by('-created_at')[:100]
        )
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(f.id),
                    'author_name': f.author.display_name,
                    'mingle_title': f.mingle.title,
                    'venue_name': f.mingle.venue.name if f.mingle.venue else '',
                    'overall_rating': f.overall_rating,
                    'venue_rating': f.venue_rating,
                    'comment': f.comment,
                    'created_at': f.created_at.isoformat(),
                }
                for f in rows
            ],
        })


class AdminCommsLogListView(APIView):
    """Global automated email & SMS delivery logs across all mingles and channels."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = NotificationDeliveryLog.objects.select_related('user__profile', 'mingle').order_by('-created_at')
        channel = (request.query_params.get('channel') or '').strip()
        status_param = (request.query_params.get('status') or '').strip()
        if channel:
            qs = qs.filter(channel=channel)
        if status_param:
            qs = qs.filter(status=status_param)
        logs = list(qs[:150])
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(l.id),
                    'comm_type': l.comm_type,
                    'channel': l.channel,
                    'status': l.status,
                    'recipient_email': l.user.email if l.user_id else None,
                    'recipient_name': l.user.profile.display_name if (l.user_id and hasattr(l.user, 'profile')) else None,
                    'mingle_title': l.mingle.title if l.mingle_id else None,
                    'error_message': l.error_message,
                    'created_at': l.created_at.isoformat(),
                }
                for l in logs
            ],
        })


class AdminReferralGrantView(APIView):
    """Manually grant a 10% or 15% referral reward voucher with audit trail."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        profile = get_object_or_404(Profile, id=request.data.get('profile_id'))
        mingle = get_object_or_404(Mingle, id=request.data.get('mingle_id'))
        pct = int(request.data.get('discount_percent') or 10)
        reason = str(request.data.get('reason') or '')
        reward = AdminReferralOperatorService.grant_manual_reward(
            profile=profile,
            source_mingle=mingle,
            discount_percent=pct,
            reason=reason,
            admin_user=request.user,
        )
        return Response(
            {'success': True, 'reward': ReferralRewardSerializer(reward).data},
            status=status.HTTP_201_CREATED,
        )


class AdminReferralRevokeView(APIView):
    """Revoke an active referral reward voucher with audit trail."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        reward = get_object_or_404(ReferralReward.objects.select_related('referrer'), id=id)
        reason = str(request.data.get('reason') or '')
        updated = AdminReferralOperatorService.revoke_reward(
            reward=reward,
            reason=reason,
            admin_user=request.user,
        )
        return Response({'success': True, 'id': str(updated.id), 'status': updated.status})


class AdminAuditLogListView(APIView):
    """Immutable AdminAuditLog feed filterable by action_type, target_type, or query."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = AdminAuditLog.objects.select_related('actor').order_by('-created_at')
        target_type = (request.query_params.get('target_type') or '').strip()
        q = (request.query_params.get('q') or '').strip()
        if target_type:
            qs = qs.filter(target_type=target_type)
        if q:
            qs = qs.filter(
                Q(action_type__icontains=q)
                | Q(target_label__icontains=q)
                | Q(reason__icontains=q)
                | Q(actor__email__icontains=q)
            )
        logs = list(qs[:150])
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(l.id),
                    'actor_email': l.actor.email if l.actor_id else 'system',
                    'action_type': l.action_type,
                    'target_type': l.target_type,
                    'target_id': l.target_id,
                    'target_label': l.target_label,
                    'reason': l.reason,
                    'metadata': l.metadata,
                    'created_at': l.created_at.isoformat(),
                }
                for l in logs
            ],
        })


class AdminExperienceCategoryView(APIView):
    """List and create synced ExperienceCategory entries for Venues, Mingles, and public filters."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from apps.mingles.models import ExperienceCategory

        cats = list(
            ExperienceCategory.objects.filter(is_active=True)
            .order_by('display_order', 'label')
            .values('id', 'slug', 'label', 'display_order')
        )
        return Response({
            'success': True,
            'results': [
                {
                    'id': str(c['id']),
                    'slug': c['slug'],
                    'label': c['label'],
                    'display_order': c['display_order'],
                }
                for c in cats
            ],
        })

    def post(self, request):
        from django.utils.text import slugify
        from apps.mingles.models import ExperienceCategory

        label = (request.data.get('label') or '').strip()
        if not label:
            return Response(
                {'success': False, 'error': {'message': 'Category label is required.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_slug = (request.data.get('slug') or '').strip()
        slug = slugify(raw_slug or label).replace('-', '_')[:60]
        if not slug:
            return Response(
                {'success': False, 'error': {'message': 'Please enter a valid category name.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = (
            ExperienceCategory.objects.filter(Q(slug__iexact=slug) | Q(label__iexact=label))
            .first()
        )
        if existing:
            if not existing.is_active:
                existing.is_active = True
                existing.save(update_fields=['is_active', 'updated_at'])
            return Response(
                {
                    'success': True,
                    'created': False,
                    'category': {
                        'id': str(existing.id),
                        'slug': existing.slug,
                        'label': existing.label,
                        'display_order': existing.display_order,
                    },
                },
                status=status.HTTP_200_OK,
            )

        cat = ExperienceCategory.objects.create(
            slug=slug,
            label=label,
            display_order=120,
            is_active=True,
        )
        AdminAuditService.log(
            actor=request.user,
            action_type='category.create',
            target_type='ExperienceCategory',
            target_id=cat.id,
            target_label=cat.label,
            reason=f'Created category "{cat.label}" ({cat.slug})',
        )
        return Response(
            {
                'success': True,
                'created': True,
                'category': {
                    'id': str(cat.id),
                    'slug': cat.slug,
                    'label': cat.label,
                    'display_order': cat.display_order,
                },
            },
            status=status.HTTP_201_CREATED,
        )
