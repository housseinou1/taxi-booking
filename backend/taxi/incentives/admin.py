"""Read-only admin for the monthly driver promotion (reporting only).

No manual creation or editing is exposed: reward records are derived from
completed + paid trips by ``incentives.services.monthly_reward``. Manual
adjustment stays disabled until a two-person control is approved.
"""

from django.contrib import admin

from .models import (
    DriverMonthlyReward,
    DriverMonthlyRewardMilestone,
    MonthlyDriverRewardProgram,
)


@admin.register(MonthlyDriverRewardProgram)
class MonthlyDriverRewardProgramAdmin(admin.ModelAdmin):
    list_display = (
        "code",
        "name_en",
        "target_trips",
        "reward_amount",
        "currency",
        "is_active",
        "payouts_enabled",
        "starts_on",
        "ends_on",
    )
    list_filter = ("is_active", "payouts_enabled")
    search_fields = ("code", "name_en", "name_fr", "name_ar")
    readonly_fields = ("created_at", "updated_at")


@admin.register(DriverMonthlyReward)
class DriverMonthlyRewardAdmin(admin.ModelAdmin):
    list_display = (
        "driver",
        "period_label",
        "qualifying_trips",
        "target_trips",
        "reward_amount",
        "status",
        "qualified_at",
        "paid_at",
    )
    list_filter = ("status", "period_year", "period_month")
    search_fields = ("driver__email", "driver__first_name", "driver__last_name")
    date_hierarchy = "created_at"
    ordering = ("-period_year", "-period_month")

    def has_add_permission(self, request):
        # Derived records only — never created by hand.
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def get_readonly_fields(self, request, obj=None):
        return [field.name for field in self.model._meta.fields]


@admin.register(DriverMonthlyRewardMilestone)
class DriverMonthlyRewardMilestoneAdmin(admin.ModelAdmin):
    list_display = ("driver", "period_year", "period_month", "milestone", "notified_at")
    list_filter = ("milestone", "period_year", "period_month")
    search_fields = ("driver__email",)

    def has_add_permission(self, request):
        return False
