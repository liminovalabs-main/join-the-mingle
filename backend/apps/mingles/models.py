"""Mingle models for the Mingler platform.

A Mingle is a curated social experience hosted at a venue.
Mingles go through an approval lifecycle before being published.
"""
from datetime import datetime
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models

from apps.core.models import BaseModel

LONDON_TZ = ZoneInfo('Europe/London')


class ExperienceCategory(BaseModel):
    """Admin-managed experience category synced across Venues, Mingles, Homepage, and Browse."""

    slug = models.SlugField(max_length=60, unique=True, db_index=True)
    label = models.CharField(max_length=80)
    display_order = models.PositiveIntegerField(default=100)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = 'experience_categories'
        verbose_name = 'Experience Category'
        verbose_name_plural = 'Experience Categories'
        ordering = ['display_order', 'label']

    def __str__(self) -> str:
        return self.label


class Mingle(BaseModel):
    """A curated social experience event.

    Lifecycle statuses:
        draft → submitted → (approved | changes_requested) → published → completed | cancelled
    """

    STATUS_CHOICES = (
        ('draft', 'Draft'),
        ('submitted', 'Submitted for Review'),
        ('changes_requested', 'Changes Requested'),
        ('approved', 'Approved'),
        ('published', 'Published Live'),
        ('completed', 'Completed'),
        ('cancelled', 'Cancelled'),
    )
    EXPERIENCE_TYPE_CHOICES = (
        ('cultural', 'Arts & Culture'),
        ('games', 'Games & Trivia'),
        ('cooking', 'Cooking Classes'),
        ('wine_tasting', 'Wine Tastings'),
        ('wellness', 'Wellness'),
        ('physical_activities', 'Physical Activities'),
        ('cocktails', 'Cocktail Evenings'),
        ('dinner', 'Dinner Parties'),
        ('brunch', 'Brunches'),
        ('other', 'Other'),
    )
    CURATED_MARGIN_TYPE_CHOICES = (
        ('percent', 'Percentage (%)'),
        ('fixed', 'Fixed GBP (£)'),
    )

    venue = models.ForeignKey(
        'venues.Venue',
        on_delete=models.PROTECT,
        related_name='mingles',
    )
    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    experience_type = models.CharField(
        max_length=60,
        db_index=True,
        help_text='Category slug (synced with ExperienceCategory).',
    )
    event_date = models.DateField(db_index=True)
    start_time = models.TimeField()
    duration_minutes = models.IntegerField(
        default=120,
        validators=[MinValueValidator(30)],
    )
    ticket_price = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        help_text='Price per ticket in GBP (£).',
    )
    capacity = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
        help_text='Maximum number of attendees.',
    )
    age_min = models.PositiveIntegerField(
        default=18,
        help_text='Minimum age requirement.',
    )
    age_max = models.PositiveIntegerField(
        default=99,
        help_text='Maximum age limit.',
    )
    cancellation_cutoff_hours = models.PositiveIntegerField(
        default=48,
        help_text='Cutoff window in hours before event start time within which cancellations are non-refundable.',
    )
    hero_image = models.ImageField(
        upload_to='mingles/',
        max_length=500,
        blank=True,
        null=True,
        help_text='Mingle experience hero/cover image file.',
    )
    status = models.CharField(
        max_length=25,
        choices=STATUS_CHOICES,
        default='draft',
        db_index=True,
    )
    curator_notes = models.TextField(
        blank=True,
        help_text='Internal notes from admin during approval review.',
    )
    is_curated = models.BooleanField(
        default=False,
        db_index=True,
        help_text='Admin-only flag marking a mingler Curates exclusive experience.',
    )
    curated_margin_type = models.CharField(
        max_length=12,
        choices=CURATED_MARGIN_TYPE_CHOICES,
        default='percent',
        help_text='Whether mingler Curates platform margin is a percentage or fixed GBP per ticket.',
    )
    curated_margin_value = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        null=True,
        blank=True,
        help_text='Custom platform margin (% or £ per ticket) for mingler Curates events.',
    )
    booking_fee_enabled = models.BooleanField(
        default=True,
        help_text='When False (e.g. mingler Curates), per-place £2.00 booking fee is waived.',
    )
    referral_earn_enabled = models.BooleanField(
        default=True,
        help_text='Whether qualifying new friends attending this mingle mint referral rewards.',
    )
    referral_redeem_enabled = models.BooleanField(
        default=True,
        help_text='Whether members can auto-redeem referral rewards on this mingle.',
    )
    gender_target = models.JSONField(
        null=True,
        blank=True,
        help_text='Optional target seat counts per gender, e.g. {"Male": 5, "Female": 5}.',
    )
    gender_tolerance = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        help_text='Optional +/- seat count tolerance around gender_target.',
    )
    intent_tags = models.JSONField(
        default=list,
        blank=True,
        help_text='Multiple custom intent categories, e.g. ["Social", "Open to Romance", "New to London"].',
    )
    min_attendance = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text='Minimum confirmed places before decision_deadline at-risk alert.',
    )
    decision_deadline = models.DateTimeField(
        null=True,
        blank=True,
        help_text='Founder go/no-go decision deadline prior to venue commitment.',
    )
    host_attending = models.BooleanField(default=True)
    host_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='hosted_mingles',
    )
    contact_name = models.CharField(max_length=100, blank=True)
    contact_email = models.EmailField(blank=True)
    contact_phone = models.CharField(max_length=20, blank=True)
    arrival_instructions = models.TextField(blank=True)
    meeting_point = models.CharField(max_length=255, blank=True)

    class Meta:
        db_table = 'mingles'
        verbose_name = 'Mingle'
        verbose_name_plural = 'Mingles'
        ordering = ['event_date', 'start_time']

    @property
    def event_start_dt(self) -> datetime:
        """Timezone-aware start datetime in Europe/London."""
        return datetime.combine(self.event_date, self.start_time, tzinfo=LONDON_TZ)

    def get_experience_type_display(self) -> str:
        """Return human-readable category label from ExperienceCategory or built-in defaults."""
        built_in = dict(self.EXPERIENCE_TYPE_CHOICES)
        if self.experience_type in built_in:
            return built_in[self.experience_type]
        cat = ExperienceCategory.objects.filter(slug=self.experience_type).first()
        if cat:
            return cat.label
        return (self.experience_type or '').replace('_', ' ').replace('-', ' ').title()

    def clean(self) -> None:
        super().clean()
        if self.status in ('approved', 'published'):
            if self.host_attending:
                has_fallback_contact = bool(self.contact_email and self.contact_phone)
                if not self.host_user and not has_fallback_contact:
                    raise ValidationError(
                        'An assigned host user or fallback contact email and phone are required before publishing.'
                    )
            else:
                if not (self.contact_name and self.contact_email and self.contact_phone):
                    raise ValidationError(
                        'Contact name, email, and phone are mandatory before publishing when no host attends.'
                    )

    def __str__(self) -> str:
        return f'{self.title} — {self.event_date}'


class MingleWaitlist(BaseModel):
    """First-come-first-served waitlist entry for sold-out mingles."""

    mingle = models.ForeignKey(
        Mingle,
        on_delete=models.CASCADE,
        related_name='waitlist_entries',
    )
    profile = models.ForeignKey(
        'users.Profile',
        on_delete=models.CASCADE,
        related_name='waitlist_entries',
    )
    notified_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'mingle_waitlist'
        verbose_name = 'Mingle Waitlist Entry'
        verbose_name_plural = 'Mingle Waitlist Entries'
        unique_together = ('mingle', 'profile')
        ordering = ['created_at']

    def __str__(self) -> str:
        return f'{self.profile.display_name} waitlisted for {self.mingle.title}'
