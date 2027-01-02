"""Central account lifecycle rules for drivers, riders and couriers."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from cities.operations_center import assigned_operating_keys
from cities.operating_catalog import operating_key
from operations.executive_permissions import can_ceo_actions
from operations.ceo_protection import is_protected_account
from security.services.audit_service import log_from_request

from .models import AccountAuditEvent, AccountDataRequest, AccountRecord
from .notifications import notify_account_event

User = get_user_model()

OPEN_RIDE_STATUSES = ["requested", "scheduled", "driver_arriving", "driver_arrived", "in_progress"]
ACTIVE_DELIVERY_STATUSES = [
    "requested",
    "accepted",
    "courier_arriving",
    "picked_up",
    "in_transit",
    "delivering",
    "delivery_exception",
]
OPEN_ORDER_STATUSES = [
    "new_order",
    "accepted",
    "preparing",
    "ready_for_pickup",
    "courier_assigned",
    "picked_up",
]
PENDING_PAYMENT_STATUSES = ["pending", "authorized", "pending_verification"]
PENDING_WITHDRAWAL_STATUSES = ["pending", "approved"]
OPEN_REFUND_STATUSES = ["requested", "awaiting_ceo", "approved"]
OPEN_DISPUTE_STATUSES = ["open", "in_review"]

STATUS_LABELS = {
    "pending_approval": "Pending Approval",
    "active": "Active",
    "suspended": "Suspended",
    "deactivated": "Deactivated",
    "rejected": "Rejected",
    "removed": "Removed",
}


class LifecycleError(Exception):
    def __init__(self, message, status=400, extra=None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.extra = extra or {}


def is_ceo(user) -> bool:
    return bool(user and (user.is_superuser or can_ceo_actions(user)))


def account_domain(user) -> str:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    if DriverDeliverySettings.objects.filter(driver_id=user.id).exists():
        return "courier"
    if DriverProfile.objects.filter(user=user).exists() or getattr(user, "user_type", "") == "driver":
        return "driver"
    return "rider"


def module_for_domain(domain: str) -> str:
    if domain == "courier":
        return "delivery"
    if domain == "driver":
        return "drivers"
    return "riders"


def admin_can_access_domain(actor, domain: str) -> bool:
    from operations.admin_module_permissions import user_can_access_module

    if is_ceo(actor):
        return True
    return user_can_access_module(actor, module_for_domain(domain))


def admin_can_manage_city(actor, target) -> bool:
    if is_ceo(actor):
        return True
    allowed = assigned_operating_keys(actor)
    if allowed is None:
        return True
    if not allowed:
        return False
    city_name = getattr(getattr(target, "city", None), "name", "") or ""
    key = operating_key(city_name)
    if key and key in allowed:
        return True
    if key == "nouakchott" and any(item.startswith("nouakchott") or item == "nouakchott" for item in allowed):
        return "nouakchott" in allowed or key in allowed
    return False


def get_or_create_record(user) -> AccountRecord:
    record, _created = AccountRecord.objects.get_or_create(
        user=user,
        defaults={"domain": account_domain(user)},
    )
    if record.domain != account_domain(user):
        record.domain = account_domain(user)
        record.save(update_fields=["domain", "updated_at"])
    return record


def _expire_if_needed(record: AccountRecord) -> AccountRecord:
    if (
        record.stored_status == "suspended"
        and record.suspension_ends_at
        and record.suspension_ends_at <= timezone.now()
    ):
        _clear_operational_suspension(record.user)
        record.stored_status = "active"
        record.suspension_reason = ""
        record.suspension_notes = ""
        record.suspension_starts_at = None
        record.suspension_ends_at = None
        record.save()
        AccountAuditEvent.objects.create(
            user=record.user,
            domain=record.domain,
            action="suspension_expired",
            reason="Temporary suspension ended.",
            previous_status="suspended",
            new_status=resolve_status(record.user, record=record, skip_expire=True),
        )
    return record


def resolve_status(user, record: AccountRecord | None = None, skip_expire: bool = False) -> str:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    record = record or AccountRecord.objects.filter(user=user).first()
    if record and not skip_expire:
        record = _expire_if_needed(record)
    if record and record.stored_status == "removed":
        return "removed"
    if record and record.stored_status == "suspended":
        starts = record.suspension_starts_at
        if not starts or starts <= timezone.now():
            return "suspended"

    profile = DriverProfile.objects.filter(user=user).first()
    courier = DriverDeliverySettings.objects.filter(driver_id=user.id).first()
    if profile and profile.suspension_active:
        return "suspended"
    if courier and courier.is_suspended:
        return "suspended"
    if not user.is_active:
        return "deactivated"
    if record and record.stored_status == "deactivated":
        return "deactivated"

    if profile:
        if profile.status == "rejected":
            return "rejected"
        if profile.status in {"pending", "pending_review"}:
            return "pending_approval"
    elif courier:
        if courier.courier_status == "rejected":
            return "rejected"
        if courier.courier_status in {"pending", "pending_review"}:
            return "pending_approval"
    else:
        rider_status = getattr(user, "rider_status", "approved")
        if rider_status == "rejected":
            return "rejected"
        if rider_status == "pending":
            return "pending_approval"
    return "active"


def approval_status(user) -> str:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    profile = DriverProfile.objects.filter(user=user).first()
    if profile:
        return profile.status
    courier = DriverDeliverySettings.objects.filter(driver_id=user.id).first()
    if courier:
        return courier.courier_status
    return getattr(user, "rider_status", "") or ""


def availability_status(user) -> str:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    profile = DriverProfile.objects.filter(user=user).first()
    courier = DriverDeliverySettings.objects.filter(driver_id=user.id).first()
    if courier:
        return "online" if courier.delivery_mode_enabled else "offline"
    if profile:
        return "online" if profile.is_available else "offline"
    return "n/a"


def restriction_message(user, action: str = "operate") -> str:
    if not user or not getattr(user, "is_authenticated", False):
        return ""
    status = resolve_status(user)
    if status == "removed":
        return "This account has been removed from the platform."
    if status == "deactivated":
        return "This account is deactivated."
    if status == "suspended":
        return "This account is suspended. New rides, orders and deliveries are not available."
    if status == "rejected" and action in {"ride_request", "ride_accept", "delivery_request", "delivery_accept", "order_place"}:
        return "This account is not approved for platform operations."
    if status == "pending_approval" and action in {"ride_accept", "delivery_accept"}:
        return "This account is pending approval."
    return ""


def identity_is_held(email="", phone="", national_id="") -> bool:
    query = Q(identity_hold=True)
    holds = AccountRecord.objects.filter(query)
    email = (email or "").strip().lower()
    phone = (phone or "").strip()
    national_id = (national_id or "").strip()
    if email and holds.filter(hold_email__iexact=email).exists():
        return True
    if phone and holds.filter(hold_phone=phone).exists():
        return True
    if national_id and holds.filter(hold_national_id__iexact=national_id).exists():
        return True
    return False


def dependency_report(user) -> dict:
    from deliveries.models import Delivery, DeliveryDispute
    from merchants.models import MerchantOrder
    from payments.models import Payment, PaymentRecord, RefundRequest, WalletAccount, WithdrawalRequest
    from taxi.rides.models import Ride

    active_rides = Ride.objects.filter(
        Q(rider=user) | Q(driver=user),
        status__in=OPEN_RIDE_STATUSES,
    ).count()
    active_deliveries = Delivery.objects.filter(
        Q(customer=user) | Q(driver=user),
        status__in=ACTIVE_DELIVERY_STATUSES,
    ).count()
    outstanding_orders = MerchantOrder.objects.filter(
        customer=user,
        status__in=OPEN_ORDER_STATUSES,
    ).count()
    ride_ids = list(Ride.objects.filter(Q(rider=user) | Q(driver=user)).values_list("id", flat=True))
    pending_payments = Payment.objects.filter(
        Q(rider=user) | Q(ride_id__in=ride_ids),
        status__in=PENDING_PAYMENT_STATUSES,
    ).count()
    pending_payments += PaymentRecord.objects.filter(
        Q(customer=user) | Q(courier=user),
        status__in=["pending", "authorized"],
    ).count()
    wallet = WalletAccount.objects.filter(owner=user).first()
    unpaid_earnings = Decimal("0")
    if wallet:
        unpaid_earnings = (wallet.balance or 0) + (wallet.pending_balance or 0)
    pending_withdrawals = WithdrawalRequest.objects.filter(
        driver=user,
        status__in=PENDING_WITHDRAWAL_STATUSES,
    ).count()
    refunds = RefundRequest.objects.filter(customer=user, status__in=OPEN_REFUND_STATUSES).count()
    disputes = DeliveryDispute.objects.filter(
        Q(delivery__customer=user) | Q(delivery__driver=user),
        status__in=OPEN_DISPUTE_STATUSES,
    ).count()
    completed_ride_ids = list(
        Ride.objects.filter(driver=user, status="completed").values_list("id", flat=True)
    )
    outstanding_commissions = Payment.objects.filter(
        ride_id__in=completed_ride_ids,
        status__in=PENDING_PAYMENT_STATUSES,
    ).count()

    blockers = {
        "active_rides": active_rides,
        "active_deliveries": active_deliveries,
        "outstanding_orders": outstanding_orders,
        "pending_payments": pending_payments,
        "unpaid_earnings": str(unpaid_earnings),
        "pending_withdrawals": pending_withdrawals,
        "refunds": refunds,
        "disputes": disputes,
        "outstanding_commissions": outstanding_commissions,
    }
    blocking = any(
        [
            active_rides,
            active_deliveries,
            outstanding_orders,
            pending_payments,
            unpaid_earnings > 0,
            pending_withdrawals,
            refunds,
            disputes,
            outstanding_commissions,
        ]
    )
    return {"blocking": blocking, "items": blockers}


def retained_records_exist(user) -> bool:
    from deliveries.models import Delivery
    from merchants.models import MerchantOrder
    from payments.models import Payment, PaymentRecord, WithdrawalRequest
    from taxi.rides.models import Ride

    return any(
        [
            Ride.objects.filter(Q(rider=user) | Q(driver=user)).exists(),
            Delivery.objects.filter(Q(customer=user) | Q(driver=user)).exists(),
            MerchantOrder.objects.filter(customer=user).exists(),
            Payment.objects.filter(rider=user).exists(),
            PaymentRecord.objects.filter(Q(customer=user) | Q(courier=user)).exists(),
            WithdrawalRequest.objects.filter(driver=user).exists(),
        ]
    )


def _parse_dt(value):
    if not value:
        return None
    if isinstance(value, datetime):
        parsed = value
    else:
        parsed = parse_datetime(str(value))
        if parsed is None:
            try:
                parsed = datetime.fromisoformat(str(value))
            except ValueError as exc:
                raise LifecycleError("Invalid date value.") from exc
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


def _revoke_sessions(user) -> None:
    try:
        from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

        for token in OutstandingToken.objects.filter(user=user):
            BlacklistedToken.objects.get_or_create(token=token)
    except Exception:
        pass


def _stop_work(user) -> None:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    DriverProfile.objects.filter(user=user).update(is_available=False)
    DriverDeliverySettings.objects.filter(driver_id=user.id).update(delivery_mode_enabled=False)


def _apply_operational_suspension(user, reason, actor) -> None:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    profile = DriverProfile.objects.filter(user=user).first()
    if profile:
        profile.suspension_active = True
        profile.suspension_reason = reason
        profile.suspension_started_at = timezone.now()
        profile.suspended_by = actor
        profile.is_available = False
        profile.save(
            update_fields=[
                "suspension_active",
                "suspension_reason",
                "suspension_started_at",
                "suspended_by",
                "is_available",
            ]
        )
    courier = DriverDeliverySettings.objects.filter(driver_id=user.id).first()
    if courier:
        courier.is_suspended = True
        courier.suspension_reason = reason
        courier.delivery_mode_enabled = False
        courier.save(update_fields=["is_suspended", "suspension_reason", "delivery_mode_enabled"])


def _clear_operational_suspension(user) -> None:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    DriverProfile.objects.filter(user=user).update(
        suspension_active=False,
        suspension_reason="",
        suspension_started_at=None,
        suspended_by=None,
    )
    DriverDeliverySettings.objects.filter(driver_id=user.id).update(
        is_suspended=False,
        suspension_reason="",
    )


def _audit(request, user, action, reason, notes, previous, new, extra=None):
    domain = account_domain(user)
    actor = getattr(request, "user", None) if request is not None else None
    if not getattr(actor, "is_authenticated", False):
        actor = None
    AccountAuditEvent.objects.create(
        user=user,
        actor=actor,
        domain=domain,
        action=action,
        reason=reason,
        notes=notes,
        previous_status=previous,
        new_status=new,
        details=extra or {},
    )
    entity = "courier" if domain == "courier" else "driver" if domain == "driver" else "customer"
    audit_action = {
        "suspend": "suspend",
        "reactivate": "reactivate",
        "deactivate": "suspend",
        "remove": "admin_action",
        "permanent_delete": "admin_action",
        "anonymize": "admin_action",
        "restore": "reactivate",
        "edit": "admin_action",
    }.get(action, "admin_action")
    if request is None:
        return
    log_from_request(
        request,
        action=audit_action,
        entity_type=entity,
        entity_id=user.id,
        summary=f"Account {action}: user {user.id}",
        details={
            "operation": action,
            "reason": reason,
            "previous_status": previous,
            "new_status": new,
            "domain": domain,
            **(extra or {}),
        },
    )


def _archive_snapshot(record, target, *, reason, actor):
    record.archive_name = record.archive_name or (f"{target.first_name} {target.last_name}".strip() or target.email)
    record.archive_identification = record.archive_identification or (getattr(target, "national_id_number", "") or "")
    record.archive_phone = record.archive_phone or (target.phone_number or "")
    record.archive_city = record.archive_city or (getattr(getattr(target, "city", None), "name", "") or "")
    record.stored_status = "removed"
    record.removed_at = record.removed_at or timezone.now()
    record.removed_by = record.removed_by or actor
    record.removal_reason = record.removal_reason or reason


def _scrub_pii(target):
    target.first_name = f"Removed_{target.id}"
    target.last_name = ""
    target.email = f"removed_{target.id}@deleted.yalataxi.live"
    target.phone_number = ""
    if hasattr(target, "national_id_number"):
        target.national_id_number = None
    target.is_active = False
    target.save()


def _guard_target(actor, target, domain_hint=""):
    if target.is_staff or target.is_superuser or is_protected_account(target):
        raise LifecycleError("Staff and protected accounts cannot be changed here.", 403)
    if actor.pk == target.pk:
        raise LifecycleError("You cannot change your own account.", 400)
    domain = domain_hint or account_domain(target)
    if not admin_can_access_domain(actor, domain):
        raise LifecycleError("You are not authorized for this account type.", 403)
    if not admin_can_manage_city(actor, target):
        raise LifecycleError("This account is outside your assigned cities.", 403)
    return domain


def _require_reason(reason: str) -> str:
    reason = (reason or "").strip()
    if len(reason) < 5:
        raise LifecycleError("A reason of at least 5 characters is required.")
    return reason


def serialize_account(user, include_admin_notes=False) -> dict:
    record = AccountRecord.objects.filter(user=user).first()
    if record:
        record = _expire_if_needed(record)
    status = resolve_status(user, record=record, skip_expire=True)
    payload = {
        "user_id": user.id,
        "domain": account_domain(user),
        "account_status": status,
        "account_status_label": STATUS_LABELS[status],
        "approval_status": approval_status(user),
        "availability_status": availability_status(user),
        "is_active": user.is_active,
        "full_name": f"{user.first_name} {user.last_name}".strip() or user.email,
        "email": user.email,
        "phone_number": user.phone_number or "",
        "national_id_number": getattr(user, "national_id_number", "") or "",
        "city": getattr(getattr(user, "city", None), "name", "") or "",
        "suspension_reason": getattr(record, "suspension_reason", "") if record else "",
        "suspension_starts_at": getattr(record, "suspension_starts_at", None) if record else None,
        "suspension_ends_at": getattr(record, "suspension_ends_at", None) if record else None,
        "removal_reason": getattr(record, "removal_reason", "") if record else "",
        "removed_at": getattr(record, "removed_at", None) if record else None,
        "removed_by": (
            (record.removed_by.get_full_name() or record.removed_by.email)
            if record and record.removed_by
            else ""
        ),
        "archive_name": getattr(record, "archive_name", "") if record else "",
        "archive_identification": getattr(record, "archive_identification", "") if record else "",
        "archive_phone": getattr(record, "archive_phone", "") if record else "",
        "archive_city": getattr(record, "archive_city", "") if record else "",
        "anonymized": bool(record and record.anonymized),
    }
    if include_admin_notes and record:
        payload["suspension_notes"] = record.suspension_notes
        payload["removal_notes"] = record.removal_notes
        payload["suspended_by"] = (
            (record.suspended_by.get_full_name() or record.suspended_by.email) if record.suspended_by else ""
        )
    return payload


@transaction.atomic
def suspend_account(request, target, *, reason, notes="", starts_at=None, ends_at=None):
    _guard_target(request.user, target)
    reason = _require_reason(reason)
    notes = (notes or "").strip()
    start = _parse_dt(starts_at) or timezone.now()
    end = _parse_dt(ends_at)
    if end and end <= start:
        raise LifecycleError("The suspension end date must be after the start date.")
    previous = resolve_status(target)
    if previous == "removed":
        raise LifecycleError("A removed account cannot be suspended.")
    record = get_or_create_record(target)
    record.stored_status = "suspended"
    record.suspension_reason = reason
    record.suspension_notes = notes
    record.suspension_starts_at = start
    record.suspension_ends_at = end
    record.suspended_by = request.user
    record.save()
    _apply_operational_suspension(target, reason, request.user)
    _stop_work(target)
    new = resolve_status(target)
    _audit(request, target, "suspend", reason, notes, previous, new, {"ends_at": end.isoformat() if end else None})
    notify_account_event(target, "suspended", reason)
    return serialize_account(target, include_admin_notes=True)


@transaction.atomic
def reactivate_account(request, target, *, reason=""):
    _guard_target(request.user, target)
    reason = (reason or "Account reactivated.").strip()
    previous = resolve_status(target)
    record = AccountRecord.objects.filter(user=target).first()
    if previous == "removed" or (record and record.stored_status == "removed"):
        raise LifecycleError("A removed account cannot be reactivated without CEO restoration.", 403)
    record = get_or_create_record(target)
    record.stored_status = "active"
    record.suspension_reason = ""
    record.suspension_notes = ""
    record.suspension_starts_at = None
    record.suspension_ends_at = None
    record.deactivation_reason = ""
    record.save()
    target.is_active = True
    target.save(update_fields=["is_active"])
    _clear_operational_suspension(target)
    new = resolve_status(target)
    _audit(request, target, "reactivate", reason, "", previous, new)
    notify_account_event(target, "reactivated", reason)
    return serialize_account(target, include_admin_notes=True)


@transaction.atomic
def deactivate_account(request, target, *, reason, notes=""):
    _guard_target(request.user, target)
    reason = _require_reason(reason)
    report = dependency_report(target)
    if report["blocking"]:
        raise LifecycleError(
            "Resolve active operations and outstanding balances before deactivation.",
            409,
            {"dependencies": report["items"]},
        )
    previous = resolve_status(target)
    if previous == "removed":
        raise LifecycleError("A removed account is already closed.")
    record = get_or_create_record(target)
    record.stored_status = "deactivated"
    record.deactivation_reason = reason
    record.deactivated_at = timezone.now()
    record.deactivated_by = request.user
    record.save()
    target.is_active = False
    target.save(update_fields=["is_active"])
    _stop_work(target)
    _revoke_sessions(target)
    new = resolve_status(target)
    _audit(request, target, "deactivate", reason, notes, previous, new)
    notify_account_event(target, "deactivated", reason)
    return serialize_account(target, include_admin_notes=True)


@transaction.atomic
def remove_account(request, target, *, reason, notes=""):
    if not is_ceo(request.user):
        raise LifecycleError("Only the CEO can remove an account from the platform.", 403)
    _guard_target(request.user, target)
    reason = _require_reason(reason)
    report = dependency_report(target)
    if report["blocking"]:
        raise LifecycleError(
            "Resolve active operations and outstanding balances before removal.",
            409,
            {"dependencies": report["items"]},
        )
    previous = resolve_status(target)
    record = get_or_create_record(target)
    record.stored_status = "removed"
    record.removal_reason = reason
    record.removal_notes = (notes or "").strip()
    record.removed_at = timezone.now()
    record.removed_by = request.user
    record.archive_name = f"{target.first_name} {target.last_name}".strip() or target.email
    record.archive_identification = getattr(target, "national_id_number", "") or ""
    record.archive_phone = target.phone_number or ""
    record.archive_city = getattr(getattr(target, "city", None), "name", "") or ""
    record.identity_hold = True
    record.hold_email = (target.email or "").strip().lower()
    record.hold_phone = target.phone_number or ""
    record.hold_national_id = getattr(target, "national_id_number", "") or ""
    record.save()
    target.is_active = False
    target.save(update_fields=["is_active"])
    _apply_operational_suspension(target, reason, request.user)
    _stop_work(target)
    _revoke_sessions(target)
    new = resolve_status(target)
    _audit(request, target, "remove", reason, notes, previous, new)
    notify_account_event(target, "removed", reason)
    return serialize_account(target, include_admin_notes=True)


def _confirm_strong_auth(actor, password: str):
    if not password or not actor.check_password(password):
        raise LifecycleError("Strong authentication failed. Confirm your administrator password.", 403)


@transaction.atomic
def permanently_delete_account(request, target, *, reason, password, confirmation):
    if not is_ceo(request.user):
        raise LifecycleError("Permanent deletion requires CEO authorization.", 403)
    _guard_target(request.user, target)
    reason = _require_reason(reason)
    _confirm_strong_auth(request.user, password)
    if str(confirmation or "").strip().upper() != "PERMANENTLY DELETE":
        raise LifecycleError("Type PERMANENTLY DELETE to confirm.")
    report = dependency_report(target)
    if report["blocking"]:
        raise LifecycleError(
            "Resolve active operations and outstanding balances before deletion.",
            409,
            {"dependencies": report["items"]},
        )
    if retained_records_exist(target):
        raise LifecycleError(
            "This account has historical rides, deliveries, payments or audit records that must be retained. Use the personal-data anonymization workflow.",
            409,
            {"retained_records": True},
        )
    previous = resolve_status(target)
    _audit(request, target, "permanent_delete", reason, "", previous, "removed")
    user_id = target.id
    target.delete()
    return {"deleted": True, "user_id": user_id}


@transaction.atomic
def anonymize_account(request, target, *, reason, password, confirmation):
    if not is_ceo(request.user):
        raise LifecycleError("Personal-data deletion requires CEO authorization.", 403)
    _guard_target(request.user, target)
    reason = _require_reason(reason)
    _confirm_strong_auth(request.user, password)
    if str(confirmation or "").strip().upper() != "ANONYMIZE":
        raise LifecycleError("Type ANONYMIZE to confirm.")
    report = dependency_report(target)
    if report["blocking"]:
        raise LifecycleError(
            "Resolve active operations and outstanding balances before anonymization.",
            409,
            {"dependencies": report["items"]},
        )
    previous = resolve_status(target)
    record = get_or_create_record(target)
    record.identity_hold = True
    record.hold_email = (target.email or "").strip().lower()
    record.hold_phone = target.phone_number or ""
    record.hold_national_id = getattr(target, "national_id_number", "") or ""
    _archive_snapshot(record, target, reason=reason, actor=request.user)
    record.anonymized = True
    record.save()
    _scrub_pii(target)
    _revoke_sessions(target)
    AccountDataRequest.objects.create(
        user=target,
        requested_by=request.user,
        reason=reason,
        status="completed",
        completed_at=timezone.now(),
    )
    _audit(request, target, "anonymize", reason, "", previous, "removed")
    return serialize_account(target, include_admin_notes=True)


@transaction.atomic
def self_service_anonymize(request, target, *, reason):
    """User-initiated personal-data deletion (legal AccountDeletionRequest).

    Applies the shared lifecycle safeguards — staff/protected guard,
    dependency gate, archive snapshot, session revocation, work stoppage
    and audit — without an identity hold: self-service deletion is a
    personal-data right, not a restriction, and must not block legitimate
    re-registration.
    """
    if target.is_staff or target.is_superuser or is_protected_account(target):
        raise LifecycleError(
            "Staff and protected accounts cannot be deleted through self-service.",
            403,
        )
    report = dependency_report(target)
    if report["blocking"]:
        raise LifecycleError(
            "Resolve active rides, deliveries, orders or outstanding balances before account deletion.",
            409,
            {"dependencies": report["items"]},
        )
    previous = resolve_status(target)
    actor = getattr(request, "user", None) if request is not None else None
    if not getattr(actor, "is_authenticated", False):
        actor = target
    record = get_or_create_record(target)
    _archive_snapshot(record, target, reason=reason, actor=actor)
    record.anonymized = True
    record.save()
    _scrub_pii(target)
    _stop_work(target)
    _revoke_sessions(target)
    AccountDataRequest.objects.create(
        user=target,
        requested_by=actor,
        reason=reason,
        status="completed",
        completed_at=timezone.now(),
    )
    _audit(request, target, "anonymize", reason, "", previous, "removed", {"source": "self_service_deletion"})
    return target


@transaction.atomic
def edit_account(request, target, payload: dict):
    _guard_target(request.user, target)
    previous = resolve_status(target)
    if previous == "removed":
        raise LifecycleError("A removed account cannot be edited.")
    allowed = ["first_name", "last_name", "phone_number", "email"]
    changed = []
    for field in allowed:
        if field in payload and payload[field] is not None:
            value = str(payload[field]).strip()
            if field == "email":
                value = value.lower()
                if User.objects.filter(email__iexact=value).exclude(id=target.id).exists():
                    raise LifecycleError("This email address is already used by another account.")
            setattr(target, field, value)
            changed.append(field)
    if "city_id" in payload and payload["city_id"]:
        target.city_id = payload["city_id"]
        changed.append("city")
    if not changed:
        raise LifecycleError("No editable fields were provided.")
    target.save()
    _audit(request, target, "edit", "Administrative information update", "", previous, resolve_status(target), {"fields": changed})
    return serialize_account(target, include_admin_notes=True)


def exclude_removed_user_ids():
    return AccountRecord.objects.filter(stored_status="removed").values_list("user_id", flat=True)


# ─── Per-registration archives (pending driver / rider / courier) ──────────

from .models import RegistrationArchive  # noqa: E402

ARCHIVED_STATUS = "archived"
PENDING_REGISTRATION_STATUSES = {"pending", "pending_review"}
REGISTRATION_DOMAINS = {"driver", "rider", "courier"}


def _registration_status(user, domain):
    if domain == "driver":
        profile = getattr(user, "driver_profile", None)
        return profile.status if profile else None
    if domain == "rider":
        return user.rider_status if user.user_type == "rider" else None
    if domain == "courier":
        settings = _delivery_settings(user)
        return settings.courier_status if settings else None
    return None


def _delivery_settings(user):
    from deliveries.models import DriverDeliverySettings

    return DriverDeliverySettings.objects.filter(driver=user).first()


def _set_registration_status(user, domain, value):
    if domain == "driver":
        user.driver_profile.status = value
        user.driver_profile.save(update_fields=["status"])
    elif domain == "rider":
        user.rider_status = value
        user.save(update_fields=["rider_status"])
    elif domain == "courier":
        settings = _delivery_settings(user)
        settings.courier_status = value
        settings.save(update_fields=["courier_status"])


def active_registration_archive(user, domain):
    return RegistrationArchive.objects.filter(
        user=user, domain=domain, restored_at__isnull=True, deleted_at__isnull=True
    ).first()


def registration_is_archived(user, domain) -> bool:
    return _registration_status(user, domain) == ARCHIVED_STATUS and (
        active_registration_archive(user, domain) is not None
    )


def _registration_snapshot(user):
    return {
        "name": f"{user.first_name} {user.last_name}".strip() or user.email,
        "email": user.email,
        "phone_number": user.phone_number or "",
        "national_id_number": getattr(user, "national_id_number", "") or "",
        "city": getattr(getattr(user, "city", None), "name", "") or "",
        "date_joined": user.date_joined.isoformat() if user.date_joined else None,
    }


def serialize_registration_archive(archive) -> dict:
    snap = archive.snapshot or {}
    is_active = archive.restored_at is None and archive.deleted_at is None
    block_reason = (
        _registration_dependency_check(archive.user, archive.domain) if is_active else None
    )
    return {
        "id": archive.id,
        "user_id": archive.user_id,
        "domain": archive.domain,
        "previous_status": archive.previous_status,
        "reason": archive.reason,
        "notes": archive.notes,
        "archived_by": (
            archive.archived_by.get_full_name() or archive.archived_by.email
            if archive.archived_by
            else ""
        ),
        "archived_at": archive.archived_at,
        "restored_at": archive.restored_at,
        "restored_by": (
            archive.restored_by.get_full_name() or archive.restored_by.email
            if archive.restored_by
            else ""
        ),
        "restore_reason": archive.restore_reason,
        "deleted_at": archive.deleted_at,
        "deleted_by": (
            archive.deleted_by.get_full_name() or archive.deleted_by.email
            if archive.deleted_by
            else ""
        ),
        "name": snap.get("name") or archive.user.get_full_name() or archive.user.email,
        "email": snap.get("email") or archive.user.email,
        "phone_number": snap.get("phone_number") or archive.user.phone_number or "",
        "national_id_number": snap.get("national_id_number") or getattr(archive.user, "national_id_number", "") or "",
        "city": snap.get("city") or getattr(getattr(archive.user, "city", None), "name", "") or "",
        "date_joined": snap.get("date_joined") or (archive.user.date_joined.isoformat() if archive.user.date_joined else None),
        "is_active": is_active,
        "deletion_eligible": is_active and block_reason is None,
        "deletion_block_reason": block_reason or "",
    }


def _registration_dependency_check(user, domain):
    """Return an error string when the registration has retained operational
    history for its domain and therefore cannot be permanently deleted."""
    if domain == "driver":
        from taxi.rides.models import Ride
        if Ride.objects.filter(driver=user).exists():
            return "This driver registration has ride history that must be retained."
        profile = getattr(user, "driver_profile", None)
        if profile and (profile.total_rides_completed or profile.total_rides_accepted):
            return "This driver registration has operational history that must be retained."
    elif domain == "courier":
        from deliveries.models import Delivery
        if Delivery.objects.filter(driver=user).exists():
            return "This courier registration has delivery history that must be retained."
    elif domain == "rider":
        from taxi.rides.models import Ride
        from deliveries.models import Delivery
        from payments.models import PaymentRecord, WalletAccount
        if Ride.objects.filter(rider=user).exists() or Delivery.objects.filter(customer=user).exists():
            return "This rider registration has ride or delivery history that must be retained."
        if WalletAccount.objects.filter(owner=user).exists() or PaymentRecord.objects.filter(customer=user).exists():
            return "This rider registration has wallet or payment records that must be retained."
    return None


def _other_active_roles(user, domain) -> list:
    roles = []
    if domain != "driver":
        profile = getattr(user, "driver_profile", None)
        if profile and profile.status in ("approved", "pending", "pending_review"):
            roles.append("driver")
    if domain != "rider":
        if user.user_type == "rider" and user.rider_status in ("approved", "pending", "pending_review"):
            roles.append("rider")
    if domain != "courier":
        settings = _delivery_settings(user)
        if settings and settings.courier_status in ("approved", "pending", "pending_review"):
            roles.append("courier")
    return roles


@transaction.atomic
def archive_registration(request, target, domain, *, reason, notes=""):
    """Archive one pending registration (driver/rider/courier) without
    touching the user's other roles or account activation."""
    if domain not in REGISTRATION_DOMAINS:
        raise LifecycleError("Unknown registration domain.", 400)
    _guard_target(request.user, target, domain)
    reason = _require_reason(reason)
    notes = (notes or "").strip()
    if active_registration_archive(target, domain):
        raise LifecycleError("This registration is already archived.", 409)
    current = _registration_status(target, domain)
    if current is None:
        raise LifecycleError("This account has no registration in that category.", 404)
    if current not in PENDING_REGISTRATION_STATUSES:
        raise LifecycleError(
            "Only pending registrations can be archived. Approved, suspended and rejected accounts are preserved.",
            409,
        )
    archive = RegistrationArchive.objects.create(
        user=target,
        domain=domain,
        previous_status=current,
        reason=reason,
        notes=notes,
        archived_by=request.user,
        snapshot=_registration_snapshot(target),
    )
    _set_registration_status(target, domain, ARCHIVED_STATUS)
    if domain == "courier":
        settings = _delivery_settings(target)
        if settings and settings.delivery_mode_enabled:
            settings.delivery_mode_enabled = False
            settings.save(update_fields=["delivery_mode_enabled"])
    AccountAuditEvent.objects.create(
        user=target,
        actor=request.user,
        domain=domain,
        action="registration_archived",
        reason=reason,
        notes=notes,
        previous_status=current,
        new_status=ARCHIVED_STATUS,
    )
    _audit(request, target, "archive_registration", reason, notes, current, ARCHIVED_STATUS, {"domain": domain})
    return serialize_registration_archive(archive)


@transaction.atomic
def restore_registration(request, archive, *, reason=""):
    """Restore an archived registration back to its pending status. Never
    grants approval — the registration returns to the pending queue."""
    domain = archive.domain
    target = archive.user
    _guard_target(request.user, target, domain)
    reason = (reason or "Registration restored to pending review.").strip()
    if archive.deleted_at is not None:
        raise LifecycleError("A permanently deleted registration cannot be restored.", 409)
    if archive.restored_at is not None:
        raise LifecycleError("This registration has already been restored.", 409)
    if _registration_status(target, domain) != ARCHIVED_STATUS:
        raise LifecycleError("The domain registration is not in archived state.", 409)
    archive.restored_at = timezone.now()
    archive.restored_by = request.user
    archive.restore_reason = reason
    archive.save(update_fields=["restored_at", "restored_by", "restore_reason"])
    _set_registration_status(target, domain, archive.previous_status)
    AccountAuditEvent.objects.create(
        user=target,
        actor=request.user,
        domain=domain,
        action="registration_restored",
        reason=reason,
        previous_status=ARCHIVED_STATUS,
        new_status=archive.previous_status,
    )
    _audit(request, target, "restore_registration", reason, "", ARCHIVED_STATUS, archive.previous_status, {"domain": domain})
    return serialize_registration_archive(archive)


@transaction.atomic
def permanently_delete_registration(request, archive, *, reason, password, confirmation):
    """Permanently delete an archived registration. CEO-only, strong
    authentication + typed confirmation, refuses when domain history must be
    retained. When the user retains other roles, only the registration is
    removed; a user with no remaining roles is deleted entirely."""
    if not is_ceo(request.user):
        raise LifecycleError("Permanent deletion requires CEO authorization.", 403)
    domain = archive.domain
    target = archive.user
    _guard_target(request.user, target, domain)
    reason = _require_reason(reason)
    _confirm_strong_auth(request.user, password)
    if str(confirmation or "").strip().upper() != "PERMANENTLY DELETE":
        raise LifecycleError("Type PERMANENTLY DELETE to confirm.")
    if archive.deleted_at is not None:
        raise LifecycleError("This registration has already been deleted.", 409)
    block = _registration_dependency_check(target, domain)
    if block:
        raise LifecycleError(block, 409, {"retained_records": True})

    AccountAuditEvent.objects.create(
        user=target,
        actor=request.user,
        domain=domain,
        action="registration_deleted",
        reason=reason,
        previous_status=ARCHIVED_STATUS,
        new_status="deleted",
    )
    archive.deleted_at = timezone.now()
    archive.deleted_by = request.user
    archive.save(update_fields=["deleted_at", "deleted_by"])

    if domain == "driver" and getattr(target, "driver_profile", None):
        target.driver_profile.delete()
    elif domain == "courier":
        settings = _delivery_settings(target)
        if settings and getattr(target, "driver_profile", None) is None:
            settings.delete()
        elif settings:
            settings.courier_status = ""
            settings.save(update_fields=["courier_status"])
    elif domain == "rider":
        if not _other_active_roles(target, domain):
            _audit(request, target, "permanent_delete", reason, "", "archived", "removed", {"domain": domain})
            user_id = target.id
            target.delete()
            return {"deleted": True, "user_id": user_id, "account_deleted": True}
        target.rider_status = ""
        target.save(update_fields=["rider_status"])

    _audit(request, target, "permanent_delete_registration", reason, "", ARCHIVED_STATUS, "deleted", {"domain": domain})
    return {"deleted": True, "user_id": target.id, "account_deleted": False}


@transaction.atomic
def archive_pending_registrations(request, domain, *, reason, notes="", user_ids=None):
    """Bulk archive: every pending registration in a domain (optionally a
    provided subset of user ids). Each row is guarded independently so one
    ineligible account never blocks the rest."""
    if domain not in REGISTRATION_DOMAINS:
        raise LifecycleError("Unknown registration domain.", 400)
    if not request.user.is_staff or not admin_can_access_domain(request.user, domain):
        raise LifecycleError("You are not authorized for this department.", 403)
    reason = _require_reason(reason)

    if domain == "driver":
        from taxi.drivers.models import DriverProfile

        targets = User.objects.filter(
            driver_profile__status__in=list(PENDING_REGISTRATION_STATUSES)
        ).select_related("driver_profile", "city")
    elif domain == "rider":
        targets = User.objects.filter(user_type="rider", rider_status="pending").select_related("city")
    else:
        targets = User.objects.filter(
            delivery_settings__courier_status__in=list(PENDING_REGISTRATION_STATUSES)
        ).select_related("city")
    if user_ids:
        targets = targets.filter(id__in=user_ids)

    results = {"archived": 0, "skipped": [], "errors": []}
    for target in targets:
        try:
            archive_registration(
                request, target, domain,
                reason=reason,
                notes=notes or "Bulk pending-registration cleanup.",
            )
            results["archived"] += 1
        except LifecycleError as exc:
            results["skipped"].append({"user_id": target.id, "email": target.email, "error": exc.message})
    return results


def list_registration_archives(domain, *, active_only=False, params=None):
    qs = RegistrationArchive.objects.filter(domain=domain).select_related(
        "user", "user__city", "archived_by", "restored_by", "deleted_by"
    )
    if active_only:
        qs = qs.filter(restored_at__isnull=True, deleted_at__isnull=True)
    p = params or {}
    search = (p.get("search") or "").strip()
    if search:
        qs = qs.filter(
            Q(snapshot__name__icontains=search)
            | Q(snapshot__email__icontains=search)
            | Q(snapshot__phone_number__icontains=search)
            | Q(user__email__icontains=search)
            | Q(user__first_name__icontains=search)
            | Q(user__last_name__icontains=search)
            | Q(user__phone_number__icontains=search)
        )
    city = (p.get("city") or "").strip()
    if city:
        qs = qs.filter(Q(snapshot__city__icontains=city) | Q(user__city__name__icontains=city))
    reason = (p.get("reason") or "").strip()
    if reason:
        qs = qs.filter(reason__icontains=reason)
    administrator = (p.get("administrator") or "").strip()
    if administrator:
        qs = qs.filter(
            Q(archived_by__email__icontains=administrator)
            | Q(archived_by__first_name__icontains=administrator)
            | Q(archived_by__last_name__icontains=administrator)
        )
    previous_status = (p.get("previous_status") or "").strip()
    if previous_status:
        qs = qs.filter(previous_status=previous_status)
    if (p.get("archived_from") or "").strip():
        qs = qs.filter(archived_at__date__gte=p["archived_from"].strip())
    if (p.get("archived_to") or "").strip():
        qs = qs.filter(archived_at__date__lte=p["archived_to"].strip())
    state = (p.get("state") or "").strip()
    if state == "restored":
        qs = qs.filter(restored_at__isnull=False)
    elif state == "deleted":
        qs = qs.filter(deleted_at__isnull=False)
    return qs
