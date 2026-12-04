"""Notification and delivery tracking models for the mingler platform."""
from django.conf import settings
from django.db import models

from apps.core.models import BaseModel


class Notification(BaseModel):
    """In-app notification feed item for a member."""

    TYPE_CHOICES = (
        ('invite_received', 'Invite Received'),
        ('invite_accepted', 'Invite Accepted'),
        ('invite_expired', 'Invite Expired'),
        ('friend_request', 'Friend Request'),
        ('friend_accepted', 'Friend Accepted'),
        ('mutual_match', 'Mutual Match'),
        ('waitlist_available', 'Waitlist Available'),
        ('friend_booked', 'Friend Booked'),
        ('event_updated', 'Event Updated'),
        ('event_cancelled', 'Event Cancelled'),
        ('feedback_prompt', 'Feedback Prompt'),
        ('payment_failed', 'Payment Failed'),
        ('referral_earned', 'Referral Earned'),
        ('referral_expiring', 'Referral Expiring'),
    )

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='notifications',
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='acted_notifications',
    )
    notification_type = models.CharField(max_length=40, choices=TYPE_CHOICES)
    title = models.CharField(max_length=160)
    message = models.TextField()
    action_url = models.CharField(max_length=255, blank=True)
    is_read = models.BooleanField(default=False)

    class Meta:
        db_table = 'notifications'
        verbose_name = 'Notification'
        verbose_name_plural = 'Notifications'
        indexes = [
            models.Index(fields=['recipient', 'is_read', '-created_at']),
        ]
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.notification_type} → {self.recipient_id}'


class AdminSMSBroadcast(BaseModel):
    """Admin-initiated targeted SMS broadcast to a specific mingle's attendees."""

    SCOPE_CHOICES = (
        ('confirmed', 'Confirmed Attendees Only'),
        ('confirmed_and_held', 'Confirmed and Held Seats'),
    )

    mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.CASCADE,
        related_name='sms_broadcasts',
    )
    sent_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name='sms_broadcasts_sent',
    )
    message = models.TextField()
    recipient_scope = models.CharField(
        max_length=24,
        choices=SCOPE_CHOICES,
        default='confirmed',
    )
    total_recipients = models.PositiveIntegerField(default=0)
    sent_count = models.PositiveIntegerField(default=0)
    failed_count = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = 'admin_sms_broadcasts'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'SMS Broadcast for {self.mingle_id} ({self.sent_count}/{self.total_recipients})'


class NotificationDeliveryLog(BaseModel):
    """Idempotency and delivery status log for automated email and Twilio SMS."""

    COMM_TYPE_CHOICES = (
        ('reminder_24h_email', '24h Practical Email'),
        ('reminder_3h_sms', '3h SMS Reminder'),
        ('feedback_morning', 'Morning Feedback Prompt'),
        ('invite_reminder_12h', '12h Invite Expiry Reminder'),
        ('urgent_cancel', 'Urgent Event Cancellation'),
        ('urgent_change', 'Urgent Event Change'),
        ('waitlist_available', 'Waitlist Place Available'),
        ('founder_alert', 'Founder Decision Deadline Alert'),
        ('identity_dob_mismatch', 'Identity DOB Mismatch'),
        ('referral_expiry_30d', 'Referral Expiry 30d Reminder'),
        ('referral_expiry_7d', 'Referral Expiry 7d Reminder'),
        ('admin_mingle_sms', 'Admin Targeted Mingle SMS'),
    )
    CHANNEL_CHOICES = (
        ('email', 'Email'),
        ('sms', 'SMS'),
    )
    STATUS_CHOICES = (
        ('sent', 'Sent'),
        ('failed', 'Failed'),
        ('skipped', 'Skipped'),
    )

    booking = models.ForeignKey(
        'bookings.Booking',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='delivery_logs',
    )
    mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='delivery_logs',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='delivery_logs',
    )
    broadcast = models.ForeignKey(
        AdminSMSBroadcast,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='delivery_logs',
    )
    comm_type = models.CharField(max_length=40, choices=COMM_TYPE_CHOICES)
    channel = models.CharField(max_length=10, choices=CHANNEL_CHOICES)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='sent')
    provider_message_id = models.CharField(max_length=120, blank=True)
    error_message = models.TextField(blank=True)

    class Meta:
        db_table = 'notification_delivery_logs'
        constraints = [
            models.UniqueConstraint(
                fields=['booking', 'comm_type', 'channel'],
                condition=models.Q(booking__isnull=False, status='sent')
                & ~models.Q(comm_type='admin_mingle_sms'),
                name='uniq_sent_booking_comm_channel',
            ),
            models.UniqueConstraint(
                fields=['mingle', 'comm_type', 'channel'],
                condition=models.Q(booking__isnull=True, mingle__isnull=False, status='sent')
                & ~models.Q(comm_type='admin_mingle_sms'),
                name='uniq_sent_mingle_comm_channel',
            ),
            models.UniqueConstraint(
                fields=['broadcast', 'booking'],
                condition=models.Q(broadcast__isnull=False, booking__isnull=False),
                name='uniq_broadcast_booking_delivery',
            ),
        ]
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.comm_type} [{self.channel}] -> {self.status}'
