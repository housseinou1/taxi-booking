"""Walking courier admin views.

DRF endpoints for the admin dashboard: review/propose the walking rate card,
explicit activation/deactivation, and the walking-only courier roster.

Activation is deliberately a separate confirmed POST — a saved proposal never
affects customers until ``admin_walking_activate`` runs. All endpoints are
module-gated like the rest of the delivery admin surface.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.db import transaction
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from operations.admin_module_permissions import require_admin_module

from .models import WalkingDeliveryConfig
from .walking import serialize_walking_config, walking_config

CONFIG_PERMISSION = require_admin_module("delivery")

EDITABLE_FIELDS = (
    "name",
    "max_distance_km",
    "max_weight_kg",
    "min_courier_age",
    "search_radius_km",
    "courier_share_percent",
    "platform_share_percent",
    "tiers",
    "notes",
)


def _serialize(config):
    payload = serialize_walking_config(config)
    if config is None:
        payload.update({"id": None, "is_active": False, "status": "missing"})
        return payload
    payload.update(
        {
            "id": config.id,
            "is_active": config.is_active,
            "available": bool(config.is_active and config.status == "active"),
        }
    )
    return payload


def _current_or_latest():
    """Active rate card, else the most recently created one for review."""
    config = walking_config(active_only=True)
    if config is None:
        config = WalkingDeliveryConfig.objects.order_by("-created_at").first()
    return config


def _decimal_or_error(payload, field):
    value = payload.get(field)
    if value is None:
        return None, None
    try:
        return Decimal(str(value)), None
    except (InvalidOperation, TypeError):
        return None, f"{field} must be a number."


@api_view(["GET", "PATCH"])
@permission_classes([CONFIG_PERMISSION])
def admin_walking_config(request):
    """GET the current rate card; PATCH a non-active proposal.

    PATCH never activates pricing — activation is a separate confirmed action.
    """
    config = _current_or_latest()

    if request.method == "GET":
        return Response(_serialize(config))

    if config is not None and config.is_active:
        return Response(
            {"error": "An active rate card cannot be edited — deactivate it first."},
            status=409,
        )

    if config is None:
        config = WalkingDeliveryConfig(name="Walking courier rates")

    errors = {}
    for field in EDITABLE_FIELDS:
        if field not in request.data:
            continue
        value = request.data.get(field)
        if field in (
            "max_distance_km",
            "max_weight_kg",
            "search_radius_km",
            "courier_share_percent",
            "platform_share_percent",
        ):
            value, err = _decimal_or_error(request.data, field)
            if err:
                errors[field] = err
                continue
        elif field == "min_courier_age":
            try:
                value = int(value)
            except (TypeError, ValueError):
                errors[field] = "min_courier_age must be an integer."
                continue
        elif field == "tiers" and not isinstance(value, list):
            errors[field] = "tiers must be a list of rate rows."
            continue
        setattr(config, field, value)

    if errors:
        return Response({"error": "Invalid rate card fields.", "fields": errors}, status=400)

    courier_share = config.courier_share_percent
    platform_share = config.platform_share_percent
    if courier_share is not None and platform_share is not None:
        if Decimal(courier_share) + Decimal(platform_share) != Decimal("100"):
            return Response(
                {"error": "courier_share_percent + platform_share_percent must equal 100."},
                status=400,
            )

    if config.status == "archived":
        config.status = "proposed"
    config.save()
    return Response(_serialize(config))


@api_view(["POST"])
@permission_classes([CONFIG_PERMISSION])
@transaction.atomic
def admin_walking_activate(request):
    """Activate a rate card. Requires ``confirm_activation: true``."""
    if request.data.get("confirm_activation") is not True:
        return Response(
            {"error": "Activation requires confirm_activation: true."},
            status=400,
        )

    config_id = request.data.get("config_id")
    if config_id is not None:
        try:
            config = WalkingDeliveryConfig.objects.get(id=config_id)
        except WalkingDeliveryConfig.DoesNotExist:
            return Response({"error": "Configuration not found."}, status=404)
    else:
        config = _current_or_latest()
        if config is None:
            return Response(
                {"error": "No walking rate card exists — save a proposal first."},
                status=404,
            )

    config.activate(user=request.user)
    return Response(_serialize(config))


@api_view(["POST"])
@permission_classes([CONFIG_PERMISSION])
@transaction.atomic
def admin_walking_deactivate(request):
    """Deactivate the live rate card — walking bookings stop immediately."""
    config = WalkingDeliveryConfig.objects.filter(is_active=True).first()
    if config is None:
        return Response({"error": "No active configuration found."}, status=404)

    config.is_active = False
    config.status = "archived"
    config.save(update_fields=["is_active", "status", "updated_at"])
    return Response(_serialize(config))


@api_view(["GET"])
@permission_classes([CONFIG_PERMISSION])
def admin_walking_couriers(request):
    """JSON roster of couriers registered in the walking category."""
    from .models import DriverDeliverySettings

    couriers = (
        DriverDeliverySettings.objects.filter(delivery_vehicle_type="walking")
        .select_related("driver")
        .order_by("-id")
    )
    rows = [
        {
            "id": c.id,
            "driver_id": c.driver_id,
            "driver_name": c.driver.get_full_name() or c.driver.email,
            "driver_email": c.driver.email,
            "courier_type": c.delivery_vehicle_type,
            "courier_status": c.courier_status,
            "is_suspended": c.is_suspended,
            "delivery_mode_enabled": c.delivery_mode_enabled,
            "neighborhood": c.operating_neighborhood,
        }
        for c in couriers
    ]
    return Response({"results": rows, "count": len(rows)})
