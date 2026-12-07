from django.contrib import admin

from .models import (
    BusinessAccount,
    Delivery,
    DeliveryDispute,
    DeliveryStop,
    DriverDeliverySettings,
    WalkingDeliveryConfig,
)


def _can_modify_walking_pricing(user):
    if not user or not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    return user.groups.filter(
        name__in=["CEO", "Super Admin", "Pricing Administrator"]
    ).exists()


@admin.register(Delivery)
class DeliveryAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "customer",
        "driver",
        "service_category",
        "package_type",
        "status",
        "fare",
        "is_scheduled",
        "created_at",
    )
    list_filter = ("status", "service_category", "package_type", "is_scheduled", "is_fragile")
    search_fields = (
        "customer__email",
        "driver__email",
        "recipient_name",
        "recipient_phone",
        "pickup",
        "destination",
    )
    readonly_fields = ("created_at", "accepted_at", "picked_up_at", "delivered_at")
    fieldsets = (
        (None, {
            "fields": (
                "customer", "driver", "status", "service_category", "package_type",
            ),
        }),
        ("Locations", {
            "fields": (
                "pickup", "pickup_lat", "pickup_lng",
                "destination", "destination_lat", "destination_lng",
            ),
        }),
        ("Recipient", {
            "fields": ("recipient_name", "recipient_phone", "recipient_code_hash"),
        }),
        ("Package Details", {
            "fields": (
                "package_description", "package_photo", "is_fragile", "weight_kg",
            ),
        }),
        ("Category-Specific", {
            "fields": (
                "restaurant_name", "food_items", "preparation_time_minutes",
                "pharmacy_name", "prescription_reference", "prescription_photo",
                "is_urgent", "is_temperature_sensitive",
                "store_name", "shopping_list", "item_quantity", "substitution_notes",
                "is_secure_delivery", "max_budget_mru",
            ),
            "classes": ("collapse",),
        }),
        ("Scheduling", {
            "fields": ("is_scheduled", "scheduled_pickup_at"),
        }),
        ("Business Account", {
            "fields": ("business_account",),
        }),
        ("Pricing", {
            "fields": (
                "fare", "base_fee", "distance_fee", "category_surcharge",
                "extra_stop_fee", "express_surcharge", "fragile_surcharge",
                "discount_amount", "driver_earning", "platform_commission",
            ),
        }),
        ("Proof of Delivery", {
            "fields": ("proof_of_delivery", "recipient_signature"),
        }),
        ("Notes", {
            "fields": ("customer_notes", "driver_notes"),
        }),
        ("Timestamps", {
            "fields": ("created_at", "accepted_at", "picked_up_at", "delivered_at"),
        }),
    )


@admin.register(DeliveryStop)
class DeliveryStopAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "delivery",
        "stop_order",
        "recipient_name",
        "status",
        "delivered_at",
    )
    list_filter = ("status",)
    search_fields = ("recipient_name", "recipient_phone", "address")
    raw_id_fields = ("delivery",)


@admin.register(DeliveryDispute)
class DeliveryDisputeAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "delivery",
        "rider",
        "reason",
        "status",
        "resolution",
        "created_at",
        "resolved_at",
    )
    list_filter = ("status", "reason", "resolution")
    search_fields = (
        "rider__email",
        "description",
        "delivery__pickup",
        "delivery__destination",
    )
    raw_id_fields = ("delivery", "rider", "resolved_by")
    readonly_fields = ("created_at",)


@admin.register(BusinessAccount)
class BusinessAccountAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "company_name",
        "contact_person",
        "payment_terms",
        "discount_percentage",
        "daily_limit",
        "is_active",
        "created_at",
    )
    list_filter = ("is_active", "payment_terms")
    search_fields = ("company_name", "contact_person", "contact_email", "tax_id")
    readonly_fields = ("created_at", "updated_at")


@admin.register(DriverDeliverySettings)
class DriverDeliverySettingsAdmin(admin.ModelAdmin):
    list_display = (
        "driver",
        "delivery_mode_enabled",
        "delivery_vehicle_type",
        "operating_neighborhood",
        "max_package_size",
        "total_deliveries_completed",
        "delivery_rating",
    )
    list_filter = (
        "delivery_mode_enabled",
        "delivery_vehicle_type",
        "max_package_size",
        "accepts_food",
        "accepts_pharmacy",
        "walking_safety_rules_accepted",
        "courier_status",
        "is_suspended",
    )
    search_fields = (
        "driver__email",
        "driver__first_name",
        "driver__last_name",
        "operating_neighborhood",
    )
    raw_id_fields = ("driver",)


@admin.register(WalkingDeliveryConfig)
class WalkingDeliveryConfigAdmin(admin.ModelAdmin):
    """Walking courier rate card and operating limits.

    Only CEO / Super Admin / Pricing Administrator may add or change a rate
    card. Activation itself stays an explicit API action with a confirmation
    flag so a price never goes live by merely saving a form.
    """

    list_display = (
        "name",
        "status",
        "is_active",
        "max_distance_km",
        "max_weight_kg",
        "min_courier_age",
        "courier_share_percent",
        "platform_share_percent",
        "updated_at",
    )
    list_filter = ("status", "is_active")
    readonly_fields = ("activated_at", "activated_by", "created_at", "updated_at")
    fieldsets = (
        (None, {"fields": ("name", "status", "is_active", "currency", "notes")}),
        (
            "Operating limits",
            {
                "fields": (
                    "max_distance_km",
                    "max_weight_kg",
                    "min_courier_age",
                    "search_radius_km",
                )
            },
        ),
        (
            "Commission split",
            {"fields": ("courier_share_percent", "platform_share_percent")},
        ),
        ("Price tiers (MRU)", {"fields": ("tiers",)}),
        ("Activation audit", {"fields": ("activated_at", "activated_by", "created_at", "updated_at")}),
    )

    def has_add_permission(self, request):
        return _can_modify_walking_pricing(request.user) and super().has_add_permission(request)

    def has_change_permission(self, request, obj=None):
        return _can_modify_walking_pricing(request.user) and super().has_change_permission(
            request, obj
        )

    def has_delete_permission(self, request, obj=None):
        return _can_modify_walking_pricing(request.user) and super().has_delete_permission(
            request, obj
        )

    def save_model(self, request, obj, form, change):
        if not change and not obj.created_by_id:
            obj.created_by = request.user
        # Never let a plain save activate prices: activation goes through the
        # audited API action with an explicit confirmation flag.
        if obj.is_active and not obj.activated_at:
            obj.is_active = False
            if obj.status == "active":
                obj.status = "proposed"
        super().save_model(request, obj, form, change)
