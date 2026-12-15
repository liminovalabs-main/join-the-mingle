"""Serializers for platform administration and founder approvals."""
from decimal import Decimal
from rest_framework import serializers

from apps.administration.models import PlatformSetting
from apps.mingles.models import Mingle
from apps.venues.models import Venue


class VenueApprovalQueueSerializer(serializers.ModelSerializer):
    """Detailed serializer for pending venue applications in the founder approval queue."""

    manager_email = serializers.SerializerMethodField()
    manager_name = serializers.SerializerMethodField()
    hero_image = serializers.ImageField(read_only=True)

    class Meta:
        model = Venue
        fields = [
            'id',
            'name',
            'slug',
            'category',
            'area',
            'address',
            'postcode',
            'description',
            'hero_image',
            'status',
            'commission_rate',
            'manager_email',
            'manager_name',
            'created_at',
        ]

    def get_manager_email(self, obj: Venue) -> str:
        manager_membership = obj.members.filter(role='manager').first()
        return manager_membership.user.email if manager_membership else ''

    def get_manager_name(self, obj: Venue) -> str:
        manager_membership = obj.members.filter(role='manager').first()
        if manager_membership and hasattr(manager_membership.user, 'profile'):
            return manager_membership.user.profile.display_name
        return ''


class VenueApprovalActionSerializer(serializers.Serializer):
    """Payload for approving or rejecting a venue application."""

    action = serializers.ChoiceField(
        choices=['approve', 'reject'],
        help_text="Action to take: 'approve' to publish live, 'reject' to decline.",
    )


class MingleApprovalQueueSerializer(serializers.ModelSerializer):
    """Serializer for submitted Mingle proposals in the founder approval queue."""

    venue_name = serializers.CharField(source='venue.name', read_only=True)
    venue_area = serializers.CharField(source='venue.area', read_only=True)
    hero_image = serializers.ImageField(read_only=True)

    class Meta:
        model = Mingle
        fields = [
            'id',
            'venue',
            'venue_name',
            'venue_area',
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
            'hero_image',
            'status',
            'curator_notes',
            'created_at',
            'updated_at',
        ]


class MingleApprovalActionSerializer(serializers.Serializer):
    """Payload for founder decision on a submitted Mingle proposal."""

    ACTION_CHOICES = [
        ('approve', 'Approve & Publish Live'),
        ('changes_requested', 'Request Changes from Venue'),
        ('reject', 'Reject & Cancel'),
    ]

    action = serializers.ChoiceField(
        choices=ACTION_CHOICES,
        help_text="Action to take on the proposal.",
    )
    curator_notes = serializers.CharField(
        required=False,
        allow_blank=True,
        default='',
        help_text="Optional feedback or requested changes communicated to the venue manager.",
    )


class PlatformSettingSerializer(serializers.ModelSerializer):
    """Serializer for platform-wide settings."""

    updated_by_email = serializers.EmailField(source='updated_by.email', read_only=True)

    class Meta:
        model = PlatformSetting
        fields = ['id', 'key', 'value', 'notes', 'updated_by_email', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class CommissionSettingUpdateSerializer(serializers.Serializer):
    """Payload for updating the default platform commission rate."""

    commission_rate = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        help_text="Platform commission percentage (e.g. 10.00 for 10%).",
    )
    notes = serializers.CharField(
        required=False,
        allow_blank=True,
        default='',
        help_text="Audit log reason for this commission update.",
    )


class AdminMingleOperatorSerializer(serializers.ModelSerializer):
    """Admin operator serializer for creating/updating Mingles with curates & host controls."""

    venue_name = serializers.CharField(source='venue.name', read_only=True)

    class Meta:
        from apps.mingles.models import Mingle
        model = Mingle
        fields = [
            'id',
            'venue',
            'venue_name',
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
            'hero_image',
            'status',
            'is_curated',
            'curated_margin_type',
            'curated_margin_value',
            'booking_fee_enabled',
            'referral_earn_enabled',
            'referral_redeem_enabled',
            'gender_target',
            'gender_tolerance',
            'intent_tags',
            'min_attendance',
            'decision_deadline',
            'host_attending',
            'host_user',
            'contact_name',
            'contact_email',
            'contact_phone',
            'arrival_instructions',
            'meeting_point',
            'curator_notes',
            'cancellation_cutoff_hours',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'venue_name', 'created_at', 'updated_at']

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        hero = getattr(instance, 'hero_image', None)
        if hero:
            raw = str(hero)
            if raw.startswith(('http://', 'https://', '/')):
                ret['hero_image'] = raw
        return ret


class AdminUserModerationSerializer(serializers.Serializer):
    """Payload for suspending (timed or permanent), removing, or reactivating a member."""

    action = serializers.ChoiceField(choices=['suspend', 'block', 'remove', 'reactivate'])
    reason = serializers.CharField(required=False, allow_blank=True, default='')
    duration_days = serializers.IntegerField(
        min_value=1,
        max_value=365,
        required=False,
        allow_null=True,
    )
    permanent = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        action = attrs.get('action')
        reason = (attrs.get('reason') or '').strip()
        duration_days = attrs.get('duration_days')
        permanent = bool(attrs.get('permanent', False))

        if action == 'suspend':
            if not reason:
                raise serializers.ValidationError({
                    'reason': 'Please enter a message explaining the reason for this suspension.'
                })
            if not permanent and duration_days is None:
                # Backward-compatible default if a legacy caller omits both
                permanent = True
                attrs['permanent'] = True
        attrs['reason'] = reason
        return attrs


class AdminIdentityReviewActionSerializer(serializers.Serializer):
    """Payload for resolving pending DOB mismatch or name discrepancy reviews."""

    decision = serializers.ChoiceField(choices=['approve', 'reject', 'clear_name_flag'])
    corrected_dob = serializers.DateField(required=False, allow_null=True)
    clear_name_flag = serializers.BooleanField(required=False, default=True)


class AdminMingleSMSSerializer(serializers.Serializer):
    """Payload for targeted SMS broadcast to mingle attendees."""

    target_group = serializers.ChoiceField(choices=['confirmed', 'confirmed_and_held'], default='confirmed')
    message = serializers.CharField(max_length=480)
