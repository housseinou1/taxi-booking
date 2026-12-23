"""Broadcast & Notifications Center models.

One ``Broadcast`` = one CEO/admin campaign. ``BroadcastRecipient`` rows carry
per-recipient delivery state; ``unique_together(broadcast, user)`` is the
hard deduplication guarantee — a user targeted through several groups still
receives exactly one notification.
"""
from django.conf import settings
from django.db import models
from django.utils import timezone


class BroadcastCategory(models.TextChoices):
    GENERAL = "general", "General announcement"
    EMERGENCY = "emergency", "Emergency alert"
    APP_UPDATE = "app_update", "Application update"
    MAINTENANCE = "maintenance", "Maintenance notice"
    SECURITY = "security", "Security alert"
    ADMINISTRATIVE = "administrative", "Administrative instruction"
    PROMOTION = "promotion", "Promotion"
    REWARD = "reward", "Reward and bonus"
    SERVICE_ANNOUNCEMENT = "service_announcement", "New service announcement"
    NEW_CITY = "new_city", "New city announcement"
    REMINDER = "reminder", "Important reminder"
    COMPANY = "company", "Company communication"


class BroadcastPriority(models.TextChoices):
    LOW = "low", "Low"
    NORMAL = "normal", "Normal"
    HIGH = "high", "High"
    URGENT = "urgent", "Urgent"


class BroadcastStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    SCHEDULED = "scheduled", "Scheduled"
    SENDING = "sending", "Sending"
    SENT = "sent", "Sent"
    CANCELLED = "cancelled", "Cancelled"
    FAILED = "failed", "Failed"
    EXPIRED = "expired", "Expired"


class RecipientStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    SUBMITTED = "submitted", "Submitted to provider"
    FAILED = "failed", "Failed"
    SKIPPED = "skipped", "Skipped"


CHANNELS = ("push", "in_app", "email", "sms")
PUSH_APP_TYPES = ("rider", "driver", "delivery", "web")
PUSH_DEVICE_TYPES = ("android", "ios", "web")

DEFAULT_EXPIRY_HOURS = 72
LANGUAGES = ("en", "fr", "ar")


class BroadcastTemplate(models.Model):
    """Reusable trilingual message template."""

    key = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=160)
    category = models.CharField(
        max_length=32, choices=BroadcastCategory.choices, default=BroadcastCategory.GENERAL
    )
    title_en = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200, blank=True, default="")
    title_ar = models.CharField(max_length=200, blank=True, default="")
    body_en = models.TextField(blank=True, default="")
    body_fr = models.TextField(blank=True, default="")
    body_ar = models.TextField(blank=True, default="")
    action_label = models.CharField(max_length=80, blank=True, default="")
    action_url = models.CharField(max_length=255, blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="broadcast_templates_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Broadcast(models.Model):
    """One mass-message campaign created by the CEO or an authorized admin."""

    reference = models.CharField(max_length=32, unique=True)
    category = models.CharField(
        max_length=32, choices=BroadcastCategory.choices, default=BroadcastCategory.GENERAL
    )
    priority = models.CharField(
        max_length=16, choices=BroadcastPriority.choices, default=BroadcastPriority.NORMAL
    )
    status = models.CharField(
        max_length=16, choices=BroadcastStatus.choices, default=BroadcastStatus.DRAFT
    )

    title_en = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200, blank=True, default="")
    title_ar = models.CharField(max_length=200, blank=True, default="")
    body_en = models.TextField(blank=True, default="")
    body_fr = models.TextField(blank=True, default="")
    body_ar = models.TextField(blank=True, default="")

    image = models.ImageField(upload_to="broadcasts/", null=True, blank=True)
    action_label = models.CharField(max_length=80, blank=True, default="")
    action_url = models.CharField(max_length=255, blank=True, default="")

    # Audience — JSON list of group keys resolved by broadcasts.audience plus
    # explicit user ids / city names stored in their own fields.
    recipient_groups = models.JSONField(default=list, blank=True)
    cities = models.JSONField(default=list, blank=True)
    target_platforms = models.JSONField(default=list, blank=True)      # android / ios
    target_apps = models.JSONField(default=list, blank=True)           # rider / driver / delivery
    target_app_versions = models.JSONField(default=list, blank=True)   # ["1.2.3"]
    channels = models.JSONField(default=list, blank=True)              # push/in_app/email/sms

    scheduled_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    is_test = models.BooleanField(default=False)
    sms_approved = models.BooleanField(default=False)
    target_app_for_update = models.CharField(max_length=16, blank=True, default="")
    announced_version = models.CharField(max_length=32, blank=True, default="")

    estimated_recipients = models.PositiveIntegerField(default=0)
    submitted_count = models.PositiveIntegerField(default=0)
    failed_count = models.PositiveIntegerField(default=0)
    skipped_count = models.PositiveIntegerField(default=0)
    opted_out_count = models.PositiveIntegerField(default=0)
    last_error = models.TextField(blank=True, default="")

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="broadcasts_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.reference

    def localized(self, language: str) -> dict:
        """Return the best available title/body for a recipient language."""
        code = (language or "fr")[:2]
        if code not in LANGUAGES:
            code = "fr"
        title = getattr(self, f"title_{code}") or self.title_en or self.title_fr
        body = getattr(self, f"body_{code}") or self.body_en or self.body_fr
        return {"title": title, "body": body, "language": code}

    @property
    def is_terminal(self) -> bool:
        return self.status in {
            BroadcastStatus.SENT,
            BroadcastStatus.CANCELLED,
            BroadcastStatus.FAILED,
            BroadcastStatus.EXPIRED,
        }

    @property
    def is_editable(self) -> bool:
        return self.status in {BroadcastStatus.DRAFT, BroadcastStatus.SCHEDULED}


class BroadcastRecipient(models.Model):
    """Per-recipient delivery state for one broadcast.

    ``unique_together(broadcast, user)`` is the deduplication guarantee:
    audience resolution may list a user through several groups, but only one
    recipient row — therefore one notification — ever exists per broadcast.
    """

    broadcast = models.ForeignKey(
        Broadcast, on_delete=models.CASCADE, related_name="recipients"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="broadcast_deliveries"
    )
    notification = models.ForeignKey(
        "notifications.NotificationHistory", null=True, blank=True,
        on_delete=models.SET_NULL, related_name="broadcast_links",
    )
    status = models.CharField(
        max_length=16, choices=RecipientStatus.choices, default=RecipientStatus.PENDING
    )
    channels_attempted = models.JSONField(default=list, blank=True)
    push_submitted = models.PositiveIntegerField(default=0)
    push_failed = models.PositiveIntegerField(default=0)
    provider_error = models.TextField(blank=True, default="")
    submitted_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("broadcast", "user")
        ordering = ["id"]

    def __str__(self):
        return f"{self.broadcast.reference} → {self.user_id} ({self.status})"


class BroadcastRecipientGroup(models.Model):
    """Explicitly selected individual recipients for one broadcast."""

    broadcast = models.ForeignKey(
        Broadcast, on_delete=models.CASCADE, related_name="manual_recipients"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="broadcast_manual_selections",
    )

    class Meta:
        unique_together = ("broadcast", "user")


def default_expiry(hours: int = DEFAULT_EXPIRY_HOURS):
    return timezone.now() + timezone.timedelta(hours=hours)
