"""City operations overview for the 13 approved Mauritanian cities.

Figures come from existing account, ride, delivery and ambassador rows.
The official city list is the operating catalog. This module does not create
city records and does not assign a city to an account that does not have one.
"""

from __future__ import annotations

from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db.models import Q, Sum

from cities.models import City
from cities.operating_catalog import operating_key, select_operational_cities

TWO = Decimal("0.01")
VEHICLE_METHODS = ("walking", "bicycle", "motorcycle", "car")
TEST_EMAIL = Q(email__iendswith="@yala.test") | Q(email__iendswith="@example.com")


def mru(value) -> str:
    amount = value if isinstance(value, Decimal) else Decimal(str(value or 0))
    return str(amount.quantize(TWO))


def is_test_email(email: str) -> bool:
    text = (email or "").strip().lower()
    return text.endswith("@yala.test") or text.endswith("@example.com")


def assigned_operating_keys(user) -> set[str] | None:
    """None means every city. A set is the only cities this admin may see."""
    from operations.executive_permissions import user_in_groups
    from operations.multi_city_permissions import has_national_access

    if not user or not getattr(user, "is_authenticated", False):
        return set()
    if has_national_access(user) or user_in_groups(user, {"CEO", "Super Admin"}):
        return None

    keys: set[str] = set()
    home = getattr(getattr(user, "city", None), "name", "")
    home_key = operating_key(home)
    if home_key:
        keys.add(home_key)

    from operations.models import OpsCityProfile

    managed = OpsCityProfile.objects.filter(
        Q(operations_manager=user) | Q(finance_manager=user) | Q(support_manager=user)
    ).select_related("city")
    for profile in managed:
        key = operating_key(getattr(profile.city, "name", ""))
        if key:
            keys.add(key)
    return keys


def can_access_operating_city(user, city) -> bool:
    allowed = assigned_operating_keys(user)
    if allowed is None:
        return True
    return operating_key(getattr(city, "name", "")) in allowed


def _selected_cities():
    return select_operational_cities(City.objects.select_related("region"))


def _users(include_test: bool):
    User = get_user_model()
    qs = User.objects.all()
    if not include_test:
        qs = qs.exclude(TEST_EMAIL)
    return qs


def _bucket(city_ids, users, include_test: bool) -> dict:
    from deliveries.models import Delivery, DriverDeliverySettings
    from taxi.drivers.models import DriverProfile
    from taxi.rides.models import Ride

    driver_users = users.filter(city_id__in=city_ids, user_type="driver")
    courier_ids = set(
        DriverDeliverySettings.objects.filter(driver_id__in=driver_users.values("id")).values_list(
            "driver_id", flat=True
        )
    )
    taxi_users = driver_users.exclude(pk__in=courier_ids)
    taxi_profiles = DriverProfile.objects.filter(user__in=taxi_users)
    courier_profiles = DriverProfile.objects.filter(user_id__in=courier_ids)
    courier_settings = DriverDeliverySettings.objects.filter(driver_id__in=courier_ids)

    riders = users.filter(city_id__in=city_ids, user_type="rider")
    rides = Ride.objects.filter(Q(rider__in=riders) | Q(driver__in=taxi_users))
    if not include_test:
        rides = rides.exclude(Q(rider__email__iendswith="@yala.test") | Q(rider__email__iendswith="@example.com"))
    completed_rides = rides.filter(status="completed")
    ride_rows = list(completed_rides.values_list("id", "fare", "app_fee"))
    ride_amounts = {
        ride_id: (fare or Decimal("0"), fee or Decimal("0"))
        for ride_id, fare, fee in ride_rows
    }
    fare = sum((amounts[0] for amounts in ride_amounts.values()), Decimal("0"))
    fee = sum((amounts[1] for amounts in ride_amounts.values()), Decimal("0"))

    deliveries = Delivery.objects.filter(driver_id__in=courier_ids)
    if not include_test:
        deliveries = deliveries.exclude(
            Q(customer__email__iendswith="@yala.test") | Q(customer__email__iendswith="@example.com")
        )
    delivered = deliveries.filter(status="delivered")
    delivery_rows = list(delivered.values_list("id", "fare", "driver_earning", "platform_commission"))
    delivery_amounts = {
        delivery_id: (fare or Decimal("0"), courier or Decimal("0"), platform or Decimal("0"))
        for delivery_id, fare, courier, platform in delivery_rows
    }
    delivery_money = {
        "fare": sum((amounts[0] for amounts in delivery_amounts.values()), Decimal("0")),
        "courier": sum((amounts[1] for amounts in delivery_amounts.values()), Decimal("0")),
        "platform": sum((amounts[2] for amounts in delivery_amounts.values()), Decimal("0")),
    }

    methods = {key: courier_settings.filter(delivery_vehicle_type=key).count() for key in VEHICLE_METHODS}
    historical_other = courier_settings.exclude(delivery_vehicle_type__in=VEHICLE_METHODS).count()

    return {
        "drivers": {
            "total": taxi_users.count(),
            "approved": taxi_profiles.filter(status="approved").count(),
            "pending": taxi_profiles.filter(status__in=["pending", "pending_review"]).count(),
            "rejected": taxi_profiles.filter(status="rejected").count(),
            "suspended": taxi_users.filter(is_active=False).count(),
            "online": taxi_profiles.filter(status="approved", is_available=True, user__is_active=True).count(),
            "offline": taxi_profiles.filter(status="approved", user__is_active=True).exclude(is_available=True).count(),
            "completed_rides": completed_rides.count(),
            "earnings_mru": mru(fare - fee),
            "commission_mru": mru(fee),
        },
        "riders": {
            "total": riders.count(),
            "verified": riders.exclude(phone_verified_at__isnull=True).count(),
            "pending": riders.filter(phone_verified_at__isnull=True, is_active=True).count(),
            "active": riders.filter(is_active=True).count(),
            "suspended": riders.filter(is_active=False).count(),
            "completed_rides": completed_rides.count(),
            "cancelled_rides": rides.filter(status="cancelled").count(),
            "payments_mru": mru(fare),
        },
        "couriers": {
            "total": len(courier_ids),
            "approved": courier_profiles.filter(status="approved").count(),
            "pending": courier_profiles.filter(status__in=["pending", "pending_review"]).count(),
            "online": courier_settings.filter(delivery_mode_enabled=True).count(),
            "offline": courier_settings.filter(delivery_mode_enabled=False).count(),
            "active_deliveries": deliveries.exclude(status__in=["delivered", "cancelled"]).count(),
            "completed_deliveries": delivered.count(),
            "cancelled_deliveries": deliveries.filter(status="cancelled").count(),
            "earnings_mru": mru(delivery_money["courier"]),
            "commission_mru": mru(delivery_money["platform"]),
            "methods": methods,
            "historical_other_methods": historical_other,
        },
        "revenue_mru": mru(fare + (delivery_money["fare"] or Decimal("0"))),
        "platform_commission_mru": mru(fee + (delivery_money["platform"] or Decimal("0"))),
        "_ride_amounts": ride_amounts,
        "_delivery_amounts": delivery_amounts,
    }


def _ambassador(city_names: list[str], user_ids, include_test: bool) -> dict:
    from ambassadors.models import AmbassadorReferral, AmbassadorReward, AmbassadorWithdrawal

    referrals = AmbassadorReferral.objects.all()
    if city_names:
        referrals = referrals.filter(city__in=city_names)
    elif user_ids is not None:
        referrals = referrals.filter(referrer_id__in=user_ids)
    if not include_test:
        referrals = referrals.exclude(
            Q(referrer__email__iendswith="@yala.test") | Q(referrer__email__iendswith="@example.com")
        )
    validated = referrals.filter(status="validated")
    rewards = AmbassadorReward.objects.filter(user_id__in=referrals.values("referrer_id"))
    withdrawals = AmbassadorWithdrawal.objects.filter(user_id__in=referrals.values("referrer_id"))
    earned = rewards.aggregate(total=Sum("amount_mru"))["total"] or Decimal("0")
    withdrawn = withdrawals.filter(status="paid").aggregate(total=Sum("amount_mru"))["total"] or Decimal("0")
    outstanding = withdrawals.filter(status__in=["pending", "approved", "processing"]).aggregate(
        total=Sum("amount_mru")
    )["total"] or Decimal("0")
    return {
        "ambassadors": referrals.values("referrer_id").distinct().count(),
        "referred_drivers": referrals.filter(category="driver").count(),
        "referred_riders": referrals.filter(category="rider").count(),
        "referred_couriers": referrals.filter(category="courier").count(),
        "pending": referrals.filter(status="pending").count(),
        "validated": validated.count(),
        "points_earned": validated.aggregate(total=Sum("points_awarded"))["total"] or 0,
        "points_redeemed": rewards.aggregate(total=Sum("points_redeemed"))["total"] or 0,
        "rewards_earned_mru": mru(earned),
        "rewards_withdrawn_mru": mru(withdrawn),
        "outstanding_liability_mru": mru(outstanding),
    }


def build_city_operations(*, user, include_test: bool = False) -> dict:
    selected = _selected_cities()
    allowed = assigned_operating_keys(user)
    if allowed is not None:
        selected = [row for row in selected if operating_key(row["city"].name) in allowed]
    users = _users(include_test)
    cities = []
    for row in selected:
        city = row["city"]
        ids = [city.pk, *row["hidden_duplicate_ids"]]
        names = list(City.objects.filter(pk__in=ids).values_list("name", flat=True))
        stats = _bucket(ids, users, include_test)
        stats.update(
            {
                "city_id": city.pk,
                "name": row["operating_name"],
                "region": row["operating_region"],
                "registry_name": city.name,
                "ambassadors": _ambassador(names, None, include_test),
            }
        )
        cities.append(stats)

    ride_amounts = {}
    delivery_amounts = {}
    ride_cities = {}
    delivery_cities = {}
    for row in cities:
        for ride_id, amounts in row.pop("_ride_amounts").items():
            ride_amounts[ride_id] = amounts
            ride_cities.setdefault(ride_id, set()).add(row["city_id"])
        for delivery_id, amounts in row.pop("_delivery_amounts").items():
            delivery_amounts[delivery_id] = amounts
            delivery_cities.setdefault(delivery_id, set()).add(row["city_id"])
    shared_rides = {ride_id for ride_id, city_ids in ride_cities.items() if len(city_ids) > 1}
    shared_deliveries = {
        delivery_id for delivery_id, city_ids in delivery_cities.items() if len(city_ids) > 1
    }
    city_ride_ids = {}
    city_delivery_ids = {}
    for ride_id, city_ids in ride_cities.items():
        for city_id in city_ids:
            city_ride_ids.setdefault(city_id, set()).add(ride_id)
    for delivery_id, city_ids in delivery_cities.items():
        for city_id in city_ids:
            city_delivery_ids.setdefault(city_id, set()).add(delivery_id)
    for row in cities:
        ride_ids = city_ride_ids.get(row["city_id"], set())
        delivery_ids = city_delivery_ids.get(row["city_id"], set())
        row["overlap"] = {
            "completed_rides": sum(1 for ride_id in ride_ids if ride_id in shared_rides),
            "completed_deliveries": sum(
                1 for delivery_id in delivery_ids if delivery_id in shared_deliveries
            ),
            "note": (
                "Included in this city because the rider and the driver, or the courier, "
                "are not in the same city. The national total counts each transaction once."
            ),
        }
    unique_ride_fare = sum((amounts[0] for amounts in ride_amounts.values()), Decimal("0"))
    unique_ride_fee = sum((amounts[1] for amounts in ride_amounts.values()), Decimal("0"))
    unique_delivery_fare = sum((amounts[0] for amounts in delivery_amounts.values()), Decimal("0"))
    unique_delivery_fee = sum((amounts[2] for amounts in delivery_amounts.values()), Decimal("0"))

    if allowed is None:
        known_ids = set()
        for city in City.objects.all().only("id", "name"):
            if operating_key(city.name):
                known_ids.add(city.pk)
        unassigned_users = users.filter(Q(city_id__isnull=True) | ~Q(city_id__in=known_ids))
        unassigned = {
            "name": "Unassigned City",
            "drivers": unassigned_users.filter(user_type="driver").count(),
            "riders": unassigned_users.filter(user_type="rider").count(),
            "note": "Accounts without a verified operating city. They are not assigned automatically.",
        }
    else:
        unassigned = {
            "name": "Unassigned City",
            "drivers": None,
            "riders": None,
            "note": "Unassigned accounts are visible to the CEO only.",
        }

    national = {
        "cities": len(cities),
        "drivers": sum(row["drivers"]["total"] for row in cities),
        "riders": sum(row["riders"]["total"] for row in cities),
        "couriers": sum(row["couriers"]["total"] for row in cities),
        "online_drivers": sum(row["drivers"]["online"] for row in cities),
        "offline_drivers": sum(row["drivers"]["offline"] for row in cities),
        "pending_drivers": sum(row["drivers"]["pending"] for row in cities),
        "approved_drivers": sum(row["drivers"]["approved"] for row in cities),
        "completed_rides": len(ride_amounts),
        "completed_deliveries": len(delivery_amounts),
        "cross_city_rides": len(shared_rides),
        "cross_city_deliveries": len(shared_deliveries),
        "revenue_mru": mru(unique_ride_fare + unique_delivery_fare),
        "platform_commission_mru": mru(unique_ride_fee + unique_delivery_fee),
        "counting": (
            "Each completed ride, delivery, revenue amount and commission is counted once. "
            "A city figure can include a transaction that also appears in another city."
        ),
        "unassigned_drivers": unassigned["drivers"] or 0,
        "unassigned_riders": unassigned["riders"] or 0,
    }
    return {
        "currency": "MRU",
        "include_test": include_test,
        "national": national,
        "cities": cities,
        "unassigned": unassigned,
    }
