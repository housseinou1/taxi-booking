from django.conf import settings
from django.db import models


CATEGORIES = (
    ("driver", "YALA Driver"),
    ("rider", "YALA Rider"),
    ("courier", "YALA Delivery"),
)

LEVELS = (
    (1000, "Bronze Ambassador"),
    (5000, "Silver Ambassador"),
    (10000, "Gold Ambassador"),
    (25000, "Diamond Ambassador"),
    (50000, "YALA Elite Ambassador"),
)


class ProgramSettings(models.Model):
    """CEO-controlled program settings. One active row."""

    enabled = models.BooleanField(default=True)
    driver_points = models.PositiveIntegerField(default=100)
    rider_points = models.PositiveIntegerField(default=50)
    courier_points = models.PositiveIntegerField(default=100)
    driver_reward_mru = models.DecimalField(max_digits=12, decimal_places=2, default=1000)
    rider_reward_mru = models.DecimalField(max_digits=12, decimal_places=2, default=500)
    courier_reward_mru = models.DecimalField(max_digits=12, decimal_places=2, default=1000)
    point_threshold = models.PositiveIntegerField(default=1000)
    monthly_budget_alert_mru = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Ambassador program settings"


class AmbassadorIdentity(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ambassador_identity",
    )
    code = models.CharField(max_length=12, unique=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)


class AmbassadorReferral(models.Model):
    STATUS = (
        ("pending", "Pending"),
        ("validated", "Validated"),
        ("rejected", "Rejected"),
        ("reversed", "Reversed"),
        ("flagged", "Flagged"),
    )

    referrer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ambassador_referrals_made",
    )
    referee = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ambassador_referral_received",
    )
    category = models.CharField(max_length=16, choices=CATEGORIES)
    status = models.CharField(max_length=16, choices=STATUS, default="pending")
    city = models.CharField(max_length=80, blank=True, default="")
    device_id = models.CharField(max_length=128, blank=True, default="")
    qualifying_source = models.CharField(max_length=64, blank=True, default="")
    points_awarded = models.PositiveIntegerField(default=0)
    suspicious = models.BooleanField(default=False)
    suspicious_reason = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    validated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["referrer", "category", "status"]),
            models.Index(fields=["status", "city"]),
        ]


class AmbassadorLedger(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ambassador_ledger",
    )
    category = models.CharField(max_length=16, choices=CATEGORIES)
    kind = models.CharField(max_length=16)
    points = models.IntegerField()
    referral = models.ForeignKey(
        AmbassadorReferral, null=True, blank=True, on_delete=models.SET_NULL
    )
    note = models.CharField(max_length=255, blank=True, default="")
    idempotency_key = models.CharField(max_length=80, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)


class AmbassadorBalance(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ambassador_balances",
    )
    category = models.CharField(max_length=16, choices=CATEGORIES)
    points_available = models.PositiveIntegerField(default=0)
    points_lifetime = models.PositiveIntegerField(default=0)
    rewards_available_mru = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    rewards_lifetime_mru = models.DecimalField(max_digits=12, decimal_places=2, default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "category"], name="unique_ambassador_balance"
            )
        ]


class AmbassadorReward(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ambassador_rewards",
    )
    category = models.CharField(max_length=16, choices=CATEGORIES)
    points_redeemed = models.PositiveIntegerField()
    amount_mru = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(max_length=16, default="available")
    idempotency_key = models.CharField(max_length=80, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)


class AmbassadorWithdrawal(models.Model):
    METHODS = (
        ("bankily", "Bankily"),
        ("masrvi", "Masrvi"),
        ("sedad", "Sedad"),
    )
    STATUSES = (
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("processing", "Processing"),
        ("paid", "Paid"),
        ("failed", "Failed"),
        ("rejected", "Rejected"),
    )
    OPEN_STATUSES = ("pending", "approved", "processing")

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ambassador_withdrawals",
    )
    method = models.CharField(max_length=16, choices=METHODS)
    amount_mru = models.DecimalField(max_digits=12, decimal_places=2)
    destination = models.CharField(max_length=64)
    status = models.CharField(max_length=16, choices=STATUSES, default="pending")
    idempotency_key = models.CharField(max_length=80, unique=True)
    provider_reference = models.CharField(max_length=80, blank=True, default="")
    transaction_reference = models.CharField(max_length=80, blank=True, default="")
    failure_reason = models.CharField(max_length=255, blank=True, default="")
    provider_mode = models.CharField(max_length=32, blank=True, default="")
    allocation = models.JSONField(default=dict, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="ambassador_withdrawals_reviewed",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class AmbassadorAudit(models.Model):
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="ambassador_audits",
    )
    action = models.CharField(max_length=64)
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
