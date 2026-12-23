from django.db.models import Count
from rest_framework import serializers

from .models import Broadcast, BroadcastRecipient, BroadcastTemplate


class BroadcastTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = BroadcastTemplate
        fields = [
            "id", "key", "name", "category",
            "title_en", "title_fr", "title_ar",
            "body_en", "body_fr", "body_ar",
            "action_label", "action_url", "is_active", "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class BroadcastRecipientSerializer(serializers.ModelSerializer):
    user_email = serializers.CharField(source="user.email", read_only=True)
    user_name = serializers.SerializerMethodField()

    class Meta:
        model = BroadcastRecipient
        fields = [
            "id", "user", "user_email", "user_name", "status",
            "channels_attempted", "push_submitted", "push_failed",
            "provider_error", "submitted_at", "read_at",
        ]

    def get_user_name(self, obj):
        return obj.user.get_full_name() or obj.user.email


class BroadcastSerializer(serializers.ModelSerializer):
    created_by_email = serializers.CharField(source="created_by.email", read_only=True, default="")
    manual_user_ids = serializers.SerializerMethodField()
    stats = serializers.SerializerMethodField()

    class Meta:
        model = Broadcast
        fields = [
            "id", "reference", "category", "priority", "status",
            "title_en", "title_fr", "title_ar",
            "body_en", "body_fr", "body_ar",
            "image", "action_label", "action_url",
            "recipient_groups", "cities", "target_platforms", "target_apps",
            "target_app_versions", "channels",
            "scheduled_at", "expires_at", "sent_at",
            "is_test", "sms_approved",
            "target_app_for_update", "announced_version",
            "estimated_recipients", "submitted_count", "failed_count", "skipped_count",
            "opted_out_count",
            "last_error", "created_by", "created_by_email",
            "manual_user_ids", "stats", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "reference", "status", "sent_at", "estimated_recipients",
            "submitted_count", "failed_count", "skipped_count", "opted_out_count", "last_error",
            "created_by", "created_at", "updated_at",
        ]

    def get_manual_user_ids(self, obj):
        return list(obj.manual_recipients.values_list("user_id", flat=True))

    def get_stats(self, obj):
        counts = {row["status"]: row["count"] for row in obj.recipients.values("status").annotate(count=Count("id"))}
        read = obj.recipients.filter(read_at__isnull=False).count()
        total = obj.recipients.count()
        return {
            "recipients": total,
            "submitted": counts.get("submitted", 0),
            "failed": counts.get("failed", 0),
            "skipped": counts.get("skipped", 0) + obj.opted_out_count,
            "pending": counts.get("pending", 0),
            "read": read,
            "unread": max(0, counts.get("submitted", 0) - read),
        }
