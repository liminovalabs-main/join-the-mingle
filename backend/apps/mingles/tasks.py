"""Celery tasks for Mingle lifecycle transitions and referral minting."""
from datetime import timedelta
import logging

from celery import shared_task
from django.db import transaction
from django.utils import timezone

from apps.mingles.models import Mingle

logger = logging.getLogger(__name__)


@shared_task(name='apps.mingles.tasks.complete_ended_mingles')
def complete_ended_mingles() -> dict:
    """Transition ended published mingles to `completed` and mint referral rewards."""
    now = timezone.now()
    completed_ids = []

    candidate_ids = list(
        Mingle.objects.filter(status='published').values_list('id', flat=True)
    )
    for mingle_id in candidate_ids:
        mingle_completed = None
        with transaction.atomic():
            mingle = Mingle.objects.select_for_update().filter(id=mingle_id, status='published').first()
            if not mingle:
                continue
            start_dt = mingle.event_start_dt
            if not start_dt:
                from apps.bookings.services import _get_mingle_start_dt
                start_dt = _get_mingle_start_dt(mingle)
            end_dt = start_dt + timedelta(minutes=mingle.duration_minutes or 120)
            if end_dt <= now:
                mingle.status = 'completed'
                mingle.save(update_fields=['status', 'updated_at'])
                mingle_completed = mingle
                completed_ids.append(str(mingle.id))

        if mingle_completed is not None:
            try:
                from apps.referrals.services import ReferralService
                ReferralService.mint_rewards_for_completed_mingle(mingle_completed)
            except Exception as exc:
                logger.exception('Referral minting failed for completed mingle %s: %s', mingle_completed.id, exc)

    return {'completed_count': len(completed_ids), 'mingle_ids': completed_ids}
