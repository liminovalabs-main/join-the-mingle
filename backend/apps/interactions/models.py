"""Interaction models for the Mingler platform.

Handles post-mingle feedback, mutual matching selections,
bi-directional connections, and venue reviews.
"""
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.models import BaseModel


class MingleSelection(BaseModel):
    """A member's post-mingle selection indicating interest in another attendee.

    When two members select each other for the same mingle,
    a mutual Connection is created by the matching algorithm.
    """

    mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.CASCADE,
        related_name='selections',
    )
    selector = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='selections_made',
    )
    target = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='selections_received',
    )

    class Meta:
        db_table = 'mingle_selections'
        unique_together = ('mingle', 'selector', 'target')

    def __str__(self) -> str:
        return f'{self.selector.display_name} → {self.target.display_name} @ {self.mingle.title}'


class Connection(BaseModel):
    """A confirmed mutual match between two members from a specific Mingle.

    Created automatically when both members select each other
    during the post-mingle review phase.
    """

    mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.CASCADE,
        related_name='connections',
    )
    profile_a = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='connections_as_a',
    )
    profile_b = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='connections_as_b',
    )
    is_celebrated = models.BooleanField(
        default=False,
        help_text='Whether both members have seen the celebration screen.',
    )
    is_disconnected = models.BooleanField(default=False, db_index=True)
    disconnected_by = models.ForeignKey(
        'users.Profile',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='connections_disconnected',
    )
    disconnected_at = models.DateTimeField(null=True, blank=True)
    share_future_bookings = models.BooleanField(default=False)
    notify_profile_a_events = models.BooleanField(
        default=True,
        help_text='Whether profile_a shares upcoming Mingle notifications with profile_b.',
    )
    notify_profile_b_events = models.BooleanField(
        default=True,
        help_text='Whether profile_b shares upcoming Mingle notifications with profile_a.',
    )

    class Meta:
        db_table = 'connections'
        unique_together = ('mingle', 'profile_a', 'profile_b')

    def __str__(self) -> str:
        return f'{self.profile_a.display_name} ↔ {self.profile_b.display_name}'


class FriendRequest(BaseModel):
    """Email-initiated friend request separate from post-mingle Connection."""

    STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('accepted', 'Accepted'),
        ('rejected', 'Rejected'),
    )

    sender = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='sent_friend_requests',
    )
    receiver = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='received_friend_requests',
    )
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending',
    )

    class Meta:
        db_table = 'friend_requests'
        constraints = [
            models.UniqueConstraint(
                fields=['sender', 'receiver'],
                name='uniq_friend_request_pair',
            ),
            models.CheckConstraint(
                condition=~models.Q(sender=models.F('receiver')),
                name='chk_friend_request_not_self',
            ),
        ]
        indexes = [
            models.Index(fields=['receiver', 'status']),
            models.Index(fields=['sender', 'status']),
        ]

    def __str__(self) -> str:
        return f'{self.sender.display_name} → {self.receiver.display_name} ({self.status})'


class SafetyReport(BaseModel):
    """Confidential member or event safety report submitted for admin review."""

    REASON_CHOICES = (
        ('safety_concern', 'Safety concern'),
        ('inappropriate_behavior', 'Inappropriate behavior'),
        ('inaccurate_profile', 'Inaccurate profile'),
        ('other', 'Other'),
    )
    STATUS_CHOICES = (
        ('open', 'Open'),
        ('under_review', 'Under review'),
        ('resolved', 'Resolved'),
    )

    reporter = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='safety_reports_filed',
    )
    reported_profile = models.ForeignKey(
        'users.Profile',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='safety_reports_received',
    )
    mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='safety_reports',
    )
    reason = models.CharField(max_length=50, choices=REASON_CHOICES)
    details = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='open')
    admin_notes = models.TextField(blank=True)
    resolved_by = models.ForeignKey(
        'users.User',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='resolved_safety_reports',
    )

    class Meta:
        db_table = 'safety_reports'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'SafetyReport {self.id} ({self.reason} - {self.status})'


class Feedback(BaseModel):
    """Post-mingle experience feedback submitted by an attendee.

    Requires a confirmed booking (HasConfirmedAttendance permission)
    to prevent unauthorized reviews — fixes Base44 defect #4.
    """

    mingle = models.ForeignKey(
        'mingles.Mingle',
        on_delete=models.CASCADE,
        related_name='feedback',
    )
    author = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='feedback_given',
    )
    overall_rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    venue_rating = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    comment = models.TextField(blank=True)

    class Meta:
        db_table = 'feedback'
        unique_together = ('mingle', 'author')

    def __str__(self) -> str:
        return f'{self.author.display_name} rated {self.mingle.title}: {self.overall_rating}/5'


class VenueReview(BaseModel):
    """A review of a Venue submitted by a member who attended a Mingle there.

    Separated from Mingle Feedback to maintain 3NF — resolves the Base44
    static venue reviews bug (#7) by properly linking reviews to venues.
    """

    venue = models.ForeignKey(
        'venues.Venue',
        on_delete=models.CASCADE,
        related_name='reviews',
    )
    author = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='venue_reviews_written',
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    comment = models.TextField(blank=True)

    class Meta:
        db_table = 'venue_reviews'
        unique_together = ('venue', 'author')

    def __str__(self) -> str:
        return f'{self.author.display_name} reviewed {self.venue.name}: {self.rating}/5'
