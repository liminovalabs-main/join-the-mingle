"""Read-only Admin Analytics service for Mingler P&L, UK VAT, and operational KPIs."""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional

from django.db.models import Avg, Count, Q, Sum
from django.utils import timezone

from apps.bookings.models import Booking
from apps.mingles.models import Mingle, MingleWaitlist
from apps.payments.models import Payment
from apps.referrals.models import ReferralReward
from apps.users.models import User


def _q2(val: Decimal) -> Decimal:
    return val.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


class AnalyticsService:
    """Read-only analytics aggregator enforcing zero double-counting and immutable VAT math."""

    @staticmethod
    def _parse_days_cutoff(days: Optional[str] = None) -> Optional[date]:
        if not days or str(days).lower() in ('all', '0', ''):
            return None
        if str(days).lower() == 'ytd':
            today = timezone.now().date()
            return date(today.year, 1, 1)
        try:
            d = int(days)
            if d > 0:
                return timezone.now().date() - timedelta(days=d)
        except (TypeError, ValueError):
            pass
        return None

    @classmethod
    def _settled_revenue_bookings(
        cls,
        mingle: Mingle = None,
        days: Optional[str] = None,
        venue_id: Optional[str] = None,
        experience_type: Optional[str] = None,
    ):
        qs = Booking.objects.filter(
            captured_at__isnull=False,
        ).exclude(status='refunded').filter(
            Q(status='confirmed') | Q(is_forfeited=True)
        )
        if mingle is not None:
            qs = qs.filter(mingle=mingle)
        cutoff = cls._parse_days_cutoff(days)
        if cutoff is not None:
            qs = qs.filter(created_at__date__gte=cutoff)
        if venue_id:
            qs = qs.filter(mingle__venue_id=venue_id)
        if experience_type:
            qs = qs.filter(mingle__experience_type=experience_type)
        return qs.select_related('payment', 'parent_booking__payment', 'mingle').distinct()

    @classmethod
    def compute_financial_pnl(
        cls,
        mingle: Mingle = None,
        days: Optional[str] = None,
        venue_id: Optional[str] = None,
        experience_type: Optional[str] = None,
        prefetched_bookings: Optional[List[Booking]] = None,
    ) -> Dict[str, Any]:
        """Compute Gross Ticket Value, Commission, Referral Cost, Stripe Fees, Output VAT, and Net."""
        bookings = (
            prefetched_bookings
            if prefetched_bookings is not None
            else list(
                cls._settled_revenue_bookings(
                    mingle=mingle,
                    days=days,
                    venue_id=venue_id,
                    experience_type=experience_type,
                )
            )
        )

        gross_ticket_value = Decimal('0.00')
        fee_revenue = Decimal('0.00')
        referral_discount_cost = Decimal('0.00')
        venue_commission = Decimal('0.00')
        output_vat = Decimal('0.00')

        for b in bookings:
            ticket_val = (b.unit_price or Decimal('0.00')) * (b.places_booked or 1)
            fee_val = b.booking_fee or Decimal('0.00')
            discount_val = b.discount_amount or Decimal('0.00')
            if getattr(b, 'commission_amount_snapshot', None) is not None:
                comm_val = b.commission_amount_snapshot
            else:
                comm_rate = b.commission_rate_snapshot or Decimal('0.00')
                comm_val = ticket_val * (comm_rate / Decimal('100'))

            gross_ticket_value += ticket_val
            fee_revenue += fee_val
            referral_discount_cost += discount_val
            venue_commission += comm_val

            payment = getattr(b, 'payment', None)
            if not payment and b.parent_booking_id:
                payment = getattr(b.parent_booking, 'payment', None)

            if payment and getattr(payment, 'vat_registered_snapshot', False):
                vat_rate = payment.vat_rate_snapshot or Decimal('20.00')
                row_gross_rev = fee_val + comm_val - discount_val
                if row_gross_rev > Decimal('0.00') and vat_rate > Decimal('0.00'):
                    output_vat += row_gross_rev * vat_rate / (Decimal('100') + vat_rate)

        payment_qs = Payment.objects.filter(
            payment_status__in=['succeeded', 'partially_refunded', 'refunded'],
            amount_captured__gt=Decimal('0.00'),
        )
        if mingle is not None:
            payment_qs = payment_qs.filter(booking__mingle=mingle)
        cutoff = cls._parse_days_cutoff(days)
        if cutoff is not None:
            payment_qs = payment_qs.filter(created_at__date__gte=cutoff)
        if venue_id:
            payment_qs = payment_qs.filter(booking__mingle__venue_id=venue_id)
        if experience_type:
            payment_qs = payment_qs.filter(booking__mingle__experience_type=experience_type)

        stripe_processing_fees = Decimal('0.00')
        for p in payment_qs:
            stripe_processing_fees += (p.amount_captured * Decimal('0.015')) + Decimal('0.20')

        # One-time Stripe Identity verification fees (platform-level cost per verified member)
        from apps.administration.services import PlatformSettingService
        from apps.users.models import Profile

        unit_id_fee_raw = PlatformSettingService.get_setting('stripe_identity_unit_fee', '1.50')
        try:
            stripe_identity_unit_fee = Decimal(str(unit_id_fee_raw))
        except Exception:
            stripe_identity_unit_fee = Decimal('1.50')

        stripe_identity_checks_count = 0
        stripe_identity_fees = Decimal('0.00')
        if mingle is None and not venue_id and not experience_type:
            id_qs = Profile.objects.filter(identity_verified_at__isnull=False)
            if cutoff is not None:
                id_qs = id_qs.filter(identity_verified_at__date__gte=cutoff)
            stripe_identity_checks_count = id_qs.count()
            stripe_identity_fees = stripe_identity_unit_fee * stripe_identity_checks_count

        stripe_fees = stripe_processing_fees + stripe_identity_fees
        venue_payout_owed = gross_ticket_value - venue_commission
        platform_gross_revenue = fee_revenue + venue_commission - referral_discount_cost
        net_contribution = platform_gross_revenue - stripe_fees - output_vat

        waterfall_steps = [
            {'step': 'Gross Tickets', 'amount': float(_q2(gross_ticket_value)), 'kind': 'gross'},
            {'step': 'Venue Payout', 'amount': -float(_q2(venue_payout_owed)), 'kind': 'deduction'},
            {'step': 'Venue Commission', 'amount': float(_q2(venue_commission)), 'kind': 'revenue'},
            {'step': 'Booking Fees', 'amount': float(_q2(fee_revenue)), 'kind': 'revenue'},
            {'step': 'Referral Discounts', 'amount': -float(_q2(referral_discount_cost)), 'kind': 'deduction'},
            {'step': 'Platform Gross', 'amount': float(_q2(platform_gross_revenue)), 'kind': 'subtotal'},
            {'step': 'Stripe Checkout Fees', 'amount': -float(_q2(stripe_processing_fees)), 'kind': 'deduction'},
            {'step': 'Stripe Identity Fees', 'amount': -float(_q2(stripe_identity_fees)), 'kind': 'deduction'},
            {'step': 'Output VAT', 'amount': -float(_q2(output_vat)), 'kind': 'deduction'},
            {'step': 'Net Contribution', 'amount': float(_q2(net_contribution)), 'kind': 'net'},
        ]

        return {
            'gross_ticket_value': str(_q2(gross_ticket_value)),
            'fee_revenue': str(_q2(fee_revenue)),
            'referral_discount_cost': str(_q2(referral_discount_cost)),
            'venue_commission': str(_q2(venue_commission)),
            'venue_payout_owed': str(_q2(venue_payout_owed)),
            'platform_gross_revenue': str(_q2(platform_gross_revenue)),
            'stripe_processing_fees': str(_q2(stripe_processing_fees)),
            'stripe_identity_fees': str(_q2(stripe_identity_fees)),
            'stripe_identity_checks_count': stripe_identity_checks_count,
            'stripe_identity_unit_fee': str(_q2(stripe_identity_unit_fee)),
            'stripe_fees': str(_q2(stripe_fees)),
            'output_vat': str(_q2(output_vat)),
            'net_contribution': str(_q2(net_contribution)),
            'waterfall_steps': waterfall_steps,
        }

    @classmethod
    def get_overview(
        cls,
        days: Optional[str] = None,
        venue_id: Optional[str] = None,
        experience_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Return platform-wide overview KPIs, chart series, and P&L summary (<= 8 SQL queries)."""
        mingle_filter = Q()
        if venue_id:
            mingle_filter &= Q(venue_id=venue_id)
        if experience_type:
            mingle_filter &= Q(experience_type=experience_type)
        cutoff = cls._parse_days_cutoff(days)
        if cutoff is not None:
            mingle_filter &= Q(event_date__gte=cutoff)

        # Query 1: User counts
        user_stats = User.objects.aggregate(
            active_members=Count('id', filter=Q(account_status='active', role='member')),
            verified_members=Count(
                'id',
                filter=Q(account_status='active', role='member', profile__identity_status='verified'),
            ),
        )

        # Query 2: Mingle counts
        mingle_stats = Mingle.objects.filter(mingle_filter).aggregate(
            completed_mingles=Count('id', filter=Q(status='completed')),
            published_mingles=Count('id', filter=Q(status='published')),
        )
        completed_count = mingle_stats['completed_mingles'] or 0

        # Query 3: Booking seat aggregates + presumed attendance
        booking_filter = Q()
        if venue_id:
            booking_filter &= Q(mingle__venue_id=venue_id)
        if experience_type:
            booking_filter &= Q(mingle__experience_type=experience_type)
        if cutoff is not None:
            booking_filter &= Q(created_at__date__gte=cutoff)

        booking_stats = Booking.objects.filter(booking_filter).aggregate(
            presumed_attendees=Count(
                'id',
                filter=Q(
                    mingle__status='completed',
                    status='confirmed',
                    captured_at__isnull=False,
                    is_known_no_show=False,
                ),
            ),
            known_no_show_count=Count(
                'id',
                filter=Q(
                    mingle__status='completed',
                    status='confirmed',
                    captured_at__isnull=False,
                    is_known_no_show=True,
                ),
            ),
            completed_confirmed_places=Sum(
                'places_booked',
                filter=Q(
                    mingle__status='completed',
                    status='confirmed',
                    captured_at__isnull=False,
                    is_known_no_show=False,
                ),
            ),
            confirmed_places=Sum(
                'places_booked',
                filter=Q(status='confirmed', captured_at__isnull=False),
            ),
            active_holds=Sum(
                'places_booked',
                filter=Q(status__in=['pending', 'pending_guest_verification', 'checkout_pending', 'provisional_hold']),
            ),
            realised_referral_cost=Sum(
                'discount_amount',
                filter=Q(captured_at__isnull=False, discount_amount__gt=Decimal('0.00')) & ~Q(status='refunded'),
            ),
        )
        presumed_attendees = booking_stats['presumed_attendees'] or 0
        known_no_show_count = booking_stats['known_no_show_count'] or 0
        completed_places = booking_stats['completed_confirmed_places'] or 0
        avg_group_size = round(presumed_attendees / completed_count, 2) if completed_count > 0 else 0.0
        confirmed_place_average = round(completed_places / completed_count, 2) if completed_count > 0 else 0.0

        # Query 4: Waitlist count
        waitlist_qs = MingleWaitlist.objects.all()
        if venue_id:
            waitlist_qs = waitlist_qs.filter(mingle__venue_id=venue_id)
        if experience_type:
            waitlist_qs = waitlist_qs.filter(mingle__experience_type=experience_type)
        waitlist_count = waitlist_qs.count()

        # Queries 5 & 6: Settled revenue bookings + Payments inside compute_financial_pnl
        settled_bookings = list(
            cls._settled_revenue_bookings(
                days=days,
                venue_id=venue_id,
                experience_type=experience_type,
            )
        )
        financials = cls.compute_financial_pnl(
            days=days,
            venue_id=venue_id,
            experience_type=experience_type,
            prefetched_bookings=settled_bookings,
        )

        # Query 7: Single-query Referral summary
        referrals = cls.get_referral_summary(
            precomputed_realised_cost=booking_stats['realised_referral_cost'] or Decimal('0.00')
        )

        # Build chronological trend series & category breakdown in memory (0 extra SQL queries)
        bucket_map: Dict[date, Dict[str, Any]] = defaultdict(
            lambda: {
                'gross_ticket_value': Decimal('0.00'),
                'platform_gross_revenue': Decimal('0.00'),
                'net_contribution': Decimal('0.00'),
                'bookings_count': 0,
            }
        )
        cat_map: Dict[str, Dict[str, Any]] = defaultdict(
            lambda: {
                'confirmed_places': 0,
                'gross_ticket_value': Decimal('0.00'),
                'net_contribution': Decimal('0.00'),
            }
        )

        for b in settled_bookings:
            b_date = (b.captured_at or b.created_at).date()
            # Group by Monday of the week so chart x-axis stays crisp
            week_start = b_date - timedelta(days=b_date.weekday())
            ticket_val = (b.unit_price or Decimal('0.00')) * (b.places_booked or 1)
            fee_val = b.booking_fee or Decimal('0.00')
            discount_val = b.discount_amount or Decimal('0.00')
            if getattr(b, 'commission_amount_snapshot', None) is not None:
                comm_val = b.commission_amount_snapshot
            else:
                comm_rate = b.commission_rate_snapshot or Decimal('0.00')
                comm_val = ticket_val * (comm_rate / Decimal('100'))
            plat_gross = fee_val + comm_val - discount_val
            est_stripe = ((ticket_val + fee_val - discount_val) * Decimal('0.015')) + Decimal('0.20')
            est_net = plat_gross - est_stripe

            bucket = bucket_map[week_start]
            bucket['gross_ticket_value'] += ticket_val
            bucket['platform_gross_revenue'] += plat_gross
            bucket['net_contribution'] += est_net
            bucket['bookings_count'] += b.places_booked or 1

            cat_key = getattr(b.mingle, 'experience_type', 'other') or 'other'
            cat_entry = cat_map[cat_key]
            cat_entry['confirmed_places'] += b.places_booked or 1
            cat_entry['gross_ticket_value'] += ticket_val
            cat_entry['net_contribution'] += est_net

        # Ensure at least 6 weekly points ending this week for smooth area/line charting
        today = timezone.now().date()
        current_week = today - timedelta(days=today.weekday())
        for w in range(5, -1, -1):
            wk = current_week - timedelta(weeks=w)
            _ = bucket_map[wk]

        trend_series = [
            {
                'date': wk.isoformat(),
                'label': wk.strftime('%d %b'),
                'gross_ticket_value': float(_q2(vals['gross_ticket_value'])),
                'platform_gross_revenue': float(_q2(vals['platform_gross_revenue'])),
                'net_contribution': float(_q2(vals['net_contribution'])),
                'bookings_count': vals['bookings_count'],
            }
            for wk, vals in sorted(bucket_map.items(), key=lambda x: x[0])[-12:]
        ]

        category_breakdown = [
            {
                'category': cat.replace('_', ' ').title(),
                'confirmed_places': vals['confirmed_places'],
                'gross_ticket_value': float(_q2(vals['gross_ticket_value'])),
                'net_contribution': float(_q2(vals['net_contribution'])),
            }
            for cat, vals in sorted(cat_map.items(), key=lambda x: x[1]['gross_ticket_value'], reverse=True)
        ]

        return {
            'active_members': user_stats['active_members'] or 0,
            'verified_members': user_stats['verified_members'] or 0,
            'completed_mingles': completed_count,
            'published_mingles': mingle_stats['published_mingles'] or 0,
            'presumed_attendees': presumed_attendees,
            'known_no_show_count': known_no_show_count,
            'average_group_size': avg_group_size,
            'confirmed_place_average': confirmed_place_average,
            'seat_mix': {
                'confirmed_places': booking_stats['confirmed_places'] or 0,
                'active_holds': booking_stats['active_holds'] or 0,
                'waitlist_count': waitlist_count,
            },
            'trend_series': trend_series,
            'category_breakdown': category_breakdown,
            'financials': financials,
            'referrals': referrals,
        }

    @classmethod
    def get_mingle_breakdown(
        cls,
        days: Optional[str] = None,
        venue_id: Optional[str] = None,
        experience_type: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Return per-mingle operational, occupancy, at-risk, and financial breakdown."""
        now = timezone.now()
        mingles_qs = Mingle.objects.select_related('venue').order_by('-event_date', '-start_time')
        cutoff = cls._parse_days_cutoff(days)
        if cutoff is not None:
            mingles_qs = mingles_qs.filter(event_date__gte=cutoff)
        if venue_id:
            mingles_qs = mingles_qs.filter(venue_id=venue_id)
        if experience_type:
            mingles_qs = mingles_qs.filter(experience_type=experience_type)

        from apps.interactions.models import Feedback

        rows = []
        for mingle in mingles_qs:
            confirmed_qs = Booking.objects.filter(
                mingle=mingle,
                status='confirmed',
                captured_at__isnull=False,
            )
            held_qs = Booking.objects.filter(
                mingle=mingle,
                status__in=['pending', 'pending_guest_verification', 'checkout_pending', 'provisional_hold'],
            )
            confirmed_places = confirmed_qs.aggregate(total=Sum('places_booked'))['total'] or 0
            known_no_shows = confirmed_qs.filter(is_known_no_show=True).count()
            presumed_places = max(0, confirmed_places - known_no_shows) if mingle.status == 'completed' else confirmed_places
            active_holds = held_qs.aggregate(total=Sum('places_booked'))['total'] or 0
            unique_people = confirmed_qs.filter(profile__isnull=False).values('profile_id').distinct().count()
            fb_stats = Feedback.objects.filter(mingle=mingle).aggregate(
                avg_exp=Avg('overall_rating'),
                avg_venue=Avg('venue_rating'),
            )
            cap = max(1, mingle.capacity or 1)
            min_att = getattr(mingle, 'min_attendance', None) or max(4, int(cap * 0.5))
            deadline = getattr(mingle, 'decision_deadline', None)

            is_at_risk = False
            if mingle.status == 'published' and confirmed_places < min_att:
                if deadline and deadline <= now + timedelta(hours=72):
                    is_at_risk = True
                elif mingle.event_date <= (now.date() + timedelta(days=7)):
                    is_at_risk = True

            rows.append({
                'mingle_id': str(mingle.id),
                'title': mingle.title,
                'experience_type': mingle.experience_type,
                'status': mingle.status,
                'event_date': mingle.event_date.isoformat(),
                'venue_id': str(mingle.venue_id) if mingle.venue_id else '',
                'venue_name': mingle.venue.name if mingle.venue else '',
                'capacity': mingle.capacity,
                'min_attendance': min_att,
                'decision_deadline': deadline.isoformat() if deadline else None,
                'is_at_risk': is_at_risk,
                'occupancy_pct': round((presumed_places / cap) * 100, 1),
                'held_pct': round((active_holds / cap) * 100, 1),
                'booking_records': confirmed_qs.count(),
                'unique_people': unique_people,
                'confirmed_places': confirmed_places,
                'presumed_attendees': presumed_places,
                'known_no_show_count': known_no_shows,
                'active_holds': active_holds,
                'waitlist_count': MingleWaitlist.objects.filter(mingle=mingle).count(),
                'avg_experience_rating': round(float(fb_stats['avg_exp']), 2) if fb_stats['avg_exp'] else None,
                'avg_venue_rating': round(float(fb_stats['avg_venue']), 2) if fb_stats['avg_venue'] else None,
                'financials': cls.compute_financial_pnl(mingle=mingle),
            })
        return rows

    @classmethod
    def get_pipeline_metrics(
        cls,
        venue_id: Optional[str] = None,
        experience_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Return 7/14/30d forward capacity pipeline + operational & safety queue counts."""
        from apps.interactions.models import SafetyReport
        from apps.users.models import Profile

        today = timezone.now().date()
        now = timezone.now()

        upcoming_qs = Mingle.objects.select_related('venue').filter(
            status='published',
            event_date__gte=today,
        )
        if venue_id:
            upcoming_qs = upcoming_qs.filter(venue_id=venue_id)
        if experience_type:
            upcoming_qs = upcoming_qs.filter(experience_type=experience_type)

        upcoming_mingles = list(upcoming_qs.order_by('event_date', 'start_time'))
        mingle_ids = [m.id for m in upcoming_mingles]

        booking_rows = list(
            Booking.objects.filter(mingle_id__in=mingle_ids).values(
                'mingle_id', 'status', 'captured_at', 'places_booked'
            )
        )
        waitlist_rows = dict(
            MingleWaitlist.objects.filter(mingle_id__in=mingle_ids)
            .values_list('mingle_id')
            .annotate(cnt=Count('id'))
        )

        per_mingle_counts: Dict[Any, Dict[str, int]] = defaultdict(lambda: {'confirmed': 0, 'holds': 0})
        for br in booking_rows:
            mid = br['mingle_id']
            places = br['places_booked'] or 1
            if br['status'] == 'confirmed' and br['captured_at'] is not None:
                per_mingle_counts[mid]['confirmed'] += places
            elif br['status'] in ('pending', 'pending_guest_verification', 'checkout_pending', 'provisional_hold'):
                per_mingle_counts[mid]['holds'] += places

        windows = []
        for horizon_days, label in ((7, 'Next 7 Days'), (14, 'Next 14 Days'), (30, 'Next 30 Days')):
            end_date = today + timedelta(days=horizon_days)
            in_window = [m for m in upcoming_mingles if m.event_date <= end_date]
            total_cap = sum(m.capacity or 0 for m in in_window)
            conf = sum(per_mingle_counts[m.id]['confirmed'] for m in in_window)
            holds = sum(per_mingle_counts[m.id]['holds'] for m in in_window)
            wait = sum(waitlist_rows.get(m.id, 0) for m in in_window)
            windows.append({
                'horizon': label,
                'days': horizon_days,
                'mingles_count': len(in_window),
                'total_capacity': total_cap,
                'confirmed_places': conf,
                'active_holds': holds,
                'open_places': max(0, total_cap - conf - holds),
                'waitlist_count': wait,
            })

        at_risk_mingles = []
        for m in upcoming_mingles:
            conf = per_mingle_counts[m.id]['confirmed']
            holds = per_mingle_counts[m.id]['holds']
            min_att = getattr(m, 'min_attendance', None) or max(4, int((m.capacity or 8) * 0.5))
            deadline = getattr(m, 'decision_deadline', None)
            if conf < min_att and (
                (deadline and deadline <= now + timedelta(hours=72))
                or m.event_date <= today + timedelta(days=7)
            ):
                at_risk_mingles.append({
                    'mingle_id': str(m.id),
                    'title': m.title,
                    'venue_name': m.venue.name if m.venue else '',
                    'event_date': m.event_date.isoformat(),
                    'confirmed_places': conf,
                    'active_holds': holds,
                    'min_attendance': min_att,
                    'capacity': m.capacity,
                    'decision_deadline': deadline.isoformat() if deadline else None,
                })

        return {
            'pending_admin_identity_reviews': Profile.objects.filter(identity_status='pending_admin_review').count(),
            'name_discrepancy_flags': Profile.objects.filter(name_discrepancy_flagged=True).count(),
            'open_safety_reports': SafetyReport.objects.filter(status='open').count(),
            'suspended_users': User.objects.filter(account_status='suspended').count(),
            'blocked_users': User.objects.filter(account_status='blocked').count(),
            'windows': windows,
            'at_risk_mingles': at_risk_mingles,
        }

    @classmethod
    def get_referral_summary(
        cls,
        precomputed_realised_cost: Optional[Decimal] = None,
    ) -> Dict[str, Any]:
        """Return referral reward lifecycle counts in a single SQL query."""
        now = timezone.now()
        window_30d = now + timedelta(days=30)
        window_7d = now + timedelta(days=7)

        if precomputed_realised_cost is None:
            realised_cost = (
                Booking.objects.filter(
                    captured_at__isnull=False,
                    discount_amount__gt=Decimal('0.00'),
                )
                .exclude(status='refunded')
                .aggregate(total=Sum('discount_amount'))['total']
                or Decimal('0.00')
            )
        else:
            realised_cost = precomputed_realised_cost

        agg = ReferralReward.objects.aggregate(
            issued_count=Count('id'),
            available_count=Count('id', filter=Q(status='available')),
            reserved_count=Count('id', filter=Q(status='reserved')),
            redeemed_count=Count('id', filter=Q(status='redeemed')),
            expired_count=Count('id', filter=Q(status='expired')),
            expiring_30d_count=Count(
                'id',
                filter=Q(status='available', expires_at__gt=now, expires_at__lte=window_30d),
            ),
            expiring_7d_count=Count(
                'id',
                filter=Q(status='available', expires_at__gt=now, expires_at__lte=window_7d),
            ),
        )

        return {
            'issued_count': agg['issued_count'] or 0,
            'available_count': agg['available_count'] or 0,
            'reserved_count': agg['reserved_count'] or 0,
            'redeemed_count': agg['redeemed_count'] or 0,
            'expired_count': agg['expired_count'] or 0,
            'expiring_30d_count': agg['expiring_30d_count'] or 0,
            'expiring_7d_count': agg['expiring_7d_count'] or 0,
            'realised_discount_cost': str(_q2(realised_cost)),
        }

    @classmethod
    def get_cohorts_and_venues(
        cls,
        days: Optional[str] = None,
        venue_id: Optional[str] = None,
        experience_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Return Presumed Attendance retention cohorts, mutual connections, ratings & venue payouts."""
        from apps.interactions.models import Connection, Feedback
        from apps.venues.models import Venue

        cutoff = cls._parse_days_cutoff(days)

        # 1. Completed presumed attendance bookings
        completed_qs = Booking.objects.filter(
            mingle__status='completed',
            status='confirmed',
            captured_at__isnull=False,
            is_known_no_show=False,
            profile__isnull=False,
        )
        if cutoff is not None:
            completed_qs = completed_qs.filter(mingle__event_date__gte=cutoff)
        if venue_id:
            completed_qs = completed_qs.filter(mingle__venue_id=venue_id)
        if experience_type:
            completed_qs = completed_qs.filter(mingle__experience_type=experience_type)

        per_profile_counts = list(
            completed_qs.values('profile_id').annotate(mingles_attended=Count('mingle_id', distinct=True))
        )
        unique_attendees = len(per_profile_counts)
        first_time = sum(1 for r in per_profile_counts if r['mingles_attended'] == 1)
        returning = sum(1 for r in per_profile_counts if r['mingles_attended'] >= 2)
        three_plus = sum(1 for r in per_profile_counts if r['mingles_attended'] >= 3)
        repeat_rate_pct = round((returning / unique_attendees) * 100, 1) if unique_attendees > 0 else 0.0

        # 2. Mutual connections & post-mingle ratings
        conn_qs = Connection.objects.filter(is_disconnected=False)
        fb_qs = Feedback.objects.all()
        if cutoff is not None:
            conn_qs = conn_qs.filter(mingle__event_date__gte=cutoff)
            fb_qs = fb_qs.filter(mingle__event_date__gte=cutoff)
        if venue_id:
            conn_qs = conn_qs.filter(mingle__venue_id=venue_id)
            fb_qs = fb_qs.filter(mingle__venue_id=venue_id)
        if experience_type:
            conn_qs = conn_qs.filter(mingle__experience_type=experience_type)
            fb_qs = fb_qs.filter(mingle__experience_type=experience_type)

        mutual_connections_count = conn_qs.count()
        fb_agg = fb_qs.aggregate(
            avg_exp=Avg('overall_rating'),
            avg_venue=Avg('venue_rating'),
            feedback_count=Count('id'),
        )

        # 3. Partner Venue Rankings & Offline Payout Settlement
        venues_qs = Venue.objects.all().order_by('name')
        if venue_id:
            venues_qs = venues_qs.filter(id=venue_id)

        settled_bookings = list(
            cls._settled_revenue_bookings(days=days, venue_id=venue_id, experience_type=experience_type)
            .select_related('mingle__venue')
        )
        venue_fin_map: Dict[Any, Dict[str, Any]] = defaultdict(
            lambda: {
                'gross_ticket_value': Decimal('0.00'),
                'venue_commission': Decimal('0.00'),
                'venue_payout_owed': Decimal('0.00'),
                'confirmed_seats': 0,
            }
        )
        for b in settled_bookings:
            vid = b.mingle.venue_id
            if not vid:
                continue
            ticket_val = (b.unit_price or Decimal('0.00')) * (b.places_booked or 1)
            if getattr(b, 'commission_amount_snapshot', None) is not None:
                comm_val = b.commission_amount_snapshot
            else:
                comm_rate = b.commission_rate_snapshot if b.commission_rate_snapshot is not None else Decimal('0.00')
                comm_val = ticket_val * (comm_rate / Decimal('100'))
            entry = venue_fin_map[vid]
            entry['gross_ticket_value'] += ticket_val
            entry['venue_commission'] += comm_val
            entry['venue_payout_owed'] += (ticket_val - comm_val)
            entry['confirmed_seats'] += (b.places_booked or 1)

        venue_mingle_counts = {
            row['venue_id']: row
            for row in Mingle.objects.values('venue_id').annotate(
                completed_mingles=Count('id', filter=Q(status='completed')),
                upcoming_mingles=Count('id', filter=Q(status='published')),
            )
        }
        venue_ratings = {
            row['mingle__venue_id']: row
            for row in Feedback.objects.values('mingle__venue_id').annotate(
                avg_rating=Avg('venue_rating'),
                rating_count=Count('id', filter=Q(venue_rating__isnull=False)),
            )
        }
        venue_presumed = {
            row['mingle__venue_id']: row['cnt']
            for row in completed_qs.values('mingle__venue_id').annotate(cnt=Count('id'))
        }

        venue_rankings = []
        for v in venues_qs:
            fin = venue_fin_map[v.id]
            mc = venue_mingle_counts.get(v.id, {})
            vr = venue_ratings.get(v.id, {})
            venue_rankings.append({
                'venue_id': str(v.id),
                'venue_name': v.name,
                'area': v.area,
                'status': v.status,
                'commission_rate': float(v.commission_rate),
                'completed_mingles': mc.get('completed_mingles', 0),
                'upcoming_mingles': mc.get('upcoming_mingles', 0),
                'presumed_attendees': venue_presumed.get(v.id, 0),
                'confirmed_seats': fin['confirmed_seats'],
                'gross_ticket_value': str(_q2(fin['gross_ticket_value'])),
                'venue_commission': str(_q2(fin['venue_commission'])),
                'venue_payout_owed': str(_q2(fin['venue_payout_owed'])),
                'avg_venue_rating': round(float(vr['avg_rating']), 2) if vr.get('avg_rating') else None,
                'rating_count': vr.get('rating_count', 0),
            })

        venue_rankings.sort(key=lambda r: float(r['gross_ticket_value']), reverse=True)

        return {
            'cohorts': {
                'unique_presumed_attendees': unique_attendees,
                'first_time_attendees': first_time,
                'returning_attendees': returning,
                'repeat_attendance_rate_pct': repeat_rate_pct,
                'mutual_connections_count': mutual_connections_count,
                'avg_experience_rating': round(float(fb_agg['avg_exp']), 2) if fb_agg['avg_exp'] else None,
                'avg_venue_rating': round(float(fb_agg['avg_venue']), 2) if fb_agg['avg_venue'] else None,
                'feedback_count': fb_agg['feedback_count'] or 0,
                'attendance_buckets': [
                    {'bucket': '1 Mingle (First-Time)', 'members': first_time},
                    {'bucket': '2 Mingles (Returning)', 'members': max(0, returning - three_plus)},
                    {'bucket': '3+ Mingles (Loyal)', 'members': three_plus},
                ],
            },
            'venue_rankings': venue_rankings,
        }

    @classmethod
    def get_action_center(cls) -> Dict[str, int]:
        """Return live operational queue counts for sidebar badges and Founder Action Center."""
        from apps.core.models import PartnerEnquiry, SupportEnquiry
        from apps.interactions.models import SafetyReport
        from apps.users.models import Profile
        from apps.venues.models import Venue

        pipeline = cls.get_pipeline_metrics()
        return {
            'at_risk_mingles': len(pipeline.get('at_risk_mingles', [])),
            'pending_venues': Venue.objects.filter(status='pending').count(),
            'pending_mingle_proposals': Mingle.objects.filter(status__in=['submitted', 'changes_requested']).count(),
            'pending_identity_reviews': Profile.objects.filter(
                Q(identity_status='pending_admin_review') | Q(name_discrepancy_flagged=True)
            ).count(),
            'open_safety_reports': SafetyReport.objects.filter(status__in=['open', 'under_review']).count(),
            'new_partner_enquiries': PartnerEnquiry.objects.filter(status='new').count(),
            'open_support_enquiries': SupportEnquiry.objects.filter(status='open').count(),
            'active_24h_holds': Booking.objects.filter(
                status__in=['pending', 'pending_guest_verification']
            ).count(),
        }
