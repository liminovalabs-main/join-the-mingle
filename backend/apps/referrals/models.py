"""Referral reward models for the mingler platform."""
from django.db import models

from apps.core.models import BaseModel


class ReferralReward(BaseModel):
    """Tracks earned 10% or 15% referral discounts with 90-day expiry."""

    DISCOUNT_CHOICES = (
        (10, '10%'),
        (15, '15%'),
    )
    STATUS_CHOICES = (
        ('available', 'Available'),
        ('reserved', 'Reserved'),
        ('redeemed', 'Redeemed'),
        ('expired', 'Expired'),
        ('cancelled', 'Cancelled'),
    )

    referrer = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='referral_rewards',
    )
    source_mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.PROTECT,
        related_name='minted_referral_rewards',
    )
    qualifying_friends = models.ManyToManyField(
        'users.Profile',
        related_name='qualified_referral_rewards',
    )
    discount_percent = models.PositiveSmallIntegerField(choices=DISCOUNT_CHOICES)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='available',
        db_index=True,
    )
    reserved_booking = models.ForeignKey(
        'bookings.Booking',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reserved_rewards',
    )
    earned_at = models.DateTimeField()
    expires_at = models.DateTimeField(db_index=True)
    redeemed_at = models.DateTimeField(null=True, blank=True)
    reminder_30d_sent_at = models.DateTimeField(null=True, blank=True)
    reminder_7d_sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'referral_rewards'
        verbose_name = 'Referral Reward'
        verbose_name_plural = 'Referral Rewards'
        constraints = [
            models.UniqueConstraint(
                fields=['referrer', 'source_mingle'],
                name='uniq_referral_reward_per_mingle',
            ),
        ]
        indexes = [
            models.Index(fields=['referrer', 'status', 'expires_at']),
        ]
        ordering = ['expires_at']

    def __str__(self) -> str:
        return f'{self.discount_percent}% reward for {self.referrer.display_name} ({self.status})'
