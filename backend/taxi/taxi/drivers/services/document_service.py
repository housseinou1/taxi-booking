"""
Document Service

Manages driver document uploads, validation, admin review workflow,
expiration tracking, and expired/missing document alerts.

Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7
"""

import os
from dataclasses import dataclass
from datetime import date, timedelta
from typing import List, Optional

from django.utils import timezone

from taxi.drivers.models import DriverDocument, DriverProfile


# Allowed file extensions and their MIME type prefixes
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".pdf"}
ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "application/pdf",
}

# Maximum file size: 10 MB in bytes
MAX_FILE_SIZE = 10 * 1024 * 1024

# Required document types that every driver must have
REQUIRED_DOCUMENT_TYPES = [
    "license",
    "national_id",
    "insurance",
    "carte_grise",
    "vignette",
    "plate_number_photo",
    "profile_photo",
]

EXPIRING_DOCUMENT_TYPES = {
    "license",
    "insurance",
    "carte_grise",
    "vignette",
    "vehicle_registration",
}

# Push-notification lookahead (30 days)
EXPIRATION_WARNING_DAYS = 30
# In-app alert dot / menu status (15 days)
EXPIRATION_ALERT_DAYS = 15

DOCUMENT_DISPLAY_STATUSES = (
    "uploaded",
    "pending_review",
    "approved",
    "rejected",
    "replacement_required",
    "expired",
    "expiring_soon",
)

_UNSATISFIED_DOCUMENT_STATUSES = frozenset({"rejected", "replacement_required"})


def get_document_display_status(document: DriverDocument) -> str:
    """Return the user-facing document lifecycle status."""
    today = timezone.localdate()
    if document.expires_at:
        if document.expires_at < today:
            return "expired"
        days_remaining = (document.expires_at - today).days
        if days_remaining <= EXPIRATION_ALERT_DAYS and document.status == "approved":
            return "expiring_soon"
    if document.status == "pending_review":
        return "pending_review"
    return document.status


@dataclass
class ValidationResult:
    """Result of a file validation check."""

    valid: bool
    error: Optional[str] = None


@dataclass
class DocumentAlert:
    """Represents an alert for an expired or missing document."""

    document_type: str
    reason: str  # "expired" or "missing"
    expires_at: Optional[date] = None


def _audit_document_resubmission(document: DriverDocument, previous_status: str, previous_reason: str) -> None:
    """Keep the rejection decision when a courier uploads a replacement file."""
    from security.services.audit_service import log_audit

    reviewer_id = getattr(document, "reviewed_by_id", None)
    reviewed_at = getattr(document, "reviewed_at", None)
    driver = document.driver
    user_id = getattr(driver, "user_id", "") or ""
    log_audit(
        action="status_change",
        entity_type="courier",
        entity_id=user_id,
        actor=getattr(driver, "user", None),
        summary=f"Rejected {document.document_type} resubmitted for review",
        details={
            "document_id": document.id,
            "document_type": document.document_type,
            "previous_status": previous_status,
            "previous_rejection_reason": previous_reason,
            "previous_reviewed_at": reviewed_at.isoformat() if reviewed_at else None,
            "previous_reviewed_by_id": reviewer_id,
            "new_status": "pending_review",
            "auto_approved": False,
        },
    )
    log_audit(
        action="document_approval",
        entity_type="document",
        entity_id=document.id,
        actor=getattr(driver, "user", None),
        summary=f"Document resubmitted after rejection: {document.document_type}",
        details={
            "driver_id": getattr(driver, "id", None),
            "previous_status": previous_status,
            "previous_rejection_reason": previous_reason,
            "new_status": "pending_review",
        },
    )


class DocumentService:
    """
    Service responsible for document upload validation, admin review workflow,
    expiration warning calculations, and expired/missing document alerts.
    """

    def validate_upload(self, file, document_type: Optional[str] = None) -> ValidationResult:
        """
        Validate a file upload for format and size.

        Accepts JPEG, PNG, or PDF files with a maximum size of 10 MB.
        National ID front/back photos must be JPEG/PNG and pass image
        quality checks (blur, lighting, glare, framing). Quality failure
        never auto-approves; it only blocks a poor upload.
        """
        from taxi.drivers.services.document_image_quality import (
            analyze_national_id_image,
            requires_national_id_image_quality,
        )

        if file is None:
            return ValidationResult(
                valid=False,
                error="No file provided.",
            )

        # Check file size
        file_size = file.size if hasattr(file, "size") else 0
        if file_size > MAX_FILE_SIZE:
            return ValidationResult(
                valid=False,
                error=(
                    f"File size exceeds 10 MB limit. "
                    f"Uploaded file is {file_size / (1024 * 1024):.1f} MB."
                ),
            )

        if file_size == 0:
            return ValidationResult(
                valid=False,
                error="File is empty.",
            )

        # Check file extension
        file_name = getattr(file, "name", "") or ""
        _, ext = os.path.splitext(file_name.lower())
        id_image_required = requires_national_id_image_quality(document_type or "")

        if id_image_required:
            if ext not in {".jpg", ".jpeg", ".png"}:
                return ValidationResult(
                    valid=False,
                    error="National ID photos must be JPEG or PNG images (not PDF).",
                )
            content_type = getattr(file, "content_type", None)
            if content_type and content_type not in {"image/jpeg", "image/png"}:
                return ValidationResult(
                    valid=False,
                    error="National ID photos must be JPEG or PNG images (not PDF).",
                )
            quality = analyze_national_id_image(file)
            if not quality.passed:
                return ValidationResult(valid=False, error=quality.error)
            return ValidationResult(valid=True)

        if ext not in ALLOWED_EXTENSIONS:
            return ValidationResult(
                valid=False,
                error=(
                    f"Invalid file format '{ext}'. "
                    f"Accepted formats: JPEG, PNG, PDF. Maximum size: 10 MB."
                ),
            )

        # Check content type if available
        content_type = getattr(file, "content_type", None)
        if content_type and content_type not in ALLOWED_CONTENT_TYPES:
            return ValidationResult(
                valid=False,
                error=(
                    f"Invalid file type '{content_type}'. "
                    f"Accepted formats: JPEG, PNG, PDF. Maximum size: 10 MB."
                ),
            )

        return ValidationResult(valid=True)

    def upload_document(
        self,
        driver: DriverProfile,
        document_type: str,
        file,
        issued_at: Optional[date] = None,
        expires_at: Optional[date] = None,
    ) -> DriverDocument:
        """
        Upload a document for a driver. Validates the file, stores it,
        and sets the status to pending_review.

        If a document of the same type already exists for the driver,
        it replaces the existing one (updates the file and resets status).

        Args:
            driver: The DriverProfile instance.
            document_type: One of the DOCUMENT_TYPES choices.
            file: The uploaded file object.
        issued_at: Optional issue date metadata.
            expires_at: Expiration date for time-limited documents.

        Returns:
            The created or updated DriverDocument instance.

        Raises:
            ValueError: If file validation fails or document_type is invalid.
        """
        # Validate document type
        valid_types = [dt[0] for dt in DriverDocument.DOCUMENT_TYPES]
        if document_type not in valid_types:
            raise ValueError(
                f"Invalid document type '{document_type}'. "
                f"Valid types: {', '.join(valid_types)}"
            )

        # Validate the file (includes National ID image quality when applicable)
        validation = self.validate_upload(file, document_type=document_type)
        if not validation.valid:
            raise ValueError(validation.error)

        # Dates are optional — the physical document contains all date info
        today = timezone.localdate()
        if issued_at and issued_at > today:
            raise ValueError("Document issue date cannot be in the future.")
        if issued_at and expires_at and expires_at <= issued_at:
            raise ValueError("Expiration date must be after the issue date.")

        # Check if document of this type already exists for the driver
        existing = DriverDocument.objects.filter(
            driver=driver,
            document_type=document_type,
        ).first()

        if existing:
            previous_status = existing.status if isinstance(existing.status, str) else ""
            previous_reason = (
                existing.rejection_reason if isinstance(existing.rejection_reason, str) else ""
            )
            if (
                previous_status in _UNSATISFIED_DOCUMENT_STATUSES
                or previous_reason.strip()
            ):
                _audit_document_resubmission(existing, previous_status, previous_reason)
            # Replace the file and return the document to review.
            # The previous rejection stays in the audit log.
            existing.file = file
            existing.status = "pending_review"
            existing.rejection_reason = ""
            existing.issued_at = issued_at
            existing.expires_at = expires_at
            existing.reviewed_at = None
            existing.reviewed_by = None
            existing.save()
            self._sync_legacy_document_fields(existing, "pending")
            return existing

        # Create new document
        document = DriverDocument.objects.create(
            driver=driver,
            document_type=document_type,
            file=file,
            status="pending_review",
            issued_at=issued_at,
            expires_at=expires_at,
        )
        self._sync_legacy_document_fields(document, "pending")

        return document


    # Maps DriverDocument types to the legacy per-type DriverProfile columns that
    # the vehicle directory / document-compliance report still reads. Without this
    # mirror, documents uploaded and approved through DriverDocument stay invisible
    # to compliance: the profile columns are what _document_state() derives state from.
    _LEGACY_DOC_FIELDS = {
        "license": ("license_file", "license_expires_at", "license_status", "license_rejection_note"),
        "carte_grise": ("vehicle_registration", "vehicle_registration_expires_at", "registration_status", "registration_rejection_note"),
        "vehicle_registration": ("vehicle_registration", "vehicle_registration_expires_at", "registration_status", "registration_rejection_note"),
        "insurance": ("insurance_document", "insurance_expires_at", "insurance_status", "insurance_rejection_note"),
        "vignette": ("vignette_document", "vignette_expires_at", "vignette_status", "vignette_rejection_note"),
        "profile_photo": ("driver_photo", None, "photo_status", "photo_rejection_note"),
    }

    def _sync_legacy_document_fields(self, document: DriverDocument, status: str, note: str = "") -> None:
        """Mirror a DriverDocument decision onto the legacy DriverProfile columns."""
        fields = self._LEGACY_DOC_FIELDS.get(document.document_type)
        if not fields:
            return
        file_field, expiry_field, status_field, note_field = fields
        profile = document.driver
        update = []
        if document.file:
            setattr(profile, file_field, document.file.name)
            update.append(file_field)
        if expiry_field and document.expires_at:
            setattr(profile, expiry_field, document.expires_at)
            update.append(expiry_field)
        setattr(profile, status_field, status)
        update.append(status_field)
        if note_field:
            setattr(profile, note_field, note or "")
            update.append(note_field)
        profile.save(update_fields=update)

    def approve_document(self, document: DriverDocument, reviewer) -> DriverDocument:
        """
        Approve a document and trigger a notification to the driver.

        Does NOT change the courier/driver account status. Account approval remains
        a separate administrative control.

        Args:
            document: The DriverDocument instance to approve.
            reviewer: The User who is approving the document.

        Returns:
            The updated DriverDocument instance.
        """
        if not document.file:
            raise ValueError("Cannot approve a document with no uploaded file.")
        if document.expires_at and document.expires_at < timezone.localdate():
            raise ValueError("Cannot approve an expired document. Request a replacement first.")

        document.status = "approved"
        document.reviewed_at = timezone.now()
        document.reviewed_by = reviewer
        document.rejection_reason = ""
        document.save(update_fields=["status", "reviewed_at", "reviewed_by", "rejection_reason"])
        self._sync_legacy_document_fields(document, "approved")

        # Trigger notification to driver
        self._notify_document_status(document)

        return document

    def reject_document(
        self, document: DriverDocument, reviewer, reason: str
    ) -> DriverDocument:
        """
        Reject a document with a reason and trigger a notification to the driver.

        Does NOT change the courier/driver account status.

        Args:
            document: The DriverDocument instance to reject.
            reviewer: The User who is rejecting the document.
            reason: The reason for rejection.

        Returns:
            The updated DriverDocument instance.
        """
        document.status = "rejected"
        document.reviewed_at = timezone.now()
        document.reviewed_by = reviewer
        document.rejection_reason = reason
        document.save(update_fields=["status", "reviewed_at", "reviewed_by", "rejection_reason"])
        self._sync_legacy_document_fields(document, "rejected", reason)

        # Trigger notification to driver
        self._notify_document_status(document)

        return document

    def request_document_replacement(
        self, document: DriverDocument, reviewer, reason: str
    ) -> DriverDocument:
        """Mark a document as needing a replacement file without changing account status."""
        reason = (reason or "").strip()
        if not reason:
            raise ValueError("A reason is required when requesting a document replacement.")

        document.status = "replacement_required"
        document.reviewed_at = timezone.now()
        document.reviewed_by = reviewer
        document.rejection_reason = reason
        document.save(update_fields=["status", "reviewed_at", "reviewed_by", "rejection_reason"])
        self._sync_legacy_document_fields(document, "rejected", f"Replacement required: {reason}")
        self._notify_document_status(document)
        return document

    def request_information(
        self, document: DriverDocument, reviewer, note: str
    ) -> DriverDocument:
        """Ask the driver for additional information about an uploaded document
        without rejecting it or changing account status."""
        note = (note or "").strip()
        if not note:
            raise ValueError("A note is required when requesting additional information.")

        document.status = "information_requested"
        document.reviewed_at = timezone.now()
        document.reviewed_by = reviewer
        document.admin_request_note = note
        document.save(
            update_fields=["status", "reviewed_at", "reviewed_by", "admin_request_note"]
        )
        self._sync_legacy_document_fields(
            document, "pending", f"Additional information requested: {note}"
        )
        self._notify_document_status(document)
        return document

    def get_expiring_documents(
        self, driver: DriverProfile, days: int = EXPIRATION_WARNING_DAYS
    ) -> List[dict]:
        """
        Return documents expiring within the specified number of days.

        Args:
            driver: The DriverProfile instance.
            days: Number of days to look ahead (default 30).

        Returns:
            List of dicts with document info and days_remaining.
        """
        today = timezone.localdate()
        warning_date = today + timedelta(days=days)

        expiring_docs = DriverDocument.objects.filter(
            driver=driver,
            expires_at__isnull=False,
            expires_at__gte=today,
            expires_at__lte=warning_date,
            status="approved",
        )

        results = []
        for doc in expiring_docs:
            days_remaining = self.get_days_until_expiry(doc)
            results.append(
                {
                    "id": doc.id,
                    "document_type": doc.document_type,
                    "expires_at": doc.expires_at,
                    "days_remaining": days_remaining,
                }
            )

        return results

    def get_expiring_documents_bulk(
        self, drivers, days: int = EXPIRATION_WARNING_DAYS
    ) -> dict:
        """
        Same result as get_expiring_documents() for many drivers in one query.

        Returns {driver_profile_id: [document dicts]}; every requested driver has a key.
        Documents are ordered by id within each driver.
        """
        today = timezone.localdate()
        warning_date = today + timedelta(days=days)
        driver_ids = [driver.id for driver in drivers]
        results = {driver_id: [] for driver_id in driver_ids}
        if not driver_ids:
            return results

        expiring_docs = DriverDocument.objects.filter(
            driver_id__in=driver_ids,
            expires_at__isnull=False,
            expires_at__gte=today,
            expires_at__lte=warning_date,
            status="approved",
        ).order_by("driver_id", "id")

        for doc in expiring_docs:
            results[doc.driver_id].append(
                {
                    "id": doc.id,
                    "document_type": doc.document_type,
                    "expires_at": doc.expires_at,
                    "days_remaining": self.get_days_until_expiry(doc),
                }
            )
        return results

    def get_days_until_expiry(self, document: DriverDocument) -> Optional[int]:
        """
        Calculate the number of days remaining until a document expires.

        Args:
            document: The DriverDocument instance.

        Returns:
            Number of days until expiry, or None if no expiration date is set.
            Returns negative values for already-expired documents.
        """
        if document.expires_at is None:
            return None

        today = timezone.localdate()
        delta = document.expires_at - today
        return delta.days

    def get_expired_or_missing(
        self,
        driver: DriverProfile,
        required_types: Optional[List[str]] = None,
    ) -> List[DocumentAlert]:
        """
        Return a list of required documents that are expired or missing.

        A document is considered:
        - "missing" if no document of that type exists for the driver,
          or if the only document of that type has been rejected.
        - "expired" if the document's expires_at date is in the past.

        Args:
            driver: The DriverProfile instance.
            required_types: Optional list of document type keys to check.

        Returns:
            List of DocumentAlert objects for each problematic document.
        """
        today = timezone.localdate()
        alerts = []

        for doc_type in required_types or REQUIRED_DOCUMENT_TYPES:
            # Check if a legacy profile field already satisfies this requirement
            if self._legacy_satisfies_required_type(driver, doc_type):
                continue

            document = self._latest_required_document(driver, doc_type)

            if document is None:
                # No document uploaded at all
                alerts.append(
                    DocumentAlert(
                        document_type=doc_type,
                        reason="missing",
                    )
                )
            elif document.status in _UNSATISFIED_DOCUMENT_STATUSES:
                # Rejected / replacement-required documents are treated as missing.
                alerts.append(
                    DocumentAlert(
                        document_type=doc_type,
                        reason="missing",
                    )
                )
            elif (
                document.expires_at is not None and document.expires_at < today
            ):
                # Document has expired
                alerts.append(
                    DocumentAlert(
                        document_type=doc_type,
                        reason="expired",
                        expires_at=document.expires_at,
                    )
                )

        return alerts

    def _legacy_satisfies_required_type(self, driver: DriverProfile, doc_type: str) -> bool:
        legacy_field_map = {
            "profile_photo": lambda d: bool(d.driver_photo),
            "plate_number_photo": lambda d: bool(d.vehicle_plate or d.plate_number),
            "national_id": lambda d: bool(getattr(d.user, "national_id_document", None)),
            "license": lambda d: bool(d.license_file),
            "insurance": lambda d: bool(d.insurance_document),
            "vignette": lambda d: bool(d.vignette_document),
            "carte_grise": lambda d: bool(d.vehicle_registration),
        }
        legacy_check = legacy_field_map.get(doc_type)
        return bool(legacy_check and legacy_check(driver))

    def _latest_required_document(
        self, driver: DriverProfile, doc_type: str
    ) -> Optional[DriverDocument]:
        if self._legacy_satisfies_required_type(driver, doc_type):
            return None

        compatible_types = [doc_type]
        if doc_type == "carte_grise":
            compatible_types.append("vehicle_registration")

        return (
            DriverDocument.objects.filter(
                driver=driver,
                document_type__in=compatible_types,
            )
            .order_by("-uploaded_at")
            .first()
        )

    def get_expiring_soon_documents(
        self, driver: DriverProfile, days: int = EXPIRATION_ALERT_DAYS
    ) -> List[dict]:
        """
        Return required documents expiring within the alert window (default 15 days).

        Documents with no expiration date are ignored. Optional document types are
        not included because only REQUIRED_DOCUMENT_TYPES are checked.
        """
        today = timezone.localdate()
        horizon = today + timedelta(days=days)
        results = []

        for doc_type in REQUIRED_DOCUMENT_TYPES:
            document = self._latest_required_document(driver, doc_type)
            if document is None or document.status in _UNSATISFIED_DOCUMENT_STATUSES:
                continue
            if document.expires_at is None:
                continue
            if document.expires_at < today or document.expires_at > horizon:
                continue

            days_remaining = (document.expires_at - today).days
            results.append(
                {
                    "document_type": doc_type,
                    "expires_at": document.expires_at,
                    "days_remaining": days_remaining,
                }
            )

        return results

    def get_documents_review_state(self, driver: DriverProfile) -> dict:
        """
        Summarize whether the driver finished uploading required documents
        and is waiting for admin review.
        """
        alerts = self.get_expired_or_missing(driver)
        missing_types = [
            alert.document_type for alert in alerts if alert.reason == "missing"
        ]
        expired_types = [
            alert.document_type for alert in alerts if alert.reason == "expired"
        ]
        expiring_soon = self.get_expiring_soon_documents(driver)
        all_required_uploaded = len(missing_types) == 0
        documents_under_review = (
            all_required_uploaded
            and not expired_types
            and driver.status != "approved"
        )

        if missing_types or expired_types:
            documents_alert_level = "error"
        elif expiring_soon:
            documents_alert_level = "warning"
        else:
            documents_alert_level = None

        return {
            "all_required_documents_uploaded": all_required_uploaded,
            "documents_under_review": documents_under_review,
            "missing_document_types": missing_types,
            "expired_document_types": expired_types,
            "expiring_soon_documents": expiring_soon,
            "documents_alert_level": documents_alert_level,
            "documents_block_online": documents_alert_level == "error",
        }

    def mark_application_pending_if_complete(self, driver: DriverProfile) -> bool:
        """
        Move a completed application back to pending review once every
        required document has been uploaded.
        """
        state = self.get_documents_review_state(driver)
        if not state["all_required_documents_uploaded"]:
            return False
        if state["expired_document_types"]:
            return False
        if driver.status == "approved":
            return False

        if driver.status not in ("approved", "rejected", "pending_review"):
            driver.status = "pending_review"
            driver.save(update_fields=["status"])
        return True

    def _notify_document_status(self, document: DriverDocument) -> None:
        """
        Send a notification to the driver about a document status change.

        Sends both a WebSocket notification (if channels are available)
        and a push notification.

        Args:
            document: The DriverDocument whose status changed.
        """
        driver = document.driver
        user = driver.user
        doc_type_display = document.get_document_type_display()
        status = document.status

        if status == "approved":
            title = "Document Approved"
            body = f"Your {doc_type_display} has been approved."
        elif status == "rejected":
            title = "Document Rejected"
            reason = document.rejection_reason or "No reason provided."
            body = f"Your {doc_type_display} has been rejected. Reason: {reason}"
        elif status == "replacement_required":
            title = "Document Replacement Required"
            reason = document.rejection_reason or "No reason provided."
            body = f"Please upload a new {doc_type_display}. Reason: {reason}"
        elif status == "information_requested":
            title = "Additional Information Requested"
            note = document.admin_request_note or "No details provided."
            body = f"More information is needed about your {doc_type_display}. {note}"
        else:
            return

        # Send push notification
        try:
            from notifications.services import send_push_notification

            send_push_notification(
                user,
                title,
                body,
                {
                    "type": "document_status",
                    "document_type": document.document_type,
                    "status": status,
                    "reason": document.rejection_reason if status == "rejected" else None,
                },
            )
        except ImportError:
            pass

        # Send WebSocket notification via channel layer
        try:
            from channels.layers import get_channel_layer
            from asgiref.sync import async_to_sync

            channel_layer = get_channel_layer()
            if channel_layer:
                async_to_sync(channel_layer.group_send)(
                    f"driver_{user.id}",
                    {
                        "type": "document.status",
                        "document_type": document.document_type,
                        "document_type_display": doc_type_display,
                        "status": status,
                        "reason": document.rejection_reason if status == "rejected" else None,
                    },
                )
        except (ImportError, Exception):
            # Channels not available or not configured - skip silently
            pass
