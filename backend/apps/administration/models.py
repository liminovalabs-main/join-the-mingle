"""Administration models for the Mingler platform.

Manages platform-wide settings including commission rates
and stores an audit trail of admin actions.
"""
from django.db import models

from apps.core.models import BaseModel


class PlatformSetting(BaseModel):
    """Platform-wide configuration settings with historical audit trail.

    Stores key-value pairs for platform configuration. The commission_rate
    is stored as a setting with versioning to maintain an audit log.
    """

    key = models.CharField(
        max_length=100,
        db_index=True,
        help_text='Setting identifier (e.g., "commission_rate").',
    )
    value = models.JSONField(
        help_text='Setting value in JSON format.',
    )
    updated_by = models.ForeignKey(
        'users.User',
        on_delete=models.SET_NULL,
        null=True,
        related_name='platform_settings_updated',
    )
    notes = models.TextField(
        blank=True,
        help_text='Reason for this setting change.',
    )

    class Meta:
        db_table = 'platform_settings'
        verbose_name = 'Platform Setting'
        verbose_name_plural = 'Platform Settings'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.key} = {self.value}'


class AdminAuditLog(BaseModel):
    """Immutable audit trail for founder & operator management actions."""

    actor = models.ForeignKey(
        'users.User',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='admin_audit_logs',
    )
    action_type = models.CharField(max_length=64, db_index=True)
    target_type = models.CharField(max_length=64, db_index=True)
    target_id = models.CharField(max_length=64, db_index=True)
    target_label = models.CharField(max_length=200, blank=True)
    reason = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = 'admin_audit_logs'
        verbose_name = 'Admin Audit Log'
        verbose_name_plural = 'Admin Audit Logs'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['target_type', 'target_id', '-created_at']),
            models.Index(fields=['action_type', '-created_at']),
        ]

    def __str__(self) -> str:
        actor_email = self.actor.email if self.actor else 'system'
        return f'{self.action_type} on {self.target_type}:{self.target_id} by {actor_email}'
