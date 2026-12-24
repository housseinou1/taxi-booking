from datetime import date, datetime

from rest_framework import serializers

from correspondence.identity import (
    document_requires_company_identifiers,
    issuance_blocked_for_document,
)
from correspondence.models import CorrespondenceDocument, CorrespondenceTemplate, CorrespondenceVersion


class IssuedOnField(serializers.DateField):
    def to_representation(self, value):
        if isinstance(value, datetime):
            value = value.date()
        elif isinstance(value, str) and "T" in value:
            value = value.split("T", 1)[0]
        return super().to_representation(value)

    def to_internal_value(self, value):
        if isinstance(value, datetime):
            value = value.date()
        elif isinstance(value, date):
            value = value.isoformat()
        elif isinstance(value, str) and "T" in value:
            value = value.split("T", 1)[0]
        return super().to_internal_value(value)


def _person_name(user) -> str:
    if not user:
        return ""
    name = f"{getattr(user, 'first_name', '')} {getattr(user, 'last_name', '')}".strip()
    return name or getattr(user, "username", "") or getattr(user, "email", "") or str(user)


class CorrespondenceDocumentSerializer(serializers.ModelSerializer):
    locked = serializers.BooleanField(source="is_locked", read_only=True)
    voided = serializers.BooleanField(source="is_voided", read_only=True)
    voided_by_name = serializers.SerializerMethodField()
    versions = serializers.SerializerMethodField()
    issued_on = IssuedOnField()
    requires_company_identifiers = serializers.SerializerMethodField()
    issuance_blocked = serializers.SerializerMethodField()
    missing_issuance_fields = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    approved_by_name = serializers.SerializerMethodField()
    signed_by_name = serializers.SerializerMethodField()
    sent_by_name = serializers.SerializerMethodField()
    missing_letter_fields = serializers.SerializerMethodField()
    missing_letter_field_keys = serializers.SerializerMethodField()
    duplicate_warnings = serializers.SerializerMethodField()
    share_expires_at = serializers.DateTimeField(read_only=True)
    linked_employees = serializers.SerializerMethodField()
    translation_of = serializers.SerializerMethodField()
    translations = serializers.SerializerMethodField()

    class Meta:
        model = CorrespondenceDocument
        fields = [
            "id",
            "reference",
            "direction",
            "category",
            "template_key",
            "department",
            "language",
            "status",
            "subject",
            "recipient_name",
            "recipient_address",
            "recipient_kind",
            "recipient_record_id",
            "recipient_email",
            "city_name",
            "place_of_issuance",
            "issued_on",
            "effective_on",
            "register_category",
            "linked_employees",
            "greeting",
            "body",
            "closing",
            "attachments_note",
            "signatory_name",
            "signatory_title",
            "share_token",
            "share_expires_at",
            "page_orientation",
            "page_margins",
            "page_numbering",
            "duplicate_warnings",
            "ceo_required",
            "confidential",
            "verification_token",
            "signature_applied",
            "stamp_applied",
            "signed_at",
            "approved_at",
            "issued_at",
            "decision_reason",
            "voided",
            "voided_at",
            "voided_by_name",
            "void_reason",
            "sent_to",
            "sent_at",
            "sent_by_name",
            "translation_of",
            "translations",
            "missing_letter_fields",
            "missing_letter_field_keys",
            "created_at",
            "updated_at",
            "created_by_name",
            "approved_by_name",
            "signed_by_name",
            "locked",
            "versions",
            "requires_company_identifiers",
            "issuance_blocked",
            "missing_issuance_fields",
        ]
        read_only_fields = [
            "reference",
            "status",
            "verification_token",
            "share_token",
            "signature_applied",
            "stamp_applied",
            "signed_at",
            "approved_at",
            "issued_at",
            "created_at",
            "updated_at",
        ]

    def validate_language(self, value):
        code = (value or "fr").lower()[:2]
        if code not in {"en", "fr", "ar"}:
            raise serializers.ValidationError("Language must be one of: fr, ar, en.")
        return code

    def get_created_by_name(self, obj):
        return _person_name(obj.created_by)

    def get_approved_by_name(self, obj):
        return _person_name(obj.approved_by)

    def get_signed_by_name(self, obj):
        return _person_name(obj.signed_by)

    def get_sent_by_name(self, obj):
        return _person_name(obj.sent_by)

    def get_voided_by_name(self, obj):
        return _person_name(obj.voided_by)

    def get_missing_letter_fields(self, obj):
        from correspondence.services.workflow import missing_document_fields

        return missing_document_fields(obj)

    def get_missing_letter_field_keys(self, obj):
        from correspondence.services.workflow import missing_document_field_keys

        return missing_document_field_keys(obj)

    def get_requires_company_identifiers(self, obj):
        return document_requires_company_identifiers(obj)

    def get_missing_issuance_fields(self, obj):
        return issuance_blocked_for_document(obj)

    def get_issuance_blocked(self, obj):
        return bool(self.get_missing_issuance_fields(obj))

    def get_linked_employees(self, obj):
        return [
            {
                "id": link.employee_id,
                "employee_number": link.employee.employee_number,
                "full_name": link.employee.full_name,
                "department": link.employee.department,
                "linked_at": link.linked_at,
            }
            for link in obj.employee_links.all()
        ]

    def get_translation_of(self, obj):
        if not obj.translation_of_id:
            return None
        source = obj.translation_of
        return {"id": source.pk, "reference": source.reference, "language": source.language, "status": source.status}

    def get_translations(self, obj):
        return [
            {"id": row.pk, "reference": row.reference, "language": row.language, "status": row.status}
            for row in obj.translations.all()
        ]

    def get_duplicate_warnings(self, obj):
        from correspondence.services.workflow import duplicated_document_fields

        return duplicated_document_fields(obj)

    def validate(self, attrs):
        from correspondence.recipients import sanitize_recipient_link
        from correspondence.services.richtext import sanitize_body_html

        instance = self.instance
        name = attrs.get("recipient_name", getattr(instance, "recipient_name", ""))
        kind = attrs.get("recipient_kind", getattr(instance, "recipient_kind", ""))
        record_id = attrs.get("recipient_record_id", getattr(instance, "recipient_record_id", ""))
        kind, record_id = sanitize_recipient_link(kind, record_id, name)
        attrs["recipient_kind"] = kind
        attrs["recipient_record_id"] = record_id
        if "body" in attrs:
            attrs["body"] = sanitize_body_html(attrs["body"])
        return attrs

    def get_versions(self, obj):
        return [
            {
                "version_number": row.version_number,
                "created_at": row.created_at,
                "snapshot": row.snapshot,
            }
            for row in obj.versions.all()[:20]
        ]


class CorrespondenceTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = CorrespondenceTemplate
        fields = [
            "id",
            "key",
            "category",
            "subcategory",
            "name_en",
            "name_fr",
            "name_ar",
            "subject_en",
            "subject_fr",
            "subject_ar",
            "body_en",
            "body_fr",
            "body_ar",
            "ceo_required",
            "is_custom",
            "is_active",
        ]
