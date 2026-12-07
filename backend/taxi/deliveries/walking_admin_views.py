"""Walking courier admin views.

Admin views for managing walking courier configuration, activation, and courier list.
"""

from django.http import HttpRequest, HttpResponse
from django.views.decorators.http import require_POST
from django.contrib.admin.views.decorators import staff_member_required
from django.contrib.auth.decorators import permission_required
from django.db import transaction
from django.utils import timezone

from .models import WalkingDeliveryConfig
from .walking import serialize_walking_config


@staff_member_required
@permission_required("deliveries.change_walkingdeliveryconfig", raise_exception=True)
def admin_walking_config(request: HttpRequest) -> HttpResponse:
    """Return the current walking delivery configuration for admin panel.

    Returns the active configuration or the latest inactive configuration
    for review without affecting customers.
    """
    from .walking import walking_config

    config = walking_config(active_only=False)
    data = serialize_walking_config(config)
    return HttpResponse(status=204)


@staff_member_required
@permission_required("deliveries.change_walkingdeliveryconfig", raise_exception=True)
@require_POST
@transaction.atomic
def admin_walking_activate(request: HttpRequest) -> HttpResponse:
    """Activate a walking delivery configuration.

    Deactivates any currently active configuration and activates the
    specified one. Only the CEO, Super Admin, or Pricing Administrator
    may perform this action.
    """
    from django.http import JsonResponse

    config_id = request.POST.get("config_id")
    if not config_id:
        return JsonResponse({"error": "config_id is required"}, status=400)

    try:
        config = WalkingDeliveryConfig.objects.get(id=config_id)
    except WalkingDeliveryConfig.DoesNotExist:
        return JsonResponse({"error": "Configuration not found"}, status=404)

    # Deactivate all other configurations
    WalkingDeliveryConfig.objects.filter(is_active=True).update(is_active=False)

    # Activate this configuration
    config.is_active = True
    config.activated_by = request.user
    config.activated_at = timezone.now()
    config.status = "active"
    config.save()

    return JsonResponse({"success": True, "config_id": config_id})


@staff_member_required
@permission_required("deliveries.change_walkingdeliveryconfig", raise_exception=True)
@require_POST
@transaction.atomic
def admin_walking_deactivate(request: HttpRequest) -> HttpResponse:
    """Deactivate the current walking delivery configuration."""
    from django.http import JsonResponse

    try:
        config = WalkingDeliveryConfig.objects.get(is_active=True)
    except WalkingDeliveryConfig.DoesNotExist:
        return JsonResponse({"error": "No active configuration found"}, status=404)

    config.is_active = False
    config.status = "inactive"
    config.save()

    return JsonResponse({"success": True, "config_id": config.id})


@staff_member_required
@permission_required("deliveries.change_walkingdeliveryconfig", raise_exception=True)
def admin_walking_couriers(request: HttpRequest) -> HttpResponse:
    """Return list of registered walking couriers for admin management."""
    from django.http import JsonResponse
    from .models import DriverDeliverySettings

    couriers = DriverDeliverySettings.objects.filter(
        delivery_vehicle_type="walking"
    ).select_related("driver", "driver__user").order_by("-created_at")

    data = {
        "couriers": [
            {
                "id": c.id,
                "driver_id": c.driver.id,
                "driver_name": c.driver.user.get_full_name() or c.driver.user.username,
                "driver_email": c.driver.user.email,
                "courier_type": c.delivery_vehicle_type,
                "is_suspended": c.is_suspended,
                "status": c.approval_status,
                "registered_at": c.created_at.isoformat() if c.created_at else None,
                "approved_at": c.approved_at.isoformat() if c.approved_at else None,
            }
            for c in couriers
        ],
        "total": couriers.count(),
    }

    return JsonResponse(data)
