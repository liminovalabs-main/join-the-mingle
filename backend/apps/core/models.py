"""Abstract base models for the Mingler platform.

Provides UUID primary keys and automatic timestamp fields
for all derived models across the project.
"""
import uuid

from django.db import models


class BaseModel(models.Model):
    """Abstract base model with UUID primary key and audit timestamps.

    All concrete models in the Mingler platform should inherit from
    this class to ensure consistent primary key strategy and
    automatic created/updated tracking.

    Attributes:
        id: UUID v4 primary key, auto-generated, non-editable.
        created_at: Timestamp set once on record creation.
        updated_at: Timestamp updated on every save.
    """

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
        help_text='Unique identifier for this record.',
    )
    created_at = models.DateTimeField(
        auto_now_add=True,
        help_text='Timestamp when this record was created.',
    )
    updated_at = models.DateTimeField(
        auto_now=True,
        help_text='Timestamp when this record was last updated.',
    )

    class Meta:
        abstract = True
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.__class__.__name__}({self.id})'


class PartnerEnquiry(BaseModel):
    """Persisted venue partnership enquiry submitted via /partner."""

    STATUS_CHOICES = (
        ('new', 'New'),
        ('contacted', 'Contacted'),
        ('onboarded', 'Onboarded'),
        ('archived', 'Archived'),
    )

    venue_name = models.CharField(max_length=160)
    contact_name = models.CharField(max_length=120)
    email = models.EmailField()
    phone = models.CharField(max_length=40, blank=True)
    area = models.CharField(max_length=120, blank=True)
    website_link = models.CharField(max_length=255, blank=True)
    message = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='new',
        db_index=True,
    )
    admin_notes = models.TextField(blank=True)

    class Meta:
        db_table = 'partner_enquiries'
        verbose_name = 'Partner Enquiry'
        verbose_name_plural = 'Partner Enquiries'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.venue_name} ({self.status})'


class SupportEnquiry(BaseModel):
    """Persisted member feedback or general support enquiry from /faq."""

    STATUS_CHOICES = (
        ('open', 'Open'),
        ('resolved', 'Resolved'),
    )

    name = models.CharField(max_length=120, blank=True)
    email = models.EmailField()
    subject = models.CharField(max_length=200, default='General Enquiry')
    message = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='open',
        db_index=True,
    )
    admin_notes = models.TextField(blank=True)

    class Meta:
        db_table = 'support_enquiries'
        verbose_name = 'Support Enquiry'
        verbose_name_plural = 'Support Enquiries'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.subject} ({self.email})'
