"""Serializers for in-app notifications and delivery logs."""
from rest_framework import serializers

from apps.notifications.models import Notification, NotificationDeliveryLog


class NotificationSerializer(serializers.ModelSerializer):
    """Serializer for member in-app notifications."""

    class Meta:
        model = Notification
        fields = [
            'id',
            'notification_type',
            'title',
            'message',
            'action_url',
            'is_read',
            'created_at',
        ]
        read_only_fields = fields


class NotificationDeliveryLogSerializer(serializers.ModelSerializer):
    """Serializer for admin SMS/email delivery tracking."""

    recipient_name = serializers.SerializerMethodField()

    class Meta:
        model = NotificationDeliveryLog
        fields = [
            'id',
            'comm_type',
            'channel',
            'provider_message_id',
            'status',
            'error_message',
            'recipient_name',
            'created_at',
            'updated_at',
        ]

    def get_recipient_name(self, obj: NotificationDeliveryLog) -> str:
        if obj.user and hasattr(obj.user, 'profile'):
            return obj.user.profile.display_name
        return obj.user.email if obj.user else ''
