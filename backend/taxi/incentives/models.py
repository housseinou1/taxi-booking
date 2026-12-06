"""
Yala Driver Incentive & Bonus System.
Rewards drivers for completing goals, working peak hours, and maintaining quality.
"""
from calendar import monthrange
from datetime import date
from decimal import Decimal
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


CAMPAIGN_TYPE_CHOICES = [
    ("daily_trip_target", "Daily Trip Target"),
    ("weekly_trip_target", "Weekly Trip Target"),
    ("peak_hour_bonus", "Peak-Hour Bonus"),
    ("weekend_bonus", "Weekend Bonus"),
    ("airport_bonus", "Airport Bonus"),
    ("new_driver_bonus", "New Driver Bonus"),
    ("referral_bonus", "Referral Bonus"),
    ("consecutive_trips_bonus", "Consecutive Trips Bonus"),
    ("ride_count", "Complete X Rides"),
    ("peak_hours", "Work During Peak Hours"),
    ("consecutive_days", "Drive X Consecutive Days"),
    ("rating", "Maintain High Rating"),
    ("city_bonus", "Drive in Specific City"),
    ("weekly_target", "Weekly Earnings Target"),
    ("first_ride_bonus", "First Ride of the Day"),
    ("intercity", "Complete Intercity Trip"),
    ("seasonal", "Seasonal Bonus"),
    ("holiday", "Holiday Bonus"),
    ("delivery_count", "Complete X Deliveries"),
]

REWARD_TYPE_CHOICES = [
    ("fixed", "Fixed Amount"),
    ("percentage", "Percentage"),
    ("per_trip", "Per Trip"),
]

PROGRAM_STATUS_CHOICES = [
    ("draft", "Draft"),
    ("active", "Active"),
    ("paused", "Paused"),
    ("completed", "Completed"),
    ("expired", "Expired"),
]


class IncentiveProgram(models.Model):
    """Admin-configured bonus campaigns."""

    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    incentive_type = models.CharField(max_length=30, choices=CAMPAIGN_TYPE_CHOICES)
    reward_type = models.CharField(max_length=20, choices=REWARD_TYPE_CHOICES, default="fixed")
    bonus_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("200"))
    target_value = models.PositiveIntegerField(default=10)
    city = models.ForeignKey("cities.City", on_delete=models.SET_NULL, null=True, blank=True)
    status = models.CharField(max_length=12, choices=PROGRAM_STATUS_CHOICES, default="draft")
    eligible_groups = models.JSONField(default=list, blank=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    max_participants = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def is_currently_active(self):
        now = timezone.now()
        if self.status != "active":
            return False
        if self.starts_at and now < self.starts_at:
            return False
        if self.ends_at and now > self.ends_at:
            return False
        return True

    def __str__(self):
        return f"{self.name} ({self.bonus_amount} MRU)"


class DriverIncentiveProgress(models.Model):
    """Tracks a driver's progress toward an incentive."""

    STATUS_CHOICES = [
        ("in_progress", "In Progress"),
        ("completed", "Completed"),
        ("paid", "Paid"),
        ("expired", "Expired"),
    ]

    driver = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="incentive_progress")
    program = models.ForeignKey(IncentiveProgram, on_delete=models.CASCADE, related_name="participants")
    current_value = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default="in_progress")
    completed_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    bonus_earned = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    pending_bonus = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    qualifying_earnings = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    enrolled_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("driver", "program")
        ordering = ["-enrolled_at"]

    @property
    def progress_percent(self):
        if self.program.target_value == 0:
            return 100
        return min(100, int(self.current_value / self.program.target_value * 100))

    @property
    def trips_remaining(self):
        return max(0, self.program.target_value - self.current_value)

    def __str__(self):
        return f"{self.driver.first_name} - {self.program.name}: {self.current_value}/{self.program.target_value}"


class BonusPayment(models.Model):
    """Record of bonus owed or paid to a driver."""

    PAYOUT_STATUS_CHOICES = [
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("paid", "Paid"),
        ("rejected", "Rejected"),
    ]

    driver = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="bonus_payments")
    program = models.ForeignKey(IncentiveProgram, on_delete=models.SET_NULL, null=True, blank=True)
    progress = models.ForeignKey(
        DriverIncentiveProgress,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bonus_payments",
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    reason = models.CharField(max_length=200)
    payout_status = models.CharField(max_length=12, choices=PAYOUT_STATUS_CHOICES, default="pending", db_index=True)
    wallet_transaction = models.ForeignKey(
        "payments.WalletTransaction",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="incentive_bonuses",
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_bonus_payments",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(auto_now_add=True)
    admin_note = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        ordering = ["-paid_at"]

    def __str__(self):
        return f"{self.driver.first_name}: {self.amount} MRU - {self.reason}"


DEFAULT_QUALIFYING_RIDE_TYPES = ("Regular", "Comfort", "XL")


class MonthlyDriverRewardProgram(models.Model):
    """Approved monthly driver promotion ("YALA Monthly Driver Reward").

    Business rules (CEO directive): a driver who completes at least
    ``target_trips`` qualifying trips inside one calendar month receives
    ``reward_amount`` MRU, in full, with no platform commission deducted from it.

    This row is configuration only. Progress and money live in
    :class:`DriverMonthlyReward`, which is unique per driver per month — that
    constraint is the primary defence against duplicate rewards.
    """

    DEFAULT_CODE = "yala_monthly_driver_reward"

    code = models.CharField(max_length=64, unique=True, default=DEFAULT_CODE)
    name_en = models.CharField(max_length=200, default="YALA Monthly Driver Reward")
    name_fr = models.CharField(
        max_length=200, default="Prime mensuelle des chauffeurs YALA"
    )
    name_ar = models.CharField(max_length=200, default="المكافأة الشهرية لسائقي يالا")

    target_trips = models.PositiveIntegerField(default=75)
    reward_amount = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("2000.00")
    )
    currency = models.CharField(max_length=10, default="MRU")

    # Ride categories that count. Share is deliberately excluded: the directive
    # covers Regular, Confort and XL.
    ride_types = models.JSONField(default=list, blank=True)
    # [] means "every operating city".
    city_scope = models.JSONField(default=list, blank=True)

    starts_on = models.DateField(null=True, blank=True)
    ends_on = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    # Payouts stay disabled until the CEO authorises them explicitly.
    payouts_enabled = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-is_active", "-created_at"]

    def clean(self):
        super().clean()
        if self.target_trips < 1:
            raise ValidationError({"target_trips": "Target must be at least 1 trip."})
        if self.reward_amount is None or self.reward_amount <= 0:
            raise ValidationError({"reward_amount": "Reward must be positive."})
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValidationError({"ends_on": "End date must not precede start date."})

    def save(self, *args, **kwargs):
        if not self.ride_types:
            self.ride_types = list(DEFAULT_QUALIFYING_RIDE_TYPES)
        super().save(*args, **kwargs)

    def active_for(self, year, month):
        """True when the program covers the given calendar month."""
        if not self.is_active:
            return False
        first_day = date(year, month, 1)
        last_day = date(year, month, monthrange(year, month)[1])
        if self.starts_on and last_day < self.starts_on:
            return False
        if self.ends_on and first_day > self.ends_on:
            return False
        return True

    @property
    def names(self):
        return {"en": self.name_en, "fr": self.name_fr, "ar": self.name_ar}

    def __str__(self):
        return (
            f"{self.name_en} ({self.target_trips} trips -> "
            f"{self.reward_amount} {self.currency})"
        )



class DriverMonthlyReward(models.Model):
    """One driver's monthly promotion record.

    ``UniqueConstraint(driver, period_year, period_month)`` makes a second reward
    for the same driver and month physically impossible, whatever the retry
    pattern (repeated requests, concurrent jobs, restarts, admin retries).
    """

    STATUS_CHOICES = [
        ("in_progress", "In Progress"),
        ("qualified", "Qualified (awaiting approval)"),
        ("approved", "Approved (awaiting payment)"),
        ("pending_payout", "Pending Payout"),  # legacy alias of approved
        ("paid", "Paid"),
        ("rejected", "Rejected"),
        ("void", "Void"),
    ]

    driver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="monthly_rewards",
    )
    program = models.ForeignKey(
        MonthlyDriverRewardProgram,
        on_delete=models.PROTECT,
        related_name="rewards",
    )

    period_year = models.PositiveSmallIntegerField()
    period_month = models.PositiveSmallIntegerField()

    qualifying_trips = models.PositiveIntegerField(default=0)
    target_trips = models.PositiveIntegerField(default=75)
    reward_amount = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    currency = models.CharField(max_length=10, default="MRU")

    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default="in_progress", db_index=True
    )

    wallet_transaction = models.ForeignKey(
        "payments.WalletTransaction",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="monthly_reward_payouts",
    )

    # Unique, human-readable idempotency key: "monthly-reward:<driver>:<YYYY-MM>".
    idempotency_key = models.CharField(max_length=120, unique=True)

    computed_at = models.DateTimeField(null=True, blank=True)
    qualified_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # ── Approval workflow (auditable) ────────────────────────────────────────
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_monthly_rewards",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    rejected_reason = models.CharField(max_length=300, blank=True, default="")
    approval_note = models.CharField(max_length=300, blank=True, default="")

    # Two-person control: a SECOND officer must authorise the payment, and the
    # same person may never fill both roles.
    payment_authorized_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="authorized_monthly_reward_payments",
    )
    payment_authorized_at = models.DateTimeField(null=True, blank=True)
    payment_authorization_note = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        ordering = ["-period_year", "-period_month"]
        constraints = [
            models.UniqueConstraint(
                fields=["driver", "period_year", "period_month"],
                name="uniq_driver_monthly_reward_per_month",
            )
        ]
        indexes = [
            models.Index(
                fields=["period_year", "period_month", "status"],
                name="idx_dmr_period_status",
            )
        ]

    @property
    def trips_remaining(self):
        return max(0, self.target_trips - self.qualifying_trips)

    @property
    def progress_percent(self):
        if not self.target_trips:
            return 100
        return min(100, int(self.qualifying_trips * 100 / self.target_trips))

    @property
    def period_label(self):
        return f"{self.period_year}-{self.period_month:02d}"

    def __str__(self):
        return (
            f"{self.driver_id} {self.period_label}: "
            f"{self.qualifying_trips}/{self.target_trips}"
        )


class DriverMonthlyRewardMilestone(models.Model):
    """Notification de-duplication record for the monthly promotion.

    Inserting the row is what "claims" a milestone: the notification is only sent
    when the insert succeeds, so restarts, retries and duplicate scheduled jobs
    cannot notify the same driver twice for the same milestone.
    """

    MILESTONE_CHOICES = [
        ("announcement", "Promotion Announcement"),
        ("trips_25", "25 Trips"),
        ("trips_50", "50 Trips"),
        ("trips_65", "65 Trips"),
        ("trips_75", "75 Trips"),
        ("qualified", "Reward Qualified"),
        ("credited", "Reward Credited"),
    ]

    driver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="monthly_reward_milestones",
    )
    period_year = models.PositiveSmallIntegerField()
    period_month = models.PositiveSmallIntegerField()
    milestone = models.CharField(max_length=20, choices=MILESTONE_CHOICES)
    notified_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-notified_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["driver", "period_year", "period_month", "milestone"],
                name="uniq_driver_monthly_reward_milestone",
            )
        ]

    def __str__(self):
        return (
            f"{self.driver_id} {self.period_year}-{self.period_month:02d} "
            f"{self.milestone}"
        )

