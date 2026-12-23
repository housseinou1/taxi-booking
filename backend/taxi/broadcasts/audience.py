"""Recipient-group resolution for broadcasts.

Each group key maps to a queryset of active users. Resolution returns a
deduplicated set of user ids — a user matching several groups still receives
exactly one ``BroadcastRecipient`` row (unique constraint on the pair).
"""
from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone

from .models import BroadcastCategory

User = get_user_model()

# Recipient groups offered in the Create Broadcast selector.
RECIPIENT_GROUPS = {
    "all_users": "All platform users",
    "riders": "All Riders",
    "drivers": "All Drivers",
    "couriers": "All Delivery Couriers",
    "walking_couriers": "All Walking Couriers",
    "ambassadors": "All Ambassadors",
    "employees": "All Employees",
    "android": "Android users",
    "ios": "iOS users",
    "app_rider": "YALA Rider app users",
    "app_driver": "YALA Driver app users",
    "app_delivery": "YALA Delivery app users",
}

# Categories that may suppress users who opted out of promotional messages.
_PROMO_CATEGORIES = {BroadcastCategory.PROMOTION, BroadcastCategory.REWARD}
# Safety categories always reach users regardless of optional preferences.
_ALWAYS_CATEGORIES = {BroadcastCategory.EMERGENCY, BroadcastCategory.SECURITY}


def _eligible_users(qs):
    """Exclude suspended / removed / deactivated / rejected accounts.

    Mirrors account_lifecycle.services.resolve_status: an account is blocked
    when its AccountRecord is removed/deactivated/rejected or under an active
    suspension window, when the driver profile is suspended or rejected, when
    the courier settings are suspended or rejected, or when the rider account
    itself is rejected. Pending-approval accounts stay reachable — they are
    not-yet-approved users, not ineligible ones.
    """
    now = timezone.now()
    record_block = Q(
        account_record__stored_status__in=["removed", "deactivated", "rejected"]
    ) | (
        Q(account_record__stored_status="suspended")
        & (
            Q(account_record__suspension_starts_at__isnull=True)
            | Q(account_record__suspension_starts_at__lte=now)
        )
    )
    profile_block = (
        Q(driver_profile__suspension_active=True)
        | Q(driver_profile__status="rejected")
    )
    courier_block = (
        Q(delivery_settings__is_suspended=True)
        | Q(delivery_settings__courier_status="rejected")
    )
    rider_block = Q(rider_status="rejected")
    return qs.exclude(record_block | profile_block | courier_block | rider_block)


def _group_queryset(key: str):
    """Return the base queryset of eligible users for a recipient group key."""
    qs = _eligible_users(User.objects.filter(is_active=True))
    if key == "all_users":
        return qs
    if key == "riders":
        return qs.filter(user_type="rider")
    if key == "drivers":
        return qs.filter(user_type="driver")
    if key == "couriers":
        return qs.filter(delivery_settings__delivery_mode_enabled=True)
    if key == "walking_couriers":
        return qs.filter(
            delivery_settings__delivery_mode_enabled=True,
            delivery_settings__delivery_vehicle_type="walking",
        )
    if key == "ambassadors":
        return qs.filter(ambassador_identity__isnull=False)
    if key == "employees":
        return qs.filter(staff_employee__isnull=False)
    if key == "android":
        return qs.filter(fcm_tokens__device_type="android", fcm_tokens__is_active=True)
    if key == "ios":
        return qs.filter(fcm_tokens__device_type="ios", fcm_tokens__is_active=True)
    if key == "app_rider":
        return qs.filter(fcm_tokens__app_type="rider", fcm_tokens__is_active=True)
    if key == "app_driver":
        return qs.filter(fcm_tokens__app_type="driver", fcm_tokens__is_active=True)
    if key == "app_delivery":
        return qs.filter(fcm_tokens__app_type="delivery", fcm_tokens__is_active=True)
    return qs.none()


def _apply_target_filters(qs, *, cities=None, platforms=None, app_versions=None):
    """Narrow a user queryset by selected cities / device platforms / app versions."""
    if cities:
        city_q = Q(city__name__in=cities) | Q(city__name_fr__in=cities) | Q(city__name_ar__in=cities)
        qs = qs.filter(city_q)
    if platforms:
        qs = qs.filter(fcm_tokens__device_type__in=platforms, fcm_tokens__is_active=True)
    if app_versions:
        qs = qs.filter(fcm_tokens__app_version__in=app_versions, fcm_tokens__is_active=True)
    return qs


def opted_out_user_ids(user_ids, category: str) -> set[int]:
    """Driver notification preferences — respect opt-outs for non-critical
    categories. Emergency and security alerts always reach everyone."""
    if not user_ids or category in _ALWAYS_CATEGORIES:
        return set()
    try:
        from taxi.drivers.models import DriverSettings
    except Exception:
        return set()
    flag = "notifications_promotions" if category in _PROMO_CATEGORIES else "notifications_system"
    return set(
        DriverSettings.objects.filter(
            driver__user_id__in=list(user_ids), **{flag: False}
        ).values_list("driver__user_id", flat=True)
    )


def resolve_recipient_ids(broadcast) -> dict:
    """Resolve the final deduplicated audience for a broadcast.

    Returns {"user_ids": set, "skipped_opt_out": set, "per_group": {key: count}}.
    """
    user_ids: set[int] = set()
    per_group: dict[str, int] = {}

    for key in broadcast.recipient_groups or []:
        qs = _group_queryset(key)
        qs = _apply_target_filters(
            qs,
            cities=broadcast.cities or None,
            platforms=broadcast.target_platforms or None,
            app_versions=broadcast.target_app_versions or None,
        )
        ids = set(qs.values_list("id", flat=True))
        per_group[key] = len(ids)
        user_ids |= ids

    # Explicitly selected individual recipients are always included.
    manual_ids = set(broadcast.manual_recipients.values_list("user_id", flat=True))
    if manual_ids:
        per_group["individual"] = len(manual_ids)
        user_ids |= manual_ids

    skipped = opted_out_user_ids(user_ids, broadcast.category)
    return {
        "user_ids": user_ids - skipped,
        "skipped_opt_out": skipped,
        "per_group": per_group,
    }


def group_breakdown(broadcast) -> dict:
    """Per-group counts for the confirmation dialog."""
    resolved = resolve_recipient_ids(broadcast)
    breakdown = [
        {"group": key, "label": RECIPIENT_GROUPS.get(key, key), "count": count}
        for key, count in resolved["per_group"].items()
    ]
    return {
        "total": len(resolved["user_ids"]),
        "skipped_opt_out": len(resolved["skipped_opt_out"]),
        "groups": breakdown,
    }
