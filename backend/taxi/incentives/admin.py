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
        "approved_by",
        "qualified_at",
        "paid_at",
        "wallet_transaction",
    )
    list_filter = ("status", "period_year", "period_month")
    search_fields = ("driver__email", "driver__first_name", "driver__last_name")
    date_hierarchy = "created_at"
    ordering = ("-period_year", "-period_month")
    actions = ("action_approve", "action_authorize_payment", "action_credit", "action_reject")

    def has_add_permission(self, request):
        # Derived records only — never created by hand.
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def get_readonly_fields(self, request, obj=None):
        return [field.name for field in self.model._meta.fields]

    # ── Approval workflow (auditable: actor + timestamp + note) ──────────────
    def _run(self, request, queryset, fn):
        from incentives.services.reward_payout import RewardPayoutError

        done, skipped = 0, []
        for record in queryset:
            try:
                _record, outcome = fn(record, request.user)
                if outcome in ("approved", "authorized", "paid", "recovered", "rejected"):
                    done += 1
                else:
                    skipped.append(f"#{record.pk}:{outcome}")
            except RewardPayoutError as error:
                skipped.append(f"#{record.pk}:{error.code}")
            except Exception as error:  # never break the admin page
                skipped.append(f"#{record.pk}:{error}")
        self.message_user(
            request,
            f"{done} reward(s) updated."
            + (f" Skipped: {', '.join(skipped)}" if skipped else ""),
        )

    @admin.action(description="Stage 1 — approve selected rewards (no money moves)")
    def action_approve(self, request, queryset):
        from incentives.services.reward_payout import approve_reward

        self._run(request, queryset, lambda r, u: approve_reward(r, u, note="admin approval"))

    @admin.action(description="Stage 2 — independently authorise payment (second officer)")
    def action_authorize_payment(self, request, queryset):
        from incentives.services.reward_payout import authorize_reward_payment

        self._run(
            request,
            queryset,
            lambda r, u: authorize_reward_payment(r, u, note="payment authorisation"),
        )

    @admin.action(description="Credit authorised rewards to the Driver Wallet (sandbox)")
    def action_credit(self, request, queryset):
        from incentives.services.reward_payout import credit_reward

        self._run(request, queryset, lambda r, u: credit_reward(r, actor=u))

    @admin.action(description="Reject selected rewards")
    def action_reject(self, request, queryset):
        from incentives.services.reward_payout import reject_reward

        self._run(
            request,
            queryset,
            lambda r, u: reject_reward(r, rejected_by=u, reason="admin rejection"),
        )


@admin.register(DriverMonthlyRewardMilestone)
class DriverMonthlyRewardMilestoneAdmin(admin.ModelAdmin):
    list_display = ("driver", "period_year", "period_month", "milestone", "notified_at")
    list_filter = ("milestone", "period_year", "period_month")
    search_fields = ("driver__email",)

    def has_add_permission(self, request):
        return False
