"""Booking models for the Mingler platform.

Handles ticket reservations with concurrency-safe capacity checks
and date guard validation to prevent past-event bookings.
"""
from decimal import Decimal

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.models import BaseModel


class Booking(BaseModel):
    """A ticket reservation for a specific Mingle event.

    Concurrency Safety:
        Booking creation uses select_for_update() row-level locking
        to prevent overbooking when multiple users attempt to reserve
        the last available seats simultaneously.

    Date Guard:
        Bookings for past events are rejected at the service layer,
        permanently fixing the Base44 defect #3.
    """

    STATUS_CHOICES = (
        ('checkout_pending', 'Checkout Pending'),
        ('provisional_hold', 'Provisional Hold'),
        ('pending', 'Pending Payment'),
        ('pending_guest_verification', 'Pending Guest Verification'),
        ('confirmed', 'Confirmed'),
        ('cancelled', 'Cancelled'),
        ('refunded', 'Refunded'),
    )
    SETTLEMENT_MODE_CHOICES = (
        ('single', 'Single'),
        ('unified_primary', 'Unified Primary'),
        ('unified_child', 'Unified Child'),
        ('split_initiator', 'Split Initiator'),
        ('split_invitee', 'Split Invitee'),
    )

    mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.CASCADE,
        related_name='bookings',
    )
    profile = models.ForeignKey(
        'users.Profile',
        on_delete=models.PROTECT,
        related_name='bookings',
        null=True,
        blank=True,
    )
    parent_booking = models.ForeignKey(
        'self',
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='child_bookings',
    )
    settlement_mode = models.CharField(
        max_length=24,
        choices=SETTLEMENT_MODE_CHOICES,
        default='single',
    )
    places_booked = models.PositiveSmallIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(4)],
    )
    unit_price = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        help_text='Snapshot of ticket price at booking time.',
    )
    discount_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal('0.00'),
        help_text='Referral discount applied to this seat in GBP (£).',
    )
    booking_fee = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=Decimal('2.00'),
        help_text='Mingler platform booking fee in GBP (£).',
    )
    total_amount = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        help_text='(unit_price - discount_amount) + booking_fee.',
    )
    referral_reward = models.ForeignKey(
        'referrals.ReferralReward',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='bookings',
    )
    commission_rate_snapshot = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
        help_text='Venue or curated commission percentage snapshot at booking/settlement.',
    )
    commission_amount_snapshot = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        null=True,
        blank=True,
        help_text='Exact GBP platform commission snapshot (used for fixed £ curated margins).',
    )
    status = models.CharField(
        max_length=32,
        choices=STATUS_CHOICES,
        default='pending',
        db_index=True,
    )
    invited_email = models.EmailField(blank=True)
    hold_expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    captured_at = models.DateTimeField(null=True, blank=True, db_index=True)
    is_forfeited = models.BooleanField(default=False)
    invite_token = models.CharField(
        max_length=64,
        blank=True,
        null=True,
        unique=True,
        db_index=True,
    )
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    terms_version = models.CharField(max_length=24, default='placeholder-v0')
    checked_in_at = models.DateTimeField(null=True, blank=True)
    is_known_no_show = models.BooleanField(
        default=False,
        db_index=True,
        help_text='Audited operator override excluding a confirmed paid seat from presumed attendance.',
    )
    no_show_reason = models.CharField(max_length=255, blank=True)
    no_show_marked_by = models.ForeignKey(
        'users.User',
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='marked_no_show_bookings',
    )
    no_show_marked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'bookings'
        verbose_name = 'Booking'
        verbose_name_plural = 'Bookings'
        indexes = [
            models.Index(fields=['mingle', 'status', 'captured_at']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(places_booked__gte=1, places_booked__lte=4),
                name='valid_places_range',
            ),
        ]

    def save(self, *args, **kwargs):
        if self.invite_token == '':
            self.invite_token = None
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        guest_label = (
            self.profile.display_name
            if self.profile_id
            else (self.invited_email or 'Unassigned Guest')
        )
        return f'Booking {self.id} — {guest_label} × {self.places_booked}'
