"""YALA Monthly Driver Reward — eligibility and record engine.

Business rules (CEO directive, 2026-12-05):

* a driver who completes **75 qualifying trips** in one calendar month receives
  **2 000 MRU**, in full, with **no** platform commission deducted;
* the reward is available **once per driver per calendar month**;
* the month is a *Mauritania local time* month (``Africa/Nouakchott``, UTC+0);
* only legitimate, successfully completed and paid trips count: cancelled,
  rejected, uncompleted, unpaid, refunded, fraudulent, duplicated and test rides
  are excluded;
* trips are counted, not passengers: N riders sharing one vehicle count once.

This module never moves money. ``mark_reward_paid`` is the single place a payout
is recorded and it refuses to run unless the program has ``payouts_enabled`` set
AND an existing ``WalletTransaction`` is supplied — so no automated run, retry or
admin click can credit a wallet by accident.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from taxi.rides.models import Ride

from ..models import (
    DriverMonthlyReward,
    DriverMonthlyRewardMilestone,
    MonthlyDriverRewardProgram,
)

logger = logging.getLogger(__name__)

# Mauritania has a single national time zone and no DST.
MARKET_TZ = ZoneInfo("Africa/Nouakchott")

# A ride only qualifies when the payment is confirmed and is not a test payment.
PAID_STATUSES = ("paid",)
NON_TEST_METHODS = ("test",)


def local_now():
    return timezone.now().astimezone(MARKET_TZ)


def month_bounds(year: int, month: int):
    """[start, end) of the calendar month in Mauritania local time."""
    start_local = datetime(year, month, 1, tzinfo=MARKET_TZ)
    if month == 12:
        end_local = datetime(year + 1, 1, 1, tzinfo=MARKET_TZ)
    else:
        end_local = datetime(year, month + 1, 1, tzinfo=MARKET_TZ)
    return start_local, end_local


def previous_month(year: int, month: int):
    if month == 1:
        return year - 1, 12
    return year, month - 1


def idempotency_key(driver_id, year: int, month: int) -> str:
    return f"monthly-reward:{driver_id}:{year}-{month:02d}"


def get_active_program(year: int = None, month: int = None):
    """The program that covers the given month (defaults to the current month)."""
    if year is None or month is None:
        now = local_now()
        year, month = now.year, now.month

    queryset = MonthlyDriverRewardProgram.objects.filter(is_active=True)
    for program in queryset:
        if program.active_for(year, month):
            return program

    return MonthlyDriverRewardProgram.objects.filter(
        code=MonthlyDriverRewardProgram.DEFAULT_CODE
    ).first() or queryset.first()


def count_qualifying_trips(driver, year: int, month: int, ride_types=None) -> int:
    """Number of qualifying completed trips for ``driver`` in that local month.

    A trip qualifies when it is ``completed`` inside the month window, belongs to
    one of the program's ride categories, and has a confirmed (non-test) payment
    that has not been refunded. Share rides are counted once per shared session so
    that several passengers in one vehicle are a single trip.
    """
    from payments.models import Payment

    start, end = month_bounds(year, month)
    categories = list(ride_types or [])

    completed = Ride.objects.filter(
        driver=driver,
        status="completed",
        completed_at__isnull=False,
        completed_at__gte=start,
        completed_at__lt=end,
    )
    if categories:
        # Ride.ride_type is stored in mixed case across the codebase ("Regular"
        # from the API, "regular" from legacy rows), so match case-insensitively.
        type_filter = Q()
        for category in categories:
            type_filter |= Q(ride_type__iexact=category)
        completed = completed.filter(type_filter)

    ride_ids = list(completed.values_list("id", flat=True))
    if not ride_ids:
        return 0

    paid_ride_ids = set(
        Payment.objects.filter(ride_id__in=ride_ids)
        .filter(Q(status__in=PAID_STATUSES))
        .exclude(method__in=NON_TEST_METHODS)
        .values_list("ride_id", flat=True)
    )
    if not paid_ride_ids:
        return 0

    counted_rides = completed.filter(id__in=paid_ride_ids)

    # Share: one vehicle carrying N passengers = one trip.
    share_sessions = set(
        counted_rides.filter(share_session_id__isnull=False)
        .values_list("share_session_id", flat=True)
    )
    standalone = counted_rides.filter(share_session_id__isnull=True).count()

    return standalone + len(share_sessions)


def _resolve_status(record, qualified: bool) -> str:
    """Never downgrade a reward that already moved past "qualified"."""
    if record.status in ("approved", "pending_payout", "paid", "rejected", "void"):
        return record.status
    return "qualified" if qualified else "in_progress"


def refresh_monthly_reward(driver, year: int = None, month: int = None, program=None):
    """Create or refresh this driver's record for the month, idempotently.

    Returns ``(record, created)``. Safe to call any number of times, from any
    number of processes: the unique constraint on
    ``(driver, period_year, period_month)`` plus ``get_or_create`` guarantees a
    single row per driver per month.
    """
    now = local_now()
    year = year or now.year
    month = month or now.month
    program = program or get_active_program(year, month)

    if program is None:
        return None, False

    key = idempotency_key(driver.pk, year, month)
    record, created = DriverMonthlyReward.objects.get_or_create(
        driver=driver,
        period_year=year,
        period_month=month,
        defaults={
            "program": program,
            "target_trips": program.target_trips,
            "reward_amount": Decimal("0.00"),
            "currency": program.currency,
            "idempotency_key": key,
            "status": "in_progress",
        },
    )

    with transaction.atomic():
        locked = DriverMonthlyReward.objects.select_for_update().get(pk=record.pk)
        trips = count_qualifying_trips(driver, year, month, program.ride_types)
        qualified = trips >= program.target_trips

        locked.qualifying_trips = trips
        locked.target_trips = program.target_trips
        locked.currency = program.currency
        locked.program = program
        # The full reward, never a percentage: no commission is deducted here.
        locked.reward_amount = program.reward_amount if qualified else Decimal("0.00")
        locked.status = _resolve_status(locked, qualified)
        locked.computed_at = timezone.now()
        if qualified and locked.qualified_at is None:
            locked.qualified_at = timezone.now()
        locked.save(
            update_fields=[
                "qualifying_trips",
                "target_trips",
                "currency",
                "program",
                "reward_amount",
                "status",
                "computed_at",
                "qualified_at",
                "updated_at",
            ]
        )

    return locked, created



def build_reward_payload(driver, year: int = None, month: int = None, record=None):
    """API payload for the Driver app's monthly reward card."""
    now = local_now()
    year = year or now.year
    month = month or now.month

    if record is None:
        record, _created = refresh_monthly_reward(driver, year, month)
    program = record.program if record else get_active_program(year, month)

    if record is None or program is None:
        return {
            "available": False,
            "program": None,
            "period": {"year": year, "month": month, "label": f"{year}-{month:02d}"},
            "qualifying_trips": 0,
            "trips_remaining": 0,
            "progress_percent": 0,
            "status": "unavailable",
            "payment_status": "not_eligible",
            "reward_amount": "0.00",
            "currency": "MRU",
            "history": [],
        }

    payment_status = {
        "paid": "paid",
        "approved": "pending",
        "pending_payout": "pending",
        "qualified": "pending",
        "rejected": "not_eligible",
        "void": "not_eligible",
    }.get(record.status, "not_eligible")

    history = (
        DriverMonthlyReward.objects.filter(driver=driver)
        .exclude(pk=record.pk)
        .select_related("program")
        .order_by("-period_year", "-period_month")[:6]
    )

    return {
        "available": True,
        "program": {
            "code": program.code,
            "name": program.names,
            "target_trips": program.target_trips,
            "reward_amount": str(program.reward_amount),
            "currency": program.currency,
            "ride_types": list(program.ride_types or []),
            "payouts_enabled": program.payouts_enabled,
        },
        "period": {
            "year": record.period_year,
            "month": record.period_month,
            "label": record.period_label,
        },
        "qualifying_trips": record.qualifying_trips,
        "trips_remaining": record.trips_remaining,
        "progress_percent": record.progress_percent,
        "status": record.status,
        "payment_status": payment_status,
        "reward_amount": str(record.reward_amount),
        "currency": record.currency,
        "qualified_at": record.qualified_at,
        "paid_at": record.paid_at,
        "history": [
            {
                "period": item.period_label,
                "qualifying_trips": item.qualifying_trips,
                "target_trips": item.target_trips,
                "status": item.status,
                "amount": str(item.reward_amount),
                "paid_at": item.paid_at,
            }
            for item in history
        ],
    }


MILESTONE_THRESHOLDS = (
    ("trips_25", 25),
    ("trips_50", 50),
    ("trips_65", 65),
    ("trips_75", 75),
)


def claim_milestones(driver, record):
    """Claim (and return) the milestones newly reached for this record.

    The unique constraint on the milestone row is the dedupe guarantee: a
    milestone is returned only for the caller that managed to insert it, so a
    retried or duplicated job can never notify twice.
    """
    if record is None:
        return []

    claimed = []
    reached = [(name, limit) for name, limit in MILESTONE_THRESHOLDS if record.qualifying_trips >= limit]
    if record.status == "qualified":
        reached.append(("qualified", record.target_trips))

    for name, _limit in reached:
        try:
            with transaction.atomic():
                DriverMonthlyRewardMilestone.objects.create(
                    driver=driver,
                    period_year=record.period_year,
                    period_month=record.period_month,
                    milestone=name,
                )
            claimed.append(name)
        except Exception:  # already claimed (IntegrityError) or transient failure
            continue

    return claimed


def mark_reward_paid(record, wallet_transaction=None):
    """Record an authorised payout for a qualified reward.

    Refuses unless (a) the program has payouts enabled and (b) an existing wallet
    transaction is supplied — i.e. the money has already been moved by the
    audited wallet ledger, never by this function. Idempotent: a paid reward is
    returned unchanged.
    """
    if record is None:
        return None, "missing_record"
    if record.status == "paid":
        return record, "already_paid"
    if not record.program.payouts_enabled:
        return record, "payouts_disabled"
    if record.status != "qualified":
        return record, "not_qualified"
    if wallet_transaction is None:
        return record, "missing_wallet_transaction"

    with transaction.atomic():
        locked = DriverMonthlyReward.objects.select_for_update().get(pk=record.pk)
        if locked.status == "paid":
            return locked, "already_paid"
        locked.status = "paid"
        locked.wallet_transaction = wallet_transaction
        locked.paid_at = timezone.now()
        locked.save(update_fields=["status", "wallet_transaction", "paid_at", "updated_at"])

    return locked, "paid"


def previous_period(year: int, month: int):
    """(year, month) of the period before the given one (helper for month close)."""
    return previous_month(year, month)

