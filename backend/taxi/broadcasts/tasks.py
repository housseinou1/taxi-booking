"""Background delivery for broadcasts.

Idempotent by design (CELERY_TASK_ACKS_LATE + REJECT_ON_WORKER_LOST mean a
task may run twice): per-recipient rows in ``pending`` are the work queue, so
a retried or beat-resumed run only ever sends to recipients not yet served.
Large broadcasts stream recipients in small chunks with a pause so they never
starve ride / delivery / payment traffic.
"""
import logging
import time

from celery import shared_task
from django.db.models import Count, Q
from django.utils import timezone

from .audience import resolve_recipient_ids
from .models import Broadcast, BroadcastRecipient, BroadcastStatus, RecipientStatus

logger = logging.getLogger(__name__)

CHUNK_SIZE = 100
CHUNK_PAUSE_SECONDS = 0.4


def _materialize_recipients(broadcast: Broadcast) -> int:
    """Create pending BroadcastRecipient rows for the resolved audience."""
    resolved = resolve_recipient_ids(broadcast)
    existing = set(broadcast.recipients.values_list("user_id", flat=True))
    new_ids = resolved["user_ids"] - existing
    BroadcastRecipient.objects.bulk_create(
        [BroadcastRecipient(broadcast=broadcast, user_id=uid) for uid in new_ids],
        batch_size=500,
        ignore_conflicts=True,  # unique_together(broadcast, user) — dedup hard guarantee
    )
    broadcast.opted_out_count = len(resolved["skipped_opt_out"])
    broadcast.estimated_recipients = len(resolved["user_ids"])
    broadcast.save(update_fields=["opted_out_count", "estimated_recipients", "updated_at"])
    return len(new_ids)


def _sync_counters(broadcast: Broadcast) -> None:
    rows = broadcast.recipients.aggregate(
        submitted=Count("id", filter=Q(status=RecipientStatus.SUBMITTED)),
        failed=Count("id", filter=Q(status=RecipientStatus.FAILED)),
        skipped=Count("id", filter=Q(status=RecipientStatus.SKIPPED)),
    )
    broadcast.submitted_count = rows["submitted"]
    broadcast.failed_count = rows["failed"]
    # Deterministic merge — safe to recompute on every re-run.
    broadcast.skipped_count = broadcast.opted_out_count + rows["skipped"]


@shared_task(name="broadcasts.tasks.dispatch_broadcast_task")
def dispatch_broadcast_task(broadcast_id: int) -> dict:
    """Send a broadcast to every pending recipient, in controlled chunks."""
    from .dispatch import dispatch_to_recipient

    try:
        broadcast = Broadcast.objects.get(pk=broadcast_id)
    except Broadcast.DoesNotExist:
        return {"error": "broadcast not found"}

    if broadcast.is_terminal or broadcast.status == BroadcastStatus.CANCELLED:
        return {"status": broadcast.status}
    if broadcast.expires_at and timezone.now() > broadcast.expires_at:
        broadcast.status = BroadcastStatus.EXPIRED
        broadcast.save(update_fields=["status", "updated_at"])
        return {"status": "expired"}

    broadcast.status = BroadcastStatus.SENDING
    broadcast.save(update_fields=["status", "updated_at"])
    _materialize_recipients(broadcast)

    sent = failed = 0
    pending_qs = broadcast.recipients.filter(status=RecipientStatus.PENDING).select_related("user")
    while True:
        if broadcast.expires_at and timezone.now() > broadcast.expires_at:
            broadcast.status = BroadcastStatus.EXPIRED
            broadcast.save(update_fields=["status", "updated_at"])
            logger.warning("Broadcast %s expired mid-flight", broadcast.reference)
            break
        batch = list(pending_qs[:CHUNK_SIZE])
        if not batch:
            break
        for recipient in batch:
            try:
                dispatch_to_recipient(broadcast, recipient)
                if recipient.status == RecipientStatus.FAILED:
                    failed += 1
                else:
                    sent += 1
            except Exception as exc:  # keep the batch alive on per-user errors
                failed += 1
                recipient.status = RecipientStatus.FAILED
                recipient.provider_error = str(exc)[:2000]
                recipient.save(update_fields=["status", "provider_error", "updated_at"])
                logger.exception("Broadcast %s recipient %s failed", broadcast.reference, recipient.pk)
        time.sleep(CHUNK_PAUSE_SECONDS)  # rate limiting — never starve live traffic
        broadcast.refresh_from_db(fields=["status"])
        if broadcast.status == BroadcastStatus.CANCELLED:
            break

    _sync_counters(broadcast)
    remaining = broadcast.recipients.filter(status=RecipientStatus.PENDING).count()
    if broadcast.status != BroadcastStatus.EXPIRED:
        broadcast.status = BroadcastStatus.SENT if not remaining else BroadcastStatus.SENDING
    broadcast.sent_at = timezone.now()
    broadcast.save(
        update_fields=["status", "sent_at", "submitted_count", "failed_count", "skipped_count", "updated_at"]
    )
    logger.info(
        "Broadcast %s done: submitted=%s failed=%s remaining=%s",
        broadcast.reference, sent, failed, remaining,
    )
    return {"submitted": sent, "failed": failed, "remaining": remaining}


@shared_task(name="broadcasts.tasks.process_scheduled_broadcasts_task")
def process_scheduled_broadcasts_task() -> dict:
    """Beat task (every 60s): dispatch due scheduled broadcasts and resume
    interrupted sends. Also expires stale scheduled/draft-in-flight rows."""
    now = timezone.now()
    dispatched = []

    due = Broadcast.objects.filter(status=BroadcastStatus.SCHEDULED, scheduled_at__lte=now)
    for broadcast in due:
        if broadcast.expires_at and broadcast.expires_at <= now:
            broadcast.status = BroadcastStatus.EXPIRED
            broadcast.save(update_fields=["status", "updated_at"])
            continue
        broadcast.status = BroadcastStatus.SENDING
        broadcast.save(update_fields=["status", "updated_at"])
        dispatch_broadcast_task.delay(broadcast.pk)
        dispatched.append(broadcast.reference)

    # Resume broadcasts interrupted mid-send (worker restart etc.) — pending
    # recipients are the queue, so re-dispatching never double-sends.
    stale_cutoff = now - timezone.timedelta(minutes=10)
    for broadcast in Broadcast.objects.filter(status=BroadcastStatus.SENDING, updated_at__lt=stale_cutoff):
        dispatch_broadcast_task.delay(broadcast.pk)
        dispatched.append(broadcast.reference)

    # Expire scheduled broadcasts that missed their window entirely.
    Broadcast.objects.filter(
        status=BroadcastStatus.SCHEDULED,
        expires_at__isnull=False,
        expires_at__lt=now,
    ).update(status=BroadcastStatus.EXPIRED, updated_at=now)

    return {"dispatched": dispatched}


@shared_task(name="broadcasts.tasks.sync_broadcast_reads_task")
def sync_broadcast_reads_task() -> dict:
    """Hourly: copy real read state from NotificationHistory into recipients."""
    from .dispatch import refresh_read_states

    updated = 0
    for broadcast in Broadcast.objects.filter(status=BroadcastStatus.SENT):
        updated += refresh_read_states(broadcast)
    return {"read_marked": updated}
