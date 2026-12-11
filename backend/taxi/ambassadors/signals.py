"""Create a permanent ambassador identity when an account is created."""

import logging

from django.conf import settings
from django.db.models.signals import post_save
from django.dispatch import receiver

logger = logging.getLogger(__name__)


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def assign_ambassador_identity(sender, instance, created, **kwargs):
    """Every new rider, driver, and courier receives a code without opening Invite & Earn."""
    if not created or kwargs.get("raw"):
        return
    try:
        from ambassadors.services import ensure_identity

        ensure_identity(instance)
    except Exception:
        logger.exception(
            "Ambassador identity was not created for user_id=%s. Account creation continues.",
            instance.pk,
        )
