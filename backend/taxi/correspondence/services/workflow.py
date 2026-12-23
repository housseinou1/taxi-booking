from __future__ import annotations

import re

from django.utils import timezone

from correspondence.identity import (
    identity_is_complete,
    issuance_blocked_for_document,
    missing_mandatory_company_fields,
)
from correspondence.models import CorrespondenceDocument, CorrespondenceVersion, DocumentStatus
from correspondence.permissions import (
    can_apply_ceo_signature,
    can_approve_correspondence,
    can_edit_correspondence,
)
from security.services.audit_service import log_audit


class WorkflowError(Exception):
    def __init__(self, message: str, status: int = 400, fields: list[str] | None = None):
        super().__init__(message)
        self.status = status
        self.fields = fields or []


def _actor_name(user) -> str:
    return getattr(user, "username", None) or getattr(user, "email", None) or str(user)


ALLOWED = {
    DocumentStatus.DRAFT: {DocumentStatus.PENDING_APPROVAL, DocumentStatus.CANCELLED},
    DocumentStatus.PENDING_APPROVAL: {
        DocumentStatus.APPROVED,
        DocumentStatus.DRAFT,
        DocumentStatus.CANCELLED,
    },
    # Approved documents may be issued directly: the authorized CEO signature
    # is applied automatically at issuance — no separate signing step is
    # required. SIGNED remains a valid intermediate for in-flight documents.
    DocumentStatus.APPROVED: {DocumentStatus.SIGNED, DocumentStatus.ISSUED, DocumentStatus.CANCELLED},
    DocumentStatus.SIGNED: {DocumentStatus.ISSUED, DocumentStatus.CANCELLED},
    DocumentStatus.ISSUED: {DocumentStatus.ARCHIVED},
    DocumentStatus.ARCHIVED: set(),
    DocumentStatus.CANCELLED: set(),
}


def snapshot_document(document: CorrespondenceDocument) -> dict:
    return {
        "reference": document.reference,
        "status": document.status,
        "subject": document.subject,
        "body": document.body,
        "recipient_name": document.recipient_name,
        "language": document.language,
        "signature_applied": document.signature_applied,
        "stamp_applied": document.stamp_applied,
        "decision_reason": document.decision_reason,
    }


REQUIRED_LETTER_FIELDS = ("recipient_name", "subject", "greeting", "body", "closing")

# Square-bracketed template instructions — e.g. "[Add any programme details …]"
# or "[date de fin]" — must never survive into an official letter.
_BRACKET_PLACEHOLDER = re.compile(r"\[[^\]\n]{2,}\]")
_MERGE_TOKEN = re.compile(r"\{[^{}\n]{2,}\}")
_CONTENT_FIELDS = ("subject", "greeting", "body", "closing", "attachments_note")


def clean_template_instructions(document: CorrespondenceDocument) -> list[str]:
    """Remove leftover ``[template instructions]`` and ``{merge tokens}`` from
    the letter content before it becomes official. The cleaned fields are
    returned so the caller can audit-log the automatic cleanup — nothing is
    silently modified: the previous body remains in the version history and
    the cleanup is recorded in the audit trail."""
    cleaned: list[str] = []
    for field in _CONTENT_FIELDS:
        value = getattr(document, field, "") or ""
        if not (_BRACKET_PLACEHOLDER.search(value) or _MERGE_TOKEN.search(value)):
            continue
        new = _MERGE_TOKEN.sub("", _BRACKET_PLACEHOLDER.sub("", value))
        # Collapse the HTML-break / whitespace artifacts left by removed spans.
        new = re.sub(r"(\s*<br\s*/?>\s*){3,}", "<br/><br/>", new, flags=re.IGNORECASE)
        new = re.sub(r"^(\s*<br\s*/?>\s*)+|(\s*<br\s*/?>\s*)+$", "", new, flags=re.IGNORECASE)
        new = re.sub(r"[ \t]{2,}", " ", new)
        new = re.sub(r"\n{3,}", "\n\n", new).strip()
        setattr(document, field, new)
        cleaned.append(field)
    return cleaned


def missing_document_fields(document: CorrespondenceDocument) -> list[str]:
    """Letter fields that must be filled before approval, signing or issuance."""
    missing = [field for field in REQUIRED_LETTER_FIELDS if not (getattr(document, field, "") or "").strip()]
    for field in _CONTENT_FIELDS:
        value = getattr(document, field, "") or ""
        if _BRACKET_PLACEHOLDER.search(value):
            missing.append(f"{field} (unresolved template instructions)")
        if field != "attachments_note" and ("{" in value or "}" in value):
            missing.append(f"{field} (unresolved placeholder)")
    return missing


def missing_document_field_keys(document: CorrespondenceDocument) -> list[str]:
    """Machine-stable keys for the same defects — the admin UI maps each key
    to a professional, interface-language explanation. Keys: ``<field>`` for
    empty mandatory fields, ``<field>_placeholders`` for leftover [template
    instructions] and ``<field>_tokens`` for unresolved {merge fields}."""
    keys = [field for field in REQUIRED_LETTER_FIELDS if not (getattr(document, field, "") or "").strip()]
    for field in _CONTENT_FIELDS:
        value = getattr(document, field, "") or ""
        if _BRACKET_PLACEHOLDER.search(value):
            keys.append(f"{field}_placeholders")
        if field != "attachments_note" and ("{" in value or "}" in value):
            keys.append(f"{field}_tokens")
    return keys


# A full date written inside the body (e.g. "le 22 décembre 2026" or
# "2026-12-22") duplicates the generated date line.
_BODY_DATE_PATTERN = re.compile(
    r"(\b\d{4}-\d{2}-\d{2}\b)|(\b\d{1,2}\s+"
    r"(janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre|"
    r"january|february|march|april|may|june|july|august|september|october|november|december)"
    r"\s+\d{4})",
    re.IGNORECASE,
)


def _norm_text(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "")).strip().casefold()


def duplicated_document_fields(document: CorrespondenceDocument) -> list[str]:
    """Information already generated by the letterhead that also appears in
    the editable body — surfaced as warnings so approval is informed, never
    silently rewritten."""
    from correspondence.services.richtext import html_to_text, looks_like_html

    body = document.body or ""
    body_text = html_to_text(body) if looks_like_html(body) else body
    haystack = _norm_text(body_text)
    if not haystack:
        return []
    warnings: list[str] = []
    checks = (
        ("subject", document.subject),
        ("recipient_name", document.recipient_name),
        ("greeting", document.greeting),
        ("closing", document.closing),
    )
    for field, needle in checks:
        normalized = _norm_text(needle)
        if len(normalized) >= 4 and normalized in haystack:
            warnings.append(field)
    if _BODY_DATE_PATTERN.search(body_text):
        warnings.append("date")
    if _norm_text(document.place_of_issuance or "") and _norm_text(document.place_of_issuance) in haystack:
        warnings.append("place")
    return warnings


def record_version(document: CorrespondenceDocument, user) -> None:
    last = document.versions.order_by("-version_number").first()
    CorrespondenceVersion.objects.create(
        document=document,
        version_number=(last.version_number + 1) if last else 1,
        snapshot=snapshot_document(document),
        created_by=user if getattr(user, "is_authenticated", False) else None,
    )


def transition(
    document: CorrespondenceDocument,
    target: str,
    user,
    *,
    reason: str = "",
    request=None,
) -> CorrespondenceDocument:
    if document.is_locked and target != DocumentStatus.ARCHIVED:
        raise WorkflowError("Issued, archived or cancelled documents cannot be modified.", 409)
    if target not in ALLOWED.get(document.status, set()):
        raise WorkflowError(f"Cannot move from {document.status} to {target}.")

    if document.status == DocumentStatus.PENDING_APPROVAL and target in {
        DocumentStatus.DRAFT,
        DocumentStatus.CANCELLED,
    }:
        if not can_approve_correspondence(user) and not can_apply_ceo_signature(user):
            raise WorkflowError("Only authorized approvers may reject or request revisions.", 403)
        if not (reason or "").strip():
            raise WorkflowError("A reason is required to reject or request a revision.")

    if target in {DocumentStatus.APPROVED, DocumentStatus.SIGNED, DocumentStatus.ISSUED}:
        if document.ceo_required and not can_apply_ceo_signature(user):
            raise WorkflowError("CEO authorization is required for this official document.", 403)
        if not can_approve_correspondence(user) and not can_apply_ceo_signature(user):
            raise WorkflowError("Only authorized personnel may approve or issue documents.", 403)
        # Leftover [template instructions] and {merge tokens} are removed
        # automatically at this authorized boundary — they are template
        # boilerplate, not user content, and must never reach an official
        # letter. The cleanup is audit-logged and the prior text survives in
        # the version history.
        cleaned_fields = clean_template_instructions(document)
        if cleaned_fields:
            log_audit(
                action="admin_action",
                entity_type="document",
                entity_id=document.pk,
                summary=f"Template instructions auto-removed from {document.reference} ({', '.join(cleaned_fields)}) by {_actor_name(user)}",
                actor=user,
                details={
                    "module": "correspondence",
                    "event": "correspondence.template_instructions.cleaned",
                    "reference": document.reference,
                    "fields": cleaned_fields,
                },
            )
        # Letters still incomplete after cleanup — empty mandatory fields —
        # may never be approved, signed or issued.
        incomplete = missing_document_fields(document)
        if incomplete:
            raise WorkflowError(
                f"Cannot approve an incomplete document. Missing: {', '.join(incomplete)}.",
                409,
                fields=missing_document_field_keys(document),
            )

    if target == DocumentStatus.PENDING_APPROVAL and not can_edit_correspondence(user):
        raise WorkflowError("You cannot submit this document.", 403)

    if target == DocumentStatus.SIGNED:
        # The CEO signature is applied only by an explicit authorized action.
        # The company stamp is applied automatically at approval — never here.
        if not (can_apply_ceo_signature(user) or can_approve_correspondence(user)):
            raise WorkflowError("Signature authorization is required.", 403)
        if not identity_is_complete():
            missing = ", ".join(missing_mandatory_company_fields())
            raise WorkflowError(
                f"Official signature cannot be applied until mandatory company information is complete ({missing}).",
                409,
            )
        document.signature_applied = True
        document.signed_at = timezone.now()
        document.signed_by = user
        log_audit(
            action="admin_action",
            entity_type="document",
            entity_id=document.pk,
            summary=f"Authorized signature applied to {document.reference} by {_actor_name(user)}",
            actor=user,
            details={
                "module": "correspondence",
                "event": "correspondence.signature.applied",
                "reference": document.reference,
                "applied_at": document.signed_at.isoformat(),
            },
        )

    if target == DocumentStatus.APPROVED:
        # The official company stamp is applied automatically on authorized
        # approval — no separate stamping action exists. The signature is
        # applied automatically at authorized issuance.
        if not identity_is_complete():
            missing = ", ".join(missing_mandatory_company_fields())
            raise WorkflowError(
                f"The company stamp cannot be applied until mandatory company information is complete ({missing}).",
                409,
            )
        document.approved_at = timezone.now()
        document.approved_by = user
        document.stamp_applied = True
        log_audit(
            action="admin_action",
            entity_type="document",
            entity_id=document.pk,
            summary=f"Official company stamp applied to {document.reference} on approval by {_actor_name(user)}",
            actor=user,
            details={
                "module": "correspondence",
                "event": "correspondence.stamp.applied",
                "reference": document.reference,
                "applied_at": document.approved_at.isoformat(),
                "approved_by": _actor_name(user),
            },
        )

    if target == DocumentStatus.ISSUED:
        incomplete = missing_document_fields(document)
        # Unresolved template merge tokens must never reach an issued letter.
        for field in ("subject", "greeting", "body", "closing"):
            value = getattr(document, field, "") or ""
            if "{" in value or "}" in value:
                incomplete = incomplete + [f"{field} (unresolved placeholder)"]
        if incomplete:
            raise WorkflowError(
                f"Cannot issue an incomplete document. Missing: {', '.join(incomplete)}.",
                409,
                fields=missing_document_field_keys(document),
            )
        if not identity_is_complete():
            missing = ", ".join(missing_mandatory_company_fields())
            raise WorkflowError(
                f"Official documents cannot be issued while mandatory company information is missing ({missing}).",
                409,
            )
        if not document.stamp_applied:
            raise WorkflowError("The company stamp must be applied before issuance.", 409)
        # Refuse issuance when the official artwork itself is unavailable —
        # an issued letter must always carry the real signature and stamp.
        from correspondence.services.render import signature_artwork_bytes, stamp_artwork_path

        if stamp_artwork_path() is None or signature_artwork_bytes() is None:
            raise WorkflowError(
                "The official signature or company stamp artwork is not available on this server.",
                409,
            )
        if not document.signature_applied:
            # The CEO signature is applied automatically at issuance when the
            # issuing user holds CEO signature authorization — no separate
            # signing action is required. Anyone without that authorization
            # cannot produce a signed official document.
            if not can_apply_ceo_signature(user):
                raise WorkflowError(
                    "CEO signature authorization is required to issue this document.",
                    403,
                )
            document.signature_applied = True
            document.signed_at = timezone.now()
            document.signed_by = user
            log_audit(
                action="admin_action",
                entity_type="document",
                entity_id=document.pk,
                summary=f"Authorized signature applied to {document.reference} at issuance by {_actor_name(user)}",
                actor=user,
                details={
                    "module": "correspondence",
                    "event": "correspondence.signature.applied",
                    "reference": document.reference,
                    "applied_at": document.signed_at.isoformat(),
                    "on": "issuance",
                },
            )
        missing_identifiers = issuance_blocked_for_document(document)
        if missing_identifiers:
            missing = ", ".join(missing_identifiers)
            raise WorkflowError(
                f"Official issuance is blocked until mandatory company identifiers are stored ({missing}).",
                409,
                fields=missing_identifiers,
            )
        document.issued_at = timezone.now()

    previous = document.status
    document.status = target
    document.decision_reason = (reason or "").strip()
    document.save()
    if target == DocumentStatus.ISSUED:
        # Issue-for-employee letters land automatically on the employee's
        # administrative record (existing StaffEmployee only — never a new row).
        from correspondence.register import sync_employee_links

        sync_employee_links(document, user)
    record_version(document, user)
    log_audit(
        action="status_change",
        entity_type="document",
        entity_id=document.pk,
        summary=f"{document.reference} {previous} → {target}",
        actor=user,
        details={
            "module": "correspondence",
            "event": f"correspondence.{target}",
            "reference": document.reference,
            "from": previous,
            "to": target,
            "reason": document.decision_reason,
        },
    )
    return document
