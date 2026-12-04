"""Celery tasks for the referrals app."""
import logging
from celery import shared_task

from apps.referrals.services import ReferralService

logger = logging.getLogger(__name__)


@shared_task(name='apps.referrals.tasks.process_referral_expiries')
def process_referral_expiries() -> dict:
    """Daily Europe/London job to expire overdue rewards and send 30d/7d reminders."""
    result = ReferralService.process_expiries_and_reminders()
    logger.info('process_referral_expiries completed: %s', result)
    return result
