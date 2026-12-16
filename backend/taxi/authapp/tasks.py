"""Retry a failed YALA Rider approval SMS. Approval itself is already complete."""

import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2, default_retry_delay=120, name="authapp.tasks.send_rider_approval_sms")
def send_rider_approval_sms_task(self, user_id: int) -> str:
    from authapp.rider_approval_sms import deliver_rider_approval_sms

    try:
        result = deliver_rider_approval_sms(user_id)
    except Exception as exc:
        logger.exception("Rider approval SMS task failed for user %s", user_id)
        raise self.retry(exc=exc)
    if result == "retry":
        raise self.retry()
    return result
