"""Serializers for the Bookings domain (standard, group checkout, and invitations)."""
from typing import Any, Dict

from rest_framework import serializers

from apps.bookings.models import Booking
from apps.bookings.services import BookingService
from apps.mingles.serializers import (
    MingleAuthenticatedSerializer,
    MingleConfirmedSerializer,
)
from apps.users.models import Profile


class CreateBookingSerializer(serializers.Serializer):
    """Serializer for reserving seats for a Mingle experience."""

    mingle_id = serializers.UUIDField(required=True, help_text="UUID of the Mingle event.")
    places_booked = serializers.IntegerField(
        required=False,
        default=1,
        min_value=1,
        max_value=4,
        help_text="Number of seats to reserve (1 to 4).",
    )

    def save(self, profile: Profile) -> Booking:
        mingle_id = str(self.validated_data['mingle_id'])
        places_booked = self.validated_data.get('places_booked', 1)
        return BookingService.create_booking(
            profile=profile,
            mingle_id=mingle_id,
            places_booked=places_booked,
        )


class ChildBookingSummarySerializer(serializers.ModelSerializer):
    """Compact summary of a multi-seat child booking / invitation."""

    guest_display_name = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            'id',
            'settlement_mode',
            'status',
            'invited_email',
            'guest_display_name',
            'invite_token',
            'hold_expires_at',
            'captured_at',
        ]

    def get_guest_display_name(self, obj: Booking) -> str:
        if obj.profile:
            return obj.profile.display_name
        return obj.invited_email or 'Unassigned Guest'


class BookingDetailSerializer(serializers.ModelSerializer):
    """Full booking detail serializer with tiered Mingle snapshot and group seats."""

    mingle = serializers.SerializerMethodField()
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    guest_display_name = serializers.SerializerMethodField()
    child_bookings = ChildBookingSummarySerializer(many=True, read_only=True)

    class Meta:
        model = Booking
        fields = [
            'id',
            'mingle',
            'settlement_mode',
            'places_booked',
            'unit_price',
            'discount_amount',
            'booking_fee',
            'total_amount',
            'status',
            'status_display',
            'captured_at',
            'is_forfeited',
            'hold_expires_at',
            'invite_token',
            'invited_email',
            'guest_display_name',
            'child_bookings',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_mingle(self, obj: Booking) -> Dict[str, Any]:
        if obj.status == 'confirmed' and obj.captured_at is not None:
            return MingleConfirmedSerializer(obj.mingle, context=self.context).data
        return MingleAuthenticatedSerializer(obj.mingle, context=self.context).data

    def get_guest_display_name(self, obj: Booking) -> str:
        if obj.profile:
            return obj.profile.display_name
        return obj.invited_email or 'Unassigned Guest'


class BookingCancelSerializer(serializers.Serializer):
    """Serializer for cancelling an existing booking."""

    reason = serializers.CharField(
        required=False,
        allow_blank=True,
        default='',
        help_text="Optional reason for cancellation.",
    )


class GroupCheckoutSerializer(serializers.Serializer):
    """Serializer for initiating a 1–4 seat group or single checkout."""

    mingle_id = serializers.UUIDField(required=True)
    places = serializers.IntegerField(required=False, default=1, min_value=1, max_value=4)
    guest_emails = serializers.ListField(
        child=serializers.EmailField(),
        required=False,
        default=list,
    )
    guest_profile_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        default=list,
    )
    booking_mode = serializers.ChoiceField(
        choices=[('unified', 'Unified'), ('split', 'Split')],
        required=False,
        default='unified',
    )
    terms_accepted_at = serializers.DateTimeField(required=False, allow_null=True)
    terms_version = serializers.CharField(max_length=24, required=False, default='placeholder-v0')
    sms_verification_token = serializers.CharField(required=False, allow_blank=True, default='')


class AcceptInvitationSerializer(serializers.Serializer):
    """Serializer for accepting a held group seat invitation."""

    terms_accepted_at = serializers.DateTimeField(required=False, allow_null=True)
    terms_version = serializers.CharField(max_length=24, required=False, default='placeholder-v0')
    sms_verification_token = serializers.CharField(required=False, allow_blank=True, default='')
