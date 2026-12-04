"""3-tier privacy serializers for the Mingles catalog, detail, and venue views."""
from decimal import Decimal
from typing import Any, Dict

from django.db.models import Sum
from rest_framework import serializers

from apps.bookings.services import ACTIVE_HOLD_STATUSES
from apps.mingles.models import Mingle, MingleWaitlist
from apps.users.serializers import PublicProfileSerializer
from apps.venues.models import Venue


class MingleVenueSummarySerializer(serializers.ModelSerializer):
    """Compact venue representation embedded within authenticated Mingle payloads."""

    class Meta:
        model = Venue
        fields = ['id', 'name', 'slug', 'category', 'area', 'address', 'postcode']


class MinglePublicSerializer(serializers.ModelSerializer):
    """Tier 1 (Anonymous): Zero PII, no start_time, no exact venue, no attendee roster."""

    hero_image = serializers.ImageField(read_only=True)
    experience_type_display = serializers.CharField(source='get_experience_type_display', read_only=True)
    approximate_area = serializers.SerializerMethodField()
    booking_fee_per_place = serializers.SerializerMethodField()
    total_price = serializers.SerializerMethodField()
    spots_remaining = serializers.SerializerMethodField()
    is_sold_out = serializers.SerializerMethodField()
    confirmed_attendees_count = serializers.SerializerMethodField()
    held_count = serializers.SerializerMethodField()

    class Meta:
        model = Mingle
        fields = [
            'id',
            'title',
            'description',
            'experience_type',
            'experience_type_display',
            'event_date',
            'duration_minutes',
            'approximate_area',
            'ticket_price',
            'booking_fee_per_place',
            'total_price',
            'is_curated',
            'referral_earn_enabled',
            'referral_redeem_enabled',
            'capacity',
            'age_min',
            'age_max',
            'intent_tags',
            'gender_target',
            'hero_image',
            'status',
            'spots_remaining',
            'is_sold_out',
            'confirmed_attendees_count',
            'held_count',
            'created_at',
        ]

    def to_representation(self, instance: Mingle) -> Dict[str, Any]:
        ret = super().to_representation(instance)
        hero = getattr(instance, 'hero_image', None)
        if hero:
            str_hero = str(hero)
            if str_hero.startswith(('http://', 'https://', '/')):
                ret['hero_image'] = str_hero
        return ret

    def get_approximate_area(self, obj: Mingle) -> str:
        return obj.venue.area if obj.venue else 'London'

    def get_booking_fee_per_place(self, obj: Mingle) -> str:
        fee = Decimal('2.00') if getattr(obj, 'booking_fee_enabled', True) else Decimal('0.00')
        return f'{fee:.2f}'

    def get_total_price(self, obj: Mingle) -> str:
        fee = Decimal('2.00') if getattr(obj, 'booking_fee_enabled', True) else Decimal('0.00')
        return f'{(obj.ticket_price + fee):.2f}'

    def get_spots_remaining(self, obj: Mingle) -> int:
        reserved = (
            obj.bookings.filter(status__in=ACTIVE_HOLD_STATUSES).aggregate(total=Sum('places_booked'))['total']
            or 0
        )
        return max(0, obj.capacity - reserved)

    def get_is_sold_out(self, obj: Mingle) -> bool:
        return self.get_spots_remaining(obj) <= 0

    def get_confirmed_attendees_count(self, obj: Mingle) -> int:
        return (
            obj.bookings.filter(status='confirmed', captured_at__isnull=False).aggregate(total=Sum('places_booked'))['total']
            or 0
        )

    def get_held_count(self, obj: Mingle) -> int:
        return (
            obj.bookings.filter(status__in=['pending', 'pending_guest_verification']).aggregate(total=Sum('places_booked'))['total']
            or 0
        )


class MingleAuthenticatedSerializer(MinglePublicSerializer):
    """Tier 2 (Logged-in): Adds start_time, exact venue, and verified confirmed attendees."""

    venue = MingleVenueSummarySerializer(read_only=True)
    preview_attendees = serializers.SerializerMethodField()
    user_waitlisted = serializers.SerializerMethodField()

    class Meta(MinglePublicSerializer.Meta):
        fields = MinglePublicSerializer.Meta.fields + [
            'start_time',
            'venue',
            'preview_attendees',
            'user_waitlisted',
        ]

    def get_preview_attendees(self, obj: Mingle) -> list:
        from apps.users.models import Profile

        profile_ids = (
            obj.bookings.filter(
                status='confirmed',
                captured_at__isnull=False,
                profile__isnull=False,
                profile__user__account_status='active',
            )
            .order_by('created_at')
            .values_list('profile_id', flat=True)
        )
        seen = set()
        unique_ids = []
        for pid in profile_ids:
            if pid not in seen:
                seen.add(pid)
                unique_ids.append(pid)
                if len(unique_ids) >= 5:
                    break
        if not unique_ids:
            return []
        profiles_dict = {p.id: p for p in Profile.objects.filter(id__in=unique_ids)}
        ordered_profiles = [profiles_dict[pid] for pid in unique_ids if pid in profiles_dict]
        return PublicProfileSerializer(ordered_profiles, many=True, context=self.context).data

    def get_user_waitlisted(self, obj: Mingle) -> bool:
        request = self.context.get('request')
        if request and request.user and request.user.is_authenticated and hasattr(request.user, 'profile'):
            return MingleWaitlist.objects.filter(mingle=obj, profile=request.user.profile).exists()
        return False


class MingleConfirmedSerializer(MingleAuthenticatedSerializer):
    """Tier 3 (Confirmed & Settled): Adds on-the-day arrival logistics and host contact."""

    curator_notes = serializers.SerializerMethodField()

    class Meta(MingleAuthenticatedSerializer.Meta):
        fields = MingleAuthenticatedSerializer.Meta.fields + [
            'cancellation_cutoff_hours',
            'arrival_instructions',
            'meeting_point',
            'contact_name',
            'contact_phone',
            'curator_notes',
            'updated_at',
        ]

    def get_curator_notes(self, obj: Mingle) -> str:
        request = self.context.get('request')
        if request and request.user and request.user.is_authenticated:
            if request.user.is_staff or request.user.role == 'admin':
                return obj.curator_notes
            if obj.venue and obj.venue.members.filter(user=request.user).exists():
                return obj.curator_notes
        return ''


class VenueMingleSerializer(MingleAuthenticatedSerializer):
    """Serializer for venue managers inspecting their own venue's mingles."""

    class Meta(MingleAuthenticatedSerializer.Meta):
        fields = MingleAuthenticatedSerializer.Meta.fields + [
            'curator_notes',
            'cancellation_cutoff_hours',
            'updated_at',
        ]


# Backward-compatible aliases
MingleListSerializer = MingleAuthenticatedSerializer
MingleDetailSerializer = MingleConfirmedSerializer


class MingleProposalSerializer(serializers.ModelSerializer):
    """Serializer for venue managers submitting new Mingle proposals for approval."""

    venue_id = serializers.UUIDField(write_only=True)

    class Meta:
        model = Mingle
        fields = [
            'id',
            'venue_id',
            'title',
            'description',
            'experience_type',
            'event_date',
            'start_time',
            'duration_minutes',
            'ticket_price',
            'capacity',
            'age_min',
            'age_max',
            'intent_tags',
            'gender_target',
            'hero_image',
            'cancellation_cutoff_hours',
            'status',
            'created_at',
        ]
        read_only_fields = ['id', 'status', 'created_at']

    def validate(self, attrs: Dict[str, Any]) -> Dict[str, Any]:
        from django.utils import timezone

        event_date = attrs.get('event_date')
        start_time = attrs.get('start_time')
        age_min = attrs.get('age_min', 21)
        age_max = attrs.get('age_max', 45)
        if age_min < 18:
            raise serializers.ValidationError({'age_min': 'Minimum age for Mingler events must be at least 18.'})
        if age_min > age_max:
            raise serializers.ValidationError({'age_min': 'Minimum age cannot exceed maximum age.'})
        if event_date and event_date < timezone.now().date():
            raise serializers.ValidationError({'event_date': 'Event date cannot be in the past.'})
        if event_date == timezone.now().date() and start_time and start_time <= timezone.now().time():
            raise serializers.ValidationError({'start_time': 'Event start time must be in the future.'})
        return attrs
