"""Scheduled jobs for the monthly driver promotion.

Both tasks are safe to run any number of times, concurrently or after a restart:

* ``refresh_monthly_driver_rewards`` recomputes progress for every active driver
  for a period. The database constraint gives one record per driver per month, so
  repetition cannot create a second reward.
* ``close_previous_month_rewards`` does the same for the month that just ended and
  claims the "qualified" milestone once per driver.

Neither task moves money. ``payouts_enabled`` stays False on the program, so a
qualified reward is recorded and displayed but never credited automatically.
"""

from __future__ import annotations

import logging

from celery import shared_task
from django.contrib.auth import get_user_model

from .services.monthly_reward import (
    claim_milestones,
    get_active_program,
    previous_month,
    refresh_monthly_reward,
)

logger = logging.getLogger(__name__)


def _active_driver_ids():
    User = get_user_model()
    from taxi.drivers.models import DriverProfile

    return list(
        DriverProfile.objects.filter(user__is_active=True).values_list(
            "user_id", flat=True
        )
    )


@shared_task(name="incentives.refresh_monthly_driver_rewards")
def refresh_monthly_driver_rewards(year=None, month=None):
    """Recompute the current (or given) period for every active driver."""
    User = get_user_model()
    program = get_active_program(year, month)
    if program is None:
        return {"refreshed": 0, "reason": "no_active_program"}

    refreshed = 0
    qualified = 0
    for user_id in _active_driver_ids():
        driver = User.objects.filter(pk=user_id).first()
        if driver is None:
            continue
        record, _created = refresh_monthly_reward(driver, year, month, program)
        if record is None:
            continue
        refreshed += 1
        claim_milestones(driver, record)
        if record.status == "qualified":
            qualified += 1

    logger.info("monthly reward refresh: %s refreshed, %s qualified", refreshed, qualified)
    return {"refreshed": refreshed, "qualified": qualified}


@shared_task(name="incentives.close_previous_month_rewards")
def close_previous_month_rewards():
    """Finalise last month's promotion (qualification only, never a payout)."""
    from .services.monthly_reward import local_now

    now = local_now()
    year, month = previous_month(now.year, now.month)
    result = refresh_monthly_driver_rewards(year, month)
    return {"period": f"{year}-{month:02d}", **result}
