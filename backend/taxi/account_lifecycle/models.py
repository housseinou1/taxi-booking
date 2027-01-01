from django.conf import settings
from django.db import models


class AccountRecord(models.Model):
    """Overlay lifecycle state for a driver, rider or courier account.

    Approval, document verification and online availability stay on their
    existing models. This record stores suspension windows, deactivation,
    removal archives and identity holds used to block restriction bypass.
    """

    STATUS_CHOICES = [
        ("pending_approval", "Pending Approval"),
        ("active", "Active"),
        ("suspended", "Suspended"),
        ("deactivated", "Deactivated"),
        ("rejected", "Rejected"),
        ("removed", "Removed"),
    ]

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="account_record",
    )
    domain = models.CharField(max_length=20, default="rider")
    stored_status = models.CharField(max_length=32, choices=STATUS_CHOICES, default="active")
    suspension_reason = models.TextField(blank=True, default="")
    suspension_notes = models.TextField(blank=True, default="")
    suspension_starts_at = models.DateTimeField(null=True, blank=True)
    suspension_ends_at = models.DateTimeField(null=True, blank=True)
    suspended_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="lifecycle_suspensions",
    )
    deactivation_reason = models.TextField(blank=True, default="")
    deactivated_at = models.DateTimeField(null=True, blank=True)
    deactivated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="lifecycle_deactivations",
    )
    removal_reason = models.TextField(blank=True, default="")
    removal_notes = models.TextField(blank=True, default="")
    removed_at = models.DateTimeField(null=True, blank=True)
    removed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="lifecycle_removals",
    )
    archive_name = models.CharField(max_length=255, blank=True, default="")
    archive_identification = models.CharField(max_length=80, blank=True, default="")
    archive_phone = models.CharField(max_length=40, blank=True, default="")
    archive_city = models.CharField(max_length=120, blank=True, default="")
    identity_hold = models.BooleanField(default=False)
    hold_email = models.CharField(max_length=254, blank=True, default="")
    hold_phone = models.CharField(max_length=40, blank=True, default="")
    hold_national_id = models.CharField(max_length=80, blank=True, default="")
    anonymized = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["stored_status", "domain"]),
            models.Index(fields=["identity_hold"]),
        ]


class AccountAuditEvent(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="account_lifecycle_events",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="account_lifecycle_actions",
    )
    domain = models.CharField(max_length=20, default="rider")
    action = models.CharField(max_length=40)
    reason = models.TextField(blank=True, default="")
    notes = models.TextField(blank=True, default="")
    previous_status = models.CharField(max_length=32, blank=True, default="")
    new_status = models.CharField(max_length=32, blank=True, default="")
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class RegistrationArchive(models.Model):
    """Archive of a single pending role registration.

    Unlike AccountRecord — which tracks whole-account removal — this row
    archives one pending role registration (driver / rider / courier) so a
    multi-role user keeps every other approved role untouched. While a row
    is active (not restored, not deleted) the matching registration status
    field on the domain model holds the value "archived", which excludes it
    from every pending/active queue and makes approval endpoints reject it.
    Restoration writes the original status back — always a pending state,
    never an approval.
    """

    DOMAIN_CHOICES = [
        ("driver", "Driver"),
        ("rider", "Rider"),
        ("courier", "Courier"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="registration_archives",
    )
    domain = models.CharField(max_length=20, choices=DOMAIN_CHOICES, db_index=True)
    previous_status = models.CharField(max_length=32)
    reason = models.TextField()
    notes = models.TextField(blank=True, default="")
    archived_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="registration_archives_created",
    )
    archived_at = models.DateTimeField(auto_now_add=True)
    restored_at = models.DateTimeField(null=True, blank=True)
    restored_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="registration_archives_restored",
    )
    restore_reason = models.TextField(blank=True, default="")
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="registration_archives_deleted",
    )
    snapshot = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-archived_at"]
        indexes = [
            models.Index(fields=["domain", "restored_at", "deleted_at"]),
            models.Index(fields=["user", "domain"]),
        ]


class AccountDataRequest(models.Model):
    """Controlled personal-data deletion or anonymization request."""

    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("completed", "Completed"),
        ("rejected", "Rejected"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="account_data_requests",
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="account_data_requests_filed",
    )
    reason = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
