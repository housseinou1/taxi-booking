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


def _with_live_localities(selected):
    """Add live registry localities that are not one of the approved capitals.

    A locality is included only when it is active, marked live, and has a
    stored identification code. Approved capitals stay on their catalog row.
    """
    known = {row["city"].pk for row in selected}
    for row in selected:
        known.update(row["hidden_duplicate_ids"])
    extra = []
    queryset = (
        City.objects.filter(is_active=True, profile__is_live=True)
        .select_related("region", "profile")
        .order_by("region__name", "name")
    )
    for city in queryset:
        if city.pk in known or operating_key(city.name):
            continue
        code = (getattr(city.profile, "code", "") or "").strip()
        if not code:
            continue
        extra.append(
            {
                "city": city,
                "operating_name": city.name,
                "operating_region": city.region.name,
                "place_kind": "locality",
                "hidden_duplicate_ids": [],
            }
        )
        known.add(city.pk)
    return list(selected) + extra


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
    selected = _with_live_localities(_selected_cities())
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
                "place_kind": row.get("place_kind") or "city",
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
    unique_courier_earning = sum((amounts[1] for amounts in delivery_amounts.values()), Decimal("0"))
    unique_delivery_fee = sum((amounts[2] for amounts in delivery_amounts.values()), Decimal("0"))
    ambassador_names = [row["name"] for row in cities]
    ambassador_national = _ambassador(ambassador_names, None, include_test) if ambassador_names else {
        "rewards_earned_mru": "0.00",
    }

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
        "online_couriers": sum(row["couriers"]["online"] for row in cities),
        "revenue_mru": mru(unique_ride_fare + unique_delivery_fare),
        "driver_earnings_mru": mru(unique_ride_fare - unique_ride_fee),
        "courier_earnings_mru": mru(unique_courier_earning),
        "platform_commission_mru": mru(unique_ride_fee + unique_delivery_fee),
        "ambassador_rewards_mru": ambassador_national["rewards_earned_mru"],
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


ATTRIBUTION = (
    "Financial columns attribute each completed ride once: the rider's operating city, "
    "otherwise the driver's operating city, otherwise Unassigned. "
    "Each delivered delivery is attributed once: the courier's operating city, "
    "otherwise the customer's operating city, otherwise Unassigned. "
    "Ambassador reward expenses follow the referrer's operating city, otherwise Unassigned. "
    "Refunds follow the customer's operating city, otherwise Unassigned. "
    "A transaction is never added to two cities. "
    "National financial totals equal the sum of the city rows plus Unassigned. "
    "Registered people and who is online are current figures. "
    "Completed work, revenue, commissions, rewards, refunds and new registrations follow the selected period. "
    "Historical fares and commissions are reported as stored. They are not recalculated. "
    "Taxi remains 70 percent driver and 30 percent YALA. Delivery remains 80 percent courier and 20 percent YALA. "
    "Payment processing costs and other operating expenses are not stored, so net profit is not shown."
)


def _canonical_city_ids():
    mapping = {}
    order = []
    for row in _with_live_localities(_selected_cities()):
        city_id = row["city"].pk
        order.append(city_id)
        mapping[city_id] = city_id
        for hidden in row["hidden_duplicate_ids"]:
            mapping[hidden] = city_id
    return mapping, order


def _period_bounds(period, start, end):
    from datetime import datetime, time, timedelta

    from django.utils import timezone
    from django.utils.dateparse import parse_date

    now = timezone.localtime()
    today = now.date()
    key = (period or "all").strip().lower().replace(" ", "_")
    if key in {"all", "all_time"}:
        return "all", None, None, "All time"
    if key == "today":
        start_date, end_date, label = today, today, "Today"
    elif key == "yesterday":
        start_date = today - timedelta(days=1)
        end_date, label = start_date, "Yesterday"
    elif key == "week":
        start_date, end_date, label = today - timedelta(days=today.weekday()), today, "This week"
    elif key == "month":
        start_date, end_date, label = today.replace(day=1), today, "This month"
    elif key == "year":
        start_date, end_date, label = today.replace(month=1, day=1), today, "This year"
    elif key == "custom":
        start_date = parse_date(start or "")
        end_date = parse_date(end or "")
        if not start_date or not end_date or end_date < start_date:
            raise ValueError("A custom period needs a start date and an end date.")
        label = f"{start_date.isoformat()} to {end_date.isoformat()}"
    else:
        raise ValueError("Unknown reporting period.")
    zone = timezone.get_current_timezone()
    return (
        key,
        timezone.make_aware(datetime.combine(start_date, time.min), zone),
        timezone.make_aware(datetime.combine(end_date, time.max), zone),
        label,
    )


def _in_period(stamp, start_dt, end_dt) -> bool:
    if start_dt is None:
        return True
    if stamp is None:
        return False
    return start_dt <= stamp <= end_dt


def _blank_finance():
    return {
        "taxi_revenue": Decimal("0"),
        "driver_earnings": Decimal("0"),
        "taxi_commission": Decimal("0"),
        "delivery_revenue": Decimal("0"),
        "courier_earnings": Decimal("0"),
        "delivery_commission": Decimal("0"),
        "ambassador_rewards": Decimal("0"),
        "refunds": Decimal("0"),
        "completed_rides": 0,
        "completed_deliveries": 0,
    }


def _place(canonical, city_id):
    if city_id in canonical:
        return canonical[city_id]
    return "unassigned"


def build_city_performance(*, user, include_test: bool = False, period: str = "all", start=None, end=None) -> dict:
    """Exclusive city finance. Each transaction is counted in one city."""
    from ambassadors.models import AmbassadorReward
    from deliveries.models import Delivery, DriverDeliverySettings
    from payments.models import RefundRequest
    from taxi.drivers.models import DriverProfile
    from taxi.rides.models import Ride

    period_key, start_dt, end_dt, label = _period_bounds(period, start, end)
    canonical, order = _canonical_city_ids()
    allowed = assigned_operating_keys(user)
    selected = _with_live_localities(_selected_cities())
    if allowed is not None:
        selected = [row for row in selected if operating_key(row["city"].name) in allowed]
        order = [row["city"].pk for row in selected]
    names = {row["city"].pk: row["operating_name"] for row in selected}
    users = _users(include_test)
    courier_ids = set(DriverDeliverySettings.objects.values_list("driver_id", flat=True))
    online_driver_ids = set(
        DriverProfile.objects.filter(
            status="approved", is_available=True, user__is_active=True
        ).values_list("user_id", flat=True)
    )
    online_courier_ids = set(
        DriverDeliverySettings.objects.filter(delivery_mode_enabled=True).values_list("driver_id", flat=True)
    )

    people = {}
    finance = {}

    def people_bucket(key):
        return people.setdefault(
            key,
            {
                "drivers": 0,
                "riders": 0,
                "couriers": 0,
                "online_drivers": 0,
                "online_couriers": 0,
                "new_drivers": 0,
                "new_riders": 0,
                "new_couriers": 0,
            },
        )

    def finance_bucket(key):
        return finance.setdefault(key, _blank_finance())

    for city_id in order:
        people_bucket(city_id)
        finance_bucket(city_id)
    if allowed is None:
        people_bucket("unassigned")
        finance_bucket("unassigned")

    for row in users.values("id", "city_id", "user_type", "date_joined"):
        key = _place(canonical, row["city_id"])
        if allowed is not None and key not in names:
            continue
        if key == "unassigned" and allowed is not None:
            continue
        bucket = people_bucket(key)
        recent = _in_period(row["date_joined"], start_dt, end_dt)
        if row["user_type"] == "rider":
            bucket["riders"] += 1
            if recent:
                bucket["new_riders"] += 1
        elif row["user_type"] == "driver" and row["id"] in courier_ids:
            bucket["couriers"] += 1
            if row["id"] in online_courier_ids:
                bucket["online_couriers"] += 1
            if recent:
                bucket["new_couriers"] += 1
        elif row["user_type"] == "driver":
            bucket["drivers"] += 1
            if row["id"] in online_driver_ids:
                bucket["online_drivers"] += 1
            if recent:
                bucket["new_drivers"] += 1

    rides = Ride.objects.filter(status="completed")
    if not include_test:
        rides = rides.exclude(
            Q(rider__email__iendswith="@yala.test") | Q(rider__email__iendswith="@example.com")
        )
    for ride in rides.values(
        "fare", "app_fee", "completed_at", "created_at", "rider__city_id", "driver__city_id"
    ):
        stamp = ride["completed_at"] or ride["created_at"]
        if not _in_period(stamp, start_dt, end_dt):
            continue
        key = _place(canonical, ride["rider__city_id"])
        if key == "unassigned":
            key = _place(canonical, ride["driver__city_id"])
        if allowed is not None and key not in names:
            continue
        fare = ride["fare"] or Decimal("0")
        fee = ride["app_fee"] or Decimal("0")
        bucket = finance_bucket(key)
        bucket["taxi_revenue"] += fare
        bucket["taxi_commission"] += fee
        bucket["driver_earnings"] += fare - fee
        bucket["completed_rides"] += 1

    deliveries = Delivery.objects.filter(status="delivered")
    if not include_test:
        deliveries = deliveries.exclude(
            Q(customer__email__iendswith="@yala.test") | Q(customer__email__iendswith="@example.com")
        )
    for delivery in deliveries.values(
        "fare",
        "driver_earning",
        "platform_commission",
        "delivered_at",
        "created_at",
        "driver__city_id",
        "customer__city_id",
    ):
        stamp = delivery["delivered_at"] or delivery["created_at"]
        if not _in_period(stamp, start_dt, end_dt):
            continue
        key = _place(canonical, delivery["driver__city_id"])
        if key == "unassigned":
            key = _place(canonical, delivery["customer__city_id"])
        if allowed is not None and key not in names:
            continue
        fare = delivery["fare"] or Decimal("0")
        courier = delivery["driver_earning"] or Decimal("0")
        platform = delivery["platform_commission"] or Decimal("0")
        bucket = finance_bucket(key)
        bucket["delivery_revenue"] += fare
        bucket["courier_earnings"] += courier
        bucket["delivery_commission"] += platform
        bucket["completed_deliveries"] += 1

    rewards = AmbassadorReward.objects.all()
    if not include_test:
        rewards = rewards.exclude(
            Q(user__email__iendswith="@yala.test") | Q(user__email__iendswith="@example.com")
        )
    for reward in rewards.values("amount_mru", "created_at", "user__city_id"):
        if not _in_period(reward["created_at"], start_dt, end_dt):
            continue
        key = _place(canonical, reward["user__city_id"])
        if allowed is not None and key not in names:
            continue
        finance_bucket(key)["ambassador_rewards"] += reward["amount_mru"] or Decimal("0")

    refunds = RefundRequest.objects.filter(status="refunded")
    if not include_test:
        refunds = refunds.exclude(
            Q(customer__email__iendswith="@yala.test") | Q(customer__email__iendswith="@example.com")
        )
    for refund in refunds.values("amount", "resolved_at", "created_at", "customer__city_id"):
        stamp = refund["resolved_at"] or refund["created_at"]
        if not _in_period(stamp, start_dt, end_dt):
            continue
        key = _place(canonical, refund["customer__city_id"])
        if allowed is not None and key not in names:
            continue
        finance_bucket(key)["refunds"] += refund["amount"] or Decimal("0")

    def serialize(key, name):
        head = people.get(key) or people_bucket(key)
        money = finance.get(key) or _blank_finance()
        commission = money["taxi_commission"] + money["delivery_commission"]
        recorded = commission - money["ambassador_rewards"] - money["refunds"]
        return {
            "city_id": None if key == "unassigned" else key,
            "name": name,
            "drivers": head["drivers"],
            "riders": head["riders"],
            "couriers": head["couriers"],
            "online_drivers": head["online_drivers"],
            "online_couriers": head["online_couriers"],
            "new_registrations": head["new_drivers"] + head["new_riders"] + head["new_couriers"],
            "completed_rides": money["completed_rides"],
            "completed_deliveries": money["completed_deliveries"],
            "service_revenue_mru": mru(money["taxi_revenue"] + money["delivery_revenue"]),
            "driver_earnings_mru": mru(money["driver_earnings"]),
            "courier_earnings_mru": mru(money["courier_earnings"]),
            "yala_commission_mru": mru(commission),
            "ambassador_rewards_mru": mru(money["ambassador_rewards"]),
            "finance": {
                "taxi_revenue_mru": mru(money["taxi_revenue"]),
                "driver_earnings_mru": mru(money["driver_earnings"]),
                "taxi_commission_mru": mru(money["taxi_commission"]),
                "delivery_revenue_mru": mru(money["delivery_revenue"]),
                "courier_earnings_mru": mru(money["courier_earnings"]),
                "delivery_commission_mru": mru(money["delivery_commission"]),
                "ambassador_rewards_mru": mru(money["ambassador_rewards"]),
                "refunds_mru": mru(money["refunds"]),
                "processing_expenses_mru": None,
                "other_expenses_mru": None,
                "net_earnings_mru": None,
                "recorded_result_mru": mru(recorded),
                "net_available": False,
                "net_note": (
                    "Net profit is withheld because payment processing costs and other "
                    "operating expenses are not recorded. Recorded result is YALA commission "
                    "minus ambassador rewards and refunds."
                ),
            },
        }

    rows = [serialize(city_id, names[city_id]) for city_id in order if city_id in names]
    unassigned = serialize("unassigned", "Unassigned") if allowed is None else None
    total_rows = rows + ([unassigned] if unassigned else [])

    def total_number(field):
        return sum(row[field] for row in total_rows)

    def total_money(field):
        return mru(sum(Decimal(row[field]) for row in total_rows))

    national = {
        "name": "National total",
        "drivers": total_number("drivers"),
        "riders": total_number("riders"),
        "couriers": total_number("couriers"),
        "online_drivers": total_number("online_drivers"),
        "online_couriers": total_number("online_couriers"),
        "new_registrations": total_number("new_registrations"),
        "completed_rides": total_number("completed_rides"),
        "completed_deliveries": total_number("completed_deliveries"),
        "service_revenue_mru": total_money("service_revenue_mru"),
        "driver_earnings_mru": total_money("driver_earnings_mru"),
        "courier_earnings_mru": total_money("courier_earnings_mru"),
        "yala_commission_mru": total_money("yala_commission_mru"),
        "ambassador_rewards_mru": total_money("ambassador_rewards_mru"),
    }
    return {
        "currency": "MRU",
        "period": period_key,
        "period_label": label,
        "include_test": include_test,
        "attribution": ATTRIBUTION,
        "commission_policy": {
            "taxi": "70% driver / 30% YALA Technologies",
            "delivery": "80% courier / 20% YALA Technologies",
        },
        "rows": rows,
        "unassigned": unassigned,
        "national": national,
    }
