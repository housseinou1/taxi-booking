from __future__ import annotations

import uuid

from datetime import date, datetime

from django.conf import settings
from django.db import models
from django.utils import timezone


class DocumentStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    PENDING_APPROVAL = "pending_approval", "Pending approval"
    APPROVED = "approved", "Approved"
    SIGNED = "signed", "Signed"
    ISSUED = "issued", "Issued"
    ARCHIVED = "archived", "Archived"
    CANCELLED = "cancelled", "Cancelled"


class CorrespondenceDirection(models.TextChoices):
    OUTGOING = "outgoing", "Outgoing"
    INCOMING = "incoming", "Incoming"


class CompanyIdentitySettings(models.Model):
    """Singleton company identifiers configured by the Founder & CEO.

    NIF and registration numbers are never invented. Empty values remain empty
    until an authorized CEO update is stored.
    """

    nif = models.CharField(max_length=64, blank=True, default="")
    registration_number = models.CharField(max_length=64, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="company_identity_updates",
    )

    class Meta:
        verbose_name = "Company identity settings"

    def save(self, *args, **kwargs):
        self.pk = 1
        self.nif = (self.nif or "").strip()
        self.registration_number = (self.registration_number or "").strip()
        super().save(*args, **kwargs)

    @classmethod
    def load(cls) -> "CompanyIdentitySettings":
        row, _created = cls.objects.get_or_create(pk=1)
        return row


class ReferenceCounter(models.Model):
    prefix = models.CharField(max_length=8)
    year = models.PositiveIntegerField()
    current_value = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("prefix", "year")


class CorrespondenceTemplate(models.Model):
    key = models.SlugField(max_length=80, unique=True)
    category = models.CharField(max_length=32)
    subcategory = models.CharField(max_length=48, blank=True, default="")
    name_en = models.CharField(max_length=160)
    name_fr = models.CharField(max_length=160, blank=True, default="")
    name_ar = models.CharField(max_length=160, blank=True, default="")
    subject_en = models.CharField(max_length=200, blank=True, default="")
    subject_fr = models.CharField(max_length=200, blank=True, default="")
    subject_ar = models.CharField(max_length=200, blank=True, default="")
    body_en = models.TextField(blank=True, default="")
    body_fr = models.TextField(blank=True, default="")
    body_ar = models.TextField(blank=True, default="")
    ceo_required = models.BooleanField(default=False)
    is_custom = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="correspondence_templates_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def localized_name(self, language: str) -> str:
        return {"fr": self.name_fr, "ar": self.name_ar}.get(language) or self.name_en


class CorrespondenceDocument(models.Model):
    reference = models.CharField(max_length=32, unique=True)
    direction = models.CharField(
        max_length=16,
        choices=CorrespondenceDirection.choices,
        default=CorrespondenceDirection.OUTGOING,
    )
    category = models.CharField(max_length=32)
    template_key = models.CharField(max_length=80, blank=True, default="")
    department = models.CharField(max_length=80, blank=True, default="")
    language = models.CharField(max_length=2, default="fr")
    status = models.CharField(
        max_length=24,
        choices=DocumentStatus.choices,
        default=DocumentStatus.DRAFT,
    )
    subject = models.CharField(max_length=255)
    recipient_name = models.CharField(max_length=200, blank=True, default="")
    recipient_address = models.TextField(blank=True, default="")
    recipient_kind = models.CharField(max_length=32, blank=True, default="")
    recipient_record_id = models.CharField(max_length=64, blank=True, default="")
    recipient_email = models.EmailField(blank=True, default="")
    city_name = models.CharField(max_length=80, blank=True, default="")
    place_of_issuance = models.CharField(max_length=80, blank=True, default="Nouakchott")
    issued_on = models.DateField(default=timezone.localdate)
    effective_on = models.DateField(null=True, blank=True)
    # One of the 19 HR register categories (register.REGISTER_CATEGORY_KEYS).
    # Auto-derived from the catalog (category, subcategory) when left blank;
    # editable afterwards for reclassification — including on issued documents.
    register_category = models.CharField(max_length=48, blank=True, default="")

    def issued_on_date(self) -> date:
        value = self.issued_on
        if isinstance(value, datetime):
            return value.date()
        return value
    greeting = models.CharField(max_length=200, blank=True, default="")
    body = models.TextField(blank=True, default="")
    closing = models.CharField(max_length=200, blank=True, default="")
    attachments_note = models.TextField(blank=True, default="")
    signatory_name = models.CharField(max_length=120, default="Housseinou Sakho")
    signatory_title = models.CharField(max_length=120, default="Founder and CEO")
    ceo_required = models.BooleanField(default=False)
    confidential = models.BooleanField(default=False)
    verification_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    share_token = models.UUIDField(null=True, blank=True, unique=True)
    share_expires_at = models.DateTimeField(null=True, blank=True)
    page_orientation = models.CharField(
        max_length=12,
        choices=[("portrait", "Portrait"), ("landscape", "Landscape")],
        default="portrait",
    )
    page_margins = models.CharField(
        max_length=12,
        choices=[("narrow", "Narrow"), ("normal", "Normal"), ("wide", "Wide")],
        default="normal",
    )
    page_numbering = models.BooleanField(default=True)
    signature_applied = models.BooleanField(default=False)
    stamp_applied = models.BooleanField(default=False)
    signed_at = models.DateTimeField(null=True, blank=True)
    signed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="correspondence_signed",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="correspondence_approved",
    )
    issued_at = models.DateTimeField(null=True, blank=True)
    decision_reason = models.TextField(blank=True, default="")
    # CEO-authorized invalidation of an official (signed/issued/archived)
    # document. The record, files and audit history are preserved — the
    # document simply leaves the active register and its QR verification
    # reports it as revoked. Never a hard delete.
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="correspondence_voided",
    )
    void_reason = models.TextField(blank=True, default="")
    sent_to = models.EmailField(blank=True, default="")
    sent_at = models.DateTimeField(null=True, blank=True)
    sent_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="correspondence_sent",
    )
    # A translated version is always a separate document authored through the
    # standard draft→approval→issuance workflow — the signed/issued original
    # is never silently modified.
    translation_of = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="translations",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="correspondence_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["status", "direction"]),
            models.Index(fields=["category", "city_name"]),
            models.Index(fields=["reference"]),
            models.Index(fields=["register_category", "status"]),
        ]

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        if not self.register_category and (
            update_fields is None or "register_category" in update_fields
        ):
            from correspondence.register import derive_register_category

            self.register_category = derive_register_category(self)
            if update_fields is not None and "register_category" not in update_fields:
                update_fields = list(update_fields) + ["register_category"]
                kwargs["update_fields"] = update_fields
        super().save(*args, **kwargs)

    @property
    def is_voided(self) -> bool:
        return self.voided_at is not None

    @property
    def is_locked(self) -> bool:
        return self.status in {
            DocumentStatus.ISSUED,
            DocumentStatus.ARCHIVED,
            DocumentStatus.CANCELLED,
        }


class DocumentEmployeeLink(models.Model):
    """Attachment of an official document to an existing StaffEmployee record.

    The employee's administrative file lists these documents; the document
    itself is never duplicated — the register only references it.
    """

    document = models.ForeignKey(
        CorrespondenceDocument, on_delete=models.CASCADE, related_name="employee_links"
    )
    employee = models.ForeignKey(
        "employees.StaffEmployee",
        on_delete=models.CASCADE,
        related_name="correspondence_documents",
    )
    linked_at = models.DateTimeField(auto_now_add=True)
    linked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="correspondence_employee_links",
    )

    class Meta:
        unique_together = ("document", "employee")
        indexes = [
            models.Index(fields=["employee", "linked_at"]),
        ]


class CorrespondenceVersion(models.Model):
    document = models.ForeignKey(
        CorrespondenceDocument, on_delete=models.CASCADE, related_name="versions"
    )
    version_number = models.PositiveIntegerField()
    snapshot = models.JSONField(default=dict)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("document", "version_number")
        ordering = ("-version_number",)
