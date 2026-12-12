"""YALA Ambassador Program.

Points and MRU rewards are company-funded promotional expenses. They are
never taken from driver or courier earnings, and they never expire.
"""

import secrets
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Sum
from django.utils import timezone

from ambassadors.models import (
    LEVELS,
    AmbassadorAudit,
    AmbassadorBalance,
    AmbassadorIdentity,
    AmbassadorLedger,
    AmbassadorReferral,
    AmbassadorReward,
    AmbassadorWithdrawal,
    ProgramSettings,
)

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
LINK_BASE = "https://yalataxi.live/register"


class AmbassadorError(Exception):
    def __init__(self, message, code="invalid"):
        super().__init__(message)
        self.code = code


def mru(value):
    return f"{Decimal(value or 0).quantize(Decimal('0.01')):.2f}"


def get_settings():
    settings_row, _ = ProgramSettings.objects.get_or_create(pk=1)
    return settings_row


def points_for(settings_row, category):
    return {
        "driver": settings_row.driver_points,
        "rider": settings_row.rider_points,
        "courier": settings_row.courier_points,
    }[category]


def reward_for(settings_row, category):
    return {
        "driver": settings_row.driver_reward_mru,
        "rider": settings_row.rider_reward_mru,
        "courier": settings_row.courier_reward_mru,
    }[category]


def acquisition_cost(settings_row, category):
    points = points_for(settings_row, category)
    reward = Decimal(reward_for(settings_row, category))
    threshold = Decimal(settings_row.point_threshold)
    if points <= 0:
        return Decimal("0")
    return (reward * Decimal(points) / threshold).quantize(Decimal("0.01"))


def achievement_level(lifetime_points):
    name = ""
    for minimum, label in LEVELS:
        if lifetime_points >= minimum:
            name = label
    return name


def ensure_identity(user):
    identity = getattr(user, "ambassador_identity", None)
    if identity:
        return identity
    existing = AmbassadorIdentity.objects.filter(user=user).first()
    if existing:
        return existing
    from referrals.models import DriverReferralCode, RiderReferralCode

    for _ in range(12):
        code = "".join(secrets.choice(ALPHABET) for _ in range(8))
        if AmbassadorIdentity.objects.filter(code=code).exists():
            continue
        if RiderReferralCode.objects.filter(code__iexact=code).exists():
            continue
        if DriverReferralCode.objects.filter(code__iexact=code).exists():
            continue
        return AmbassadorIdentity.objects.create(user=user, code=code)
    raise AmbassadorError("Could not allocate a referral code.", code="code")


def referral_link(code, app):
    app = app if app in {"rider", "driver", "delivery"} else "rider"
    return f"{LINK_BASE}?ref={code}&app={app}"


def category_from_app(app_type, user_type):
    app_type = (app_type or "").lower()
    if app_type == "delivery":
        return "courier"
    if app_type == "driver" or user_type == "driver":
        return "driver"
    return "rider"


def _city_name(user):
    city = getattr(user, "city", None)
    return getattr(city, "name", "") or ""


def _audit(action, payload, actor=None):
    AmbassadorAudit.objects.create(actor=actor, action=action, payload=payload)


@transaction.atomic
def attribute_referral(referee, code, *, app_type="", device_id=""):
    """Attach one referrer to a new user. Registration itself awards nothing."""
    settings_row = get_settings()
    ensure_identity(referee)
    if not settings_row.enabled:
        raise AmbassadorError("The Ambassador Program is not accepting new referrals.", code="disabled")
    code = (code or "").strip().upper()
    if not code:
        return None
    if AmbassadorReferral.objects.filter(referee=referee).exists():
        raise AmbassadorError("This account already has a referrer.", code="already_referred")
    identity = AmbassadorIdentity.objects.select_for_update().filter(code=code).first()
    if not identity:
        raise AmbassadorError("Referral code was not found.", code="unknown_code")
    referrer = identity.user
    if referrer.id == referee.id:
        raise AmbassadorError("You cannot use your own referral code.", code="self")
    same_phone = referee.phone_number and referrer.phone_number and referee.phone_number == referrer.phone_number
    same_nid = (
        referee.national_id_number
        and referrer.national_id_number
        and referee.national_id_number.lower() == referrer.national_id_number.lower()
    )
    if same_phone or same_nid or (referee.email and referee.email.lower() == referrer.email.lower()):
        raise AmbassadorError("Self-referrals are not allowed.", code="self")

    category = category_from_app(app_type, referee.user_type)
    suspicious = False
    reason = ""
    if device_id and AmbassadorReferral.objects.filter(device_id=device_id).exclude(referee=referee).exists():
        suspicious = True
        reason = "Device already used for another referral."

    referral = AmbassadorReferral.objects.create(
        referrer=referrer,
        referee=referee,
        category=category,
        city=_city_name(referee),
        device_id=(device_id or "")[:128],
        status="flagged" if suspicious else "pending",
        suspicious=suspicious,
        suspicious_reason=reason,
    )
    _audit("referral_attributed", {"referral": referral.id, "category": category, "suspicious": suspicious})
    return referral


def _paid_ride_as_rider(user):
    from payments.models import Payment
    from taxi.rides.models import Ride

    ride_ids = list(
        Ride.objects.filter(rider=user, status="completed").values_list("id", flat=True)[:20]
    )
    if not ride_ids:
        return None
    payment = Payment.objects.filter(ride_id__in=ride_ids, status="paid").order_by("id").first()
    return f"ride:{payment.ride_id}" if payment else None


def _paid_ride_as_driver(user):
    from payments.models import Payment
    from taxi.rides.models import Ride

    profile = getattr(user, "driver_profile", None)
    if not profile or profile.status != "approved":
        return None
    plate = (getattr(profile, "vehicle_plate", "") or getattr(profile, "plate_number", "") or "")
    if not plate or plate.startswith("TEMP"):
        return None
    ride_ids = list(
        Ride.objects.filter(driver=user, status="completed").values_list("id", flat=True)[:20]
    )
    if not ride_ids:
        return None
    payment = Payment.objects.filter(ride_id__in=ride_ids, status="paid").order_by("id").first()
    return f"ride:{payment.ride_id}" if payment else None


def _paid_delivery(user):
    from deliveries.models import Delivery, DriverDeliverySettings

    settings_row = DriverDeliverySettings.objects.filter(driver=user).first()
    if not settings_row or settings_row.courier_status != "approved":
        return None
    delivery = (
        Delivery.objects.filter(driver=user, status="delivered", payment_status="paid")
        .order_by("id")
        .first()
    )
    return f"delivery:{delivery.id}" if delivery else None


def _rider_verified(user):
    return bool(user.phone_verified_at or user.email_verified or user.rider_status == "approved")


def qualifying_source(user, category):
    if category == "rider":
        if not _rider_verified(user):
            return None
        return _paid_ride_as_rider(user)
    if category == "driver":
        return _paid_ride_as_driver(user)
    if category == "courier":
        return _paid_delivery(user)
    return None


def _balance_locked(user, category):
    balance, _ = AmbassadorBalance.objects.select_for_update().get_or_create(
        user=user, category=category
    )
    return balance


def _convert_ready_rewards(user, category, settings_row):
    balance = _balance_locked(user, category)
    threshold = settings_row.point_threshold
    amount = Decimal(reward_for(settings_row, category))
    created = []
    while balance.points_available >= threshold:
        key = f"reward:{user.id}:{category}:{balance.points_lifetime}:{balance.points_available}"
        if AmbassadorReward.objects.filter(idempotency_key=key).exists():
            break
        balance.points_available -= threshold
        balance.rewards_available_mru += amount
        balance.rewards_lifetime_mru += amount
        balance.save(update_fields=["points_available", "rewards_available_mru", "rewards_lifetime_mru"])
        reward = AmbassadorReward.objects.create(
            user=user,
            category=category,
            points_redeemed=threshold,
            amount_mru=amount,
            idempotency_key=key,
        )
        AmbassadorLedger.objects.create(
            user=user,
            category=category,
            kind="redeem",
            points=-threshold,
            note=f"Converted {threshold} points to {amount} MRU",
            idempotency_key=f"ledger:{key}",
        )
        created.append(reward)
        _audit("reward_converted", {"user": user.id, "category": category, "amount": str(amount)})
    return created


@transaction.atomic
def try_validate_user(user):
    from ambassadors.coexistence import legacy_reward_already_issued, lock_user

    lock_user(user)
    referral = (
        AmbassadorReferral.objects.select_for_update()
        .filter(referee=user)
        .first()
    )
    if not referral or referral.suspicious:
        return None
    if referral.status == "validated":
        return referral
    if referral.status not in ("pending", "flagged"):
        return None
    if legacy_reward_already_issued(user):
        referral.suspicious = True
        referral.status = "flagged"
        referral.suspicious_reason = (
            "The earlier referral-credit program already rewarded this account. "
            "Ambassador points were not issued."
        )
        referral.save(update_fields=["suspicious", "status", "suspicious_reason"])
        _audit("legacy_duplicate_blocked", {"referral": referral.id, "referee": user.id})
        return referral
    source = qualifying_source(user, referral.category)
    if not source:
        return None
    if AmbassadorReferral.objects.filter(qualifying_source=source).exclude(id=referral.id).exists():
        return None
    settings_row = get_settings()
    points = points_for(settings_row, referral.category)
    earn_key = f"earn:{referral.id}"
    if AmbassadorLedger.objects.filter(idempotency_key=earn_key).exists():
        return referral
    balance = _balance_locked(referral.referrer, referral.category)
    balance.points_available += points
    balance.points_lifetime += points
    balance.save(update_fields=["points_available", "points_lifetime"])
    AmbassadorLedger.objects.create(
        user=referral.referrer,
        category=referral.category,
        kind="earn",
        points=points,
        referral=referral,
        idempotency_key=earn_key,
        note=source,
    )
    referral.status = "validated"
    referral.points_awarded = points
    referral.qualifying_source = source
    referral.validated_at = timezone.now()
    referral.save(update_fields=["status", "points_awarded", "qualifying_source", "validated_at"])
    _audit("referral_validated", {"referral": referral.id, "source": source, "points": points})
    _convert_ready_rewards(referral.referrer, referral.category, settings_row)
    return referral


@transaction.atomic
def reverse_source(source):
    """Auditable correction when a qualifying paid service is refunded."""
    referral = (
        AmbassadorReferral.objects.select_for_update()
        .filter(qualifying_source=source, status="validated")
        .first()
    )
    if not referral:
        return None
    settings_row = get_settings()
    balance = _balance_locked(referral.referrer, referral.category)
    points = referral.points_awarded
    key = f"reverse:{referral.id}"
    if AmbassadorLedger.objects.filter(idempotency_key=key).exists():
        return referral
    if balance.points_available >= points:
        balance.points_available -= points
        balance.points_lifetime = max(0, balance.points_lifetime - points)
        balance.save(update_fields=["points_available", "points_lifetime"])
        AmbassadorLedger.objects.create(
            user=referral.referrer,
            category=referral.category,
            kind="reversal",
            points=-points,
            referral=referral,
            idempotency_key=key,
            note=f"Refund of {source}",
        )
        referral.status = "reversed"
    else:
        referral.status = "flagged"
        referral.suspicious = True
        referral.suspicious_reason = (
            "Qualifying payment was refunded after points were converted. "
            "CEO review required. Balances were not silently reduced."
        )
        _audit(
            "reversal_needs_review",
            {"referral": referral.id, "source": source, "available": balance.points_available},
        )
    referral.save(update_fields=["status", "suspicious", "suspicious_reason"])
    return referral


@transaction.atomic
def request_withdrawal(user, method, destination, amount, idempotency_key):
    if method not in {"bankily", "masrvi", "sedad"}:
        raise AmbassadorError("Choose Bankily, Masrvi, or Sedad.", code="method")
    if not destination or not str(destination).strip():
        raise AmbassadorError("A payment account is required.", code="destination")
    amount = Decimal(amount).quantize(Decimal("0.01"))
    if amount <= 0:
        raise AmbassadorError("Amount must be greater than zero.", code="amount")
    existing = AmbassadorWithdrawal.objects.filter(idempotency_key=idempotency_key).first()
    if existing:
        return existing
    balances = list(
        AmbassadorBalance.objects.select_for_update().filter(user=user).order_by("category")
    )
    available = sum((row.rewards_available_mru for row in balances), Decimal("0"))
    if amount > available:
        raise AmbassadorError("Amount exceeds available Ambassador rewards.", code="insufficient")
    remaining = amount
    allocation = {}
    for row in balances:
        if remaining <= 0:
            break
        take = min(row.rewards_available_mru, remaining)
        if take <= 0:
            continue
        row.rewards_available_mru -= take
        row.save(update_fields=["rewards_available_mru"])
        allocation[row.category] = mru(take)
        remaining -= take
    withdrawal = AmbassadorWithdrawal.objects.create(
        user=user,
        method=method,
        amount_mru=amount,
        destination=str(destination).strip()[:64],
        idempotency_key=idempotency_key,
        status="pending",
        allocation=allocation,
    )
    _audit(
        "withdrawal_requested",
        {"user": user.id, "amount": str(amount), "method": method, "withdrawal": withdrawal.id},
        actor=user,
    )
    return withdrawal


def dashboard(user):
    identity = ensure_identity(user)
    settings_row = get_settings()
    balances = {row.category: row for row in AmbassadorBalance.objects.filter(user=user)}
    referrals = AmbassadorReferral.objects.filter(referrer=user)
    counts = {row["status"]: row["n"] for row in referrals.values("status").annotate(n=Count("id"))}
    lifetime = sum(row.points_lifetime for row in balances.values())
    categories = {}
    for category in ("driver", "rider", "courier"):
        row = balances.get(category)
        available_points = row.points_available if row else 0
        categories[category] = {
            "points_available": available_points,
            "points_lifetime": row.points_lifetime if row else 0,
            "rewards_available_mru": mru(row.rewards_available_mru if row else 0),
            "rewards_lifetime_mru": mru(row.rewards_lifetime_mru if row else 0),
            "points_per_referral": points_for(settings_row, category),
            "reward_mru": mru(reward_for(settings_row, category)),
            "point_threshold": settings_row.point_threshold,
            "progress_points": available_points % settings_row.point_threshold,
            "points_to_next_reward": settings_row.point_threshold - (available_points % settings_row.point_threshold)
            if available_points % settings_row.point_threshold
            else (0 if available_points else settings_row.point_threshold),
        }
    withdrawals = [
        {
            "id": item.id,
            "method": item.method,
            "amount_mru": str(item.amount_mru),
            "status": item.status,
            "created_at": item.created_at.isoformat(),
        }
        for item in AmbassadorWithdrawal.objects.filter(user=user).order_by("-id")[:20]
    ]
    return {
        "program": "YALA AMBASSADOR PROGRAM",
        "enabled": settings_row.enabled,
        "code": identity.code,
        "links": {
            "rider": referral_link(identity.code, "rider"),
            "driver": referral_link(identity.code, "driver"),
            "delivery": referral_link(identity.code, "delivery"),
        },
        "level": achievement_level(lifetime),
        "lifetime_points": lifetime,
        "counts": {
            "total": referrals.count(),
            "pending": counts.get("pending", 0) + counts.get("flagged", 0),
            "validated": counts.get("validated", 0),
            "rejected": counts.get("rejected", 0) + counts.get("reversed", 0),
        },
        "categories": categories,
        "rewards_available_mru": mru(sum((Decimal(item["rewards_available_mru"]) for item in categories.values()), Decimal("0"))),
        "rewards_lifetime_mru": mru(sum((Decimal(item["rewards_lifetime_mru"]) for item in categories.values()), Decimal("0"))),
        "withdrawals": withdrawals,
        "currency": "MRU",
    }


def _referred_financials(referrals):
    """Revenue and commission produced by validated referees. Rates are unchanged."""
    from deliveries.models import Delivery
    from taxi.rides.models import Ride

    empty = {"revenue_mru": Decimal("0"), "commission_mru": Decimal("0")}
    result = {category: dict(empty) for category in ("driver", "rider", "courier")}
    validated = referrals.filter(status="validated")
    rider_ids = list(validated.filter(category="rider").values_list("referee_id", flat=True))
    driver_ids = list(validated.filter(category="driver").values_list("referee_id", flat=True))
    courier_ids = list(validated.filter(category="courier").values_list("referee_id", flat=True))
    completed = Ride.objects.filter(status="completed")
    if rider_ids:
        row = completed.filter(rider_id__in=rider_ids).aggregate(revenue=Sum("fare"), commission=Sum("app_fee"))
        result["rider"]["revenue_mru"] = row["revenue"] or Decimal("0")
        result["rider"]["commission_mru"] = row["commission"] or Decimal("0")
    if driver_ids:
        row = completed.filter(driver_id__in=driver_ids).aggregate(revenue=Sum("fare"), commission=Sum("app_fee"))
        result["driver"]["revenue_mru"] = row["revenue"] or Decimal("0")
        result["driver"]["commission_mru"] = row["commission"] or Decimal("0")
    if courier_ids:
        row = Delivery.objects.filter(
            driver_id__in=courier_ids, status="delivered", payment_status="paid"
        ).aggregate(
            earning=Sum("driver_earning"),
            commission=Sum("platform_commission"),
        )
        result["courier"]["revenue_mru"] = (row["earning"] or Decimal("0")) + (row["commission"] or Decimal("0"))
        result["courier"]["commission_mru"] = row["commission"] or Decimal("0")
    return result


def admin_summary():
    settings_row = get_settings()
    referrals = AmbassadorReferral.objects.all()
    month = timezone.now().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    rewards = AmbassadorReward.objects.all()
    withdrawals = AmbassadorWithdrawal.objects.all()
    financials = _referred_financials(referrals)
    by_category = []
    for category in ("driver", "rider", "courier"):
        validated = referrals.filter(category=category, status="validated").count()
        cost = acquisition_cost(settings_row, category) * validated
        reward_total = rewards.filter(category=category).aggregate(total=Sum("amount_mru"))["total"] or Decimal("0")
        revenue = financials[category]["revenue_mru"]
        commission = financials[category]["commission_mru"]
        by_category.append({
            "category": category,
            "validated": validated,
            "pending": referrals.filter(category=category, status__in=["pending", "flagged"]).count(),
            "acquisition_cost_mru": mru(cost),
            "rewards_issued_mru": mru(reward_total),
            "referred_revenue_mru": mru(revenue),
            "commission_revenue_mru": mru(commission),
            "profit_after_rewards_mru": mru(commission - reward_total),
        })
    from cities.operating_catalog import APPROVED_OPERATING_CITIES, operating_key

    def _blank_city(name):
        return {
            "city": name,
            "validated": 0,
            "pending": 0,
            "referred_drivers": 0,
            "referred_riders": 0,
            "referred_couriers": 0,
            "points_earned": 0,
        }

    by_city = [_blank_city(spec["name"]) for spec in APPROVED_OPERATING_CITIES]
    by_key = {
        operating_key(spec["name"]): row
        for spec, row in zip(APPROVED_OPERATING_CITIES, by_city)
    }
    extras = []
    referral_cities = (
        referrals.order_by("city")
        .values_list("city", flat=True)
        .distinct()
        .exclude(city__isnull=True)
        .exclude(city="")
    )
    for name in referral_cities:
        rows = referrals.filter(city=name)
        validated_rows = rows.filter(status="validated")
        payload = {
            "validated": validated_rows.count(),
            "pending": rows.filter(status__in=["pending", "flagged"]).count(),
            "referred_drivers": rows.filter(category="driver").count(),
            "referred_riders": rows.filter(category="rider").count(),
            "referred_couriers": rows.filter(category="courier").count(),
            "points_earned": validated_rows.aggregate(total=Sum("points_awarded"))["total"] or 0,
        }
        target = by_key.get(operating_key(name))
        if target is None:
            extras.append({"city": name, **payload})
            continue
        for field, value in payload.items():
            target[field] += value
    by_city.extend(extras)
    issued = rewards.aggregate(total=Sum("amount_mru"))["total"] or Decimal("0")
    withdrawn = withdrawals.filter(status="paid").aggregate(total=Sum("amount_mru"))["total"] or Decimal("0")
    reserved = withdrawals.filter(status__in=AmbassadorWithdrawal.OPEN_STATUSES).aggregate(total=Sum("amount_mru"))["total"] or Decimal("0")
    available = AmbassadorBalance.objects.aggregate(total=Sum("rewards_available_mru"))["total"] or Decimal("0")
    outstanding = available + reserved
    month_issued = rewards.filter(created_at__gte=month).aggregate(total=Sum("amount_mru"))["total"] or Decimal("0")
    alert = bool(
        settings_row.monthly_budget_alert_mru is not None
        and month_issued >= settings_row.monthly_budget_alert_mru
    )
    identities = AmbassadorIdentity.objects.count()
    active = referrals.filter(status="validated").values("referrer").distinct().count()
    return {
        "enabled": settings_row.enabled,
        "ambassadors": identities,
        "active_ambassadors": active,
        "pending": referrals.filter(status__in=["pending", "flagged"]).count(),
        "validated": referrals.filter(status="validated").count(),
        "rejected": referrals.filter(status__in=["rejected", "reversed"]).count(),
        "suspicious": referrals.filter(suspicious=True).count(),
        "rewards_issued_mru": mru(issued),
        "withdrawn_mru": mru(withdrawn),
        "reserved_withdrawals_mru": mru(reserved),
        "available_rewards_mru": mru(available),
        "failed_withdrawals_mru": mru(
            withdrawals.filter(status="failed").aggregate(total=Sum("amount_mru"))["total"] or 0
        ),
        "outstanding_liability_mru": mru(outstanding),
        "withdrawals_by_status": {
            status: withdrawals.filter(status=status).count()
            for status, _label in AmbassadorWithdrawal.STATUSES
        },
        "month_rewards_mru": mru(month_issued),
        "budget_alert": alert,
        "by_category": by_category,
        "by_city": by_city,
        "currency": "MRU",
        "levels": {
            label: AmbassadorBalance.objects.values("user").annotate(total=Sum("points_lifetime")).filter(total__gte=minimum).count()
            for minimum, label in LEVELS
        },
    }


def _restore_allocation(user, allocation):
    for category, raw_amount in (allocation or {}).items():
        amount = Decimal(str(raw_amount))
        if amount <= 0:
            continue
        balance = _balance_locked(user, category)
        balance.rewards_available_mru += amount
        balance.save(update_fields=["rewards_available_mru"])


def _locked_withdrawal(withdrawal_id):
    withdrawal = (
        AmbassadorWithdrawal.objects.select_for_update()
        .select_related("user")
        .filter(pk=withdrawal_id)
        .first()
    )
    if not withdrawal:
        raise AmbassadorError("Withdrawal was not found.", code="missing")
    return withdrawal


@transaction.atomic
def review_referral(actor, referral_id, action, reason):
    """Clear, approve, or reject a flagged referral. Approval cannot pay twice."""
    reason = str(reason or "").strip()
    if action not in {"clear", "approve", "reject"}:
        raise AmbassadorError("Choose clear, approve, or reject.", code="action")
    if not reason:
        raise AmbassadorError("A reason is required.", code="reason")
    referral = (
        AmbassadorReferral.objects.select_for_update()
        .select_related("referee")
        .filter(pk=referral_id)
        .first()
    )
    if not referral:
        raise AmbassadorError("Referral was not found.", code="missing")
    if referral.status == "validated":
        raise AmbassadorError("This referral was already validated.", code="already_paid")
    if action == "reject":
        if referral.status not in {"pending", "flagged"}:
            raise AmbassadorError("This referral can no longer be rejected.", code="status")
        referral.status = "rejected"
        referral.suspicious_reason = reason[:255]
        referral.save(update_fields=["status", "suspicious_reason"])
        _audit("referral_rejected", {"referral": referral.id, "reason": reason}, actor=actor)
        return referral
    referral.suspicious = False
    referral.status = "pending"
    referral.suspicious_reason = reason[:255]
    referral.save(update_fields=["suspicious", "status", "suspicious_reason"])
    _audit(
        "referral_cleared" if action == "clear" else "referral_approved",
        {"referral": referral.id, "reason": reason},
        actor=actor,
    )
    if action == "clear":
        return referral
    validated = try_validate_user(referral.referee)
    return validated or referral


@transaction.atomic
def approve_withdrawal(actor, withdrawal_id, reason=""):
    withdrawal = _locked_withdrawal(withdrawal_id)
    if withdrawal.status != "pending":
        raise AmbassadorError("Only a pending withdrawal can be approved.", code="status")
    withdrawal.status = "approved"
    withdrawal.reviewed_by = actor
    withdrawal.reviewed_at = timezone.now()
    withdrawal.save(update_fields=["status", "reviewed_by", "reviewed_at"])
    _audit("withdrawal_approved", {"withdrawal": withdrawal.id, "reason": reason}, actor=actor)
    return withdrawal


@transaction.atomic
def reject_withdrawal(actor, withdrawal_id, reason):
    reason = str(reason or "").strip()
    if not reason:
        raise AmbassadorError("A reason is required.", code="reason")
    withdrawal = _locked_withdrawal(withdrawal_id)
    if withdrawal.status not in {"pending", "approved"}:
        raise AmbassadorError("This withdrawal can no longer be rejected.", code="status")
    _restore_allocation(withdrawal.user, withdrawal.allocation)
    withdrawal.status = "rejected"
    withdrawal.failure_reason = reason[:255]
    withdrawal.reviewed_by = actor
    withdrawal.reviewed_at = timezone.now()
    withdrawal.save(update_fields=["status", "failure_reason", "reviewed_by", "reviewed_at"])
    _audit("withdrawal_rejected", {"withdrawal": withdrawal.id, "reason": reason}, actor=actor)
    return withdrawal


@transaction.atomic
def process_withdrawal(actor, withdrawal_id):
    """Hand an approved withdrawal to the existing provider adapter.

    Live money movement stays behind PAYMENTS_LIVE_MODE. Tests and normal
    operation record a processing reference and do not call a live payout.
    A mock or unverified provider result can never mark the withdrawal paid.
    """
    from django.conf import settings as django_settings

    from payments.providers.registry import get_provider

    withdrawal = _locked_withdrawal(withdrawal_id)
    if withdrawal.status == "processing":
        return withdrawal
    if withdrawal.status != "approved":
        raise AmbassadorError("Approve the withdrawal before processing it.", code="status")
    provider = get_provider(withdrawal.method)
    reference = f"AMB-{withdrawal.id}"
    if not provider.capabilities.payouts:
        withdrawal.status = "processing"
        withdrawal.provider_reference = reference
        withdrawal.provider_mode = "manual"
        withdrawal.failure_reason = (
            "This provider has no payout API. Record the bank result manually. No payment was sent."
        )
        withdrawal.save(update_fields=["status", "provider_reference", "provider_mode", "failure_reason"])
        _audit(
            "withdrawal_manual_processing",
            {"withdrawal": withdrawal.id, "method": withdrawal.method, "reference": reference},
            actor=actor,
        )
        return withdrawal
    live = bool(getattr(django_settings, "PAYMENTS_LIVE_MODE", False))
    if not live or provider.is_mock or not provider.is_configured():
        withdrawal.status = "processing"
        withdrawal.provider_reference = reference
        withdrawal.provider_mode = "dry-run"
        withdrawal.save(update_fields=["status", "provider_reference", "provider_mode"])
        _audit(
            "withdrawal_processing_dry_run",
            {"withdrawal": withdrawal.id, "reference": reference, "method": withdrawal.method},
            actor=actor,
        )
        return withdrawal
    result = provider.create_payout(
        amount=withdrawal.amount_mru,
        currency="MRU",
        reference=reference,
        destination={"account": withdrawal.destination},
    )
    withdrawal.provider_reference = result.reference or reference
    withdrawal.provider_mode = result.mode
    # Only a verified live settlement can mark the withdrawal paid.
    # Mock, sandbox, dry-run and unverified successes stay processing.
    verified_live = (
        result.status == "succeeded"
        and result.verified is True
        and result.mode == "live"
        and not result.is_mock
    )
    if verified_live:
        withdrawal.status = "paid"
        withdrawal.transaction_reference = result.reference
    else:
        withdrawal.status = "processing"
    withdrawal.save(update_fields=["status", "provider_reference", "provider_mode", "transaction_reference"])
    _audit(
        "withdrawal_provider_called",
        {
            "withdrawal": withdrawal.id,
            "reference": withdrawal.provider_reference,
            "settled": result.is_settled,
            "mode": result.mode,
        },
        actor=actor,
    )
    return withdrawal


@transaction.atomic
def record_withdrawal_result(actor, withdrawal_id, outcome, transaction_reference, reason=""):
    """Administrative reconciliation. Does not contact a payment provider."""
    outcome = str(outcome or "").strip().lower()
    if outcome not in {"paid", "failed"}:
        raise AmbassadorError("Record the result as paid or failed.", code="outcome")
    reference = str(transaction_reference or "").strip()
    withdrawal = _locked_withdrawal(withdrawal_id)
    if withdrawal.status == outcome and withdrawal.transaction_reference == reference:
        return withdrawal
    if withdrawal.status == "paid":
        raise AmbassadorError("This withdrawal is already paid.", code="already_paid")
    if withdrawal.status != "processing":
        raise AmbassadorError("Only a processing withdrawal can be reconciled.", code="status")
    if outcome == "paid":
        normalized = reference.upper()
        internal = ("AMB-", "MOCK-", "DRY", "SIMULATED", "SANDBOX")
        if (
            len(reference) < 4
            or normalized.startswith(internal)
            or reference == withdrawal.provider_reference
        ):
            raise AmbassadorError(
                "A verified external payment reference is required.",
                code="reference",
            )
        if (
            AmbassadorWithdrawal.objects.filter(transaction_reference=reference)
            .exclude(pk=withdrawal.pk)
            .exists()
        ):
            raise AmbassadorError("That transaction reference is already used.", code="duplicate_reference")
        withdrawal.status = "paid"
        withdrawal.transaction_reference = reference[:80]
        withdrawal.failure_reason = ""
    else:
        _restore_allocation(withdrawal.user, withdrawal.allocation)
        withdrawal.status = "failed"
        withdrawal.failure_reason = (reason or "Provider payout failed.")[:255]
        withdrawal.transaction_reference = reference[:80]
    withdrawal.reviewed_by = actor
    withdrawal.reviewed_at = timezone.now()
    withdrawal.save(update_fields=[
        "status", "transaction_reference", "failure_reason", "reviewed_by", "reviewed_at"
    ])
    _audit(
        f"withdrawal_{outcome}",
        {"withdrawal": withdrawal.id, "reference": reference, "reason": reason},
        actor=actor,
    )
    return withdrawal
