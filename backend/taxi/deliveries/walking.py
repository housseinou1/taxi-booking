"""Walking courier service module.

This module implements walking courier support for YALA Delivery:
- Walking is a fourth delivery category alongside bicycle, motorcycle, and car.
- Walking couriers have fixed pricing tiers (40 / 50 / 60 / 70 MRU).
- Walking couriers have distance (2 km) and weight (5 kg) limits.
- Walking couriers only need identity verification, no vehicle documents.
"""

from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List, Optional

from django.utils import timezone

TWO_PLACES = Decimal("0.01")

# ── Constants ─────────────────────────────────────────────────────────────────

WALKING = "walking"
WALKING_DEFAULT_MIN_AGE = 18
WALKING_SAFETY_RULES_VERSION = "1.0.0"
WALKING_DEFAULT_MAX_DISTANCE_KM = Decimal("2")
WALKING_DEFAULT_MAX_WEIGHT_KG = Decimal("5")
WALKING_DEFAULT_SEARCH_RADIUS_KM = Decimal("1.5")

WALKING_LABELS = {
    "en": "Walking Courier",
    "fr": "Livreur à pied",
    "ar": "مندوب توصيل سيرًا على الأقدام",
}

# Approved walking tier prices (MRU) for fixed-distance pricing
# These prices are NEVER changed by promotions, night surges, or business discounts
WALKING_TIERS = [
    {"max_distance_km": Decimal("0.5"), "customer_price": Decimal("40"), "courier_earning": Decimal("32")},
    {"max_distance_km": Decimal("1"), "customer_price": Decimal("50"), "courier_earning": Decimal("40")},
    {"max_distance_km": Decimal("1.5"), "customer_price": Decimal("60"), "courier_earning": Decimal("48")},
    {"max_distance_km": Decimal("2"), "customer_price": Decimal("70"), "courier_earning": Decimal("56")},
]


# ── Walking configuration ─────────────────────────────────────────────────────


def default_walking_tiers() -> List[Dict]:
    """Return the default walking tier prices."""
    return WALKING_TIERS.copy()


def walking_config(active_only: bool = True) -> Optional["WalkingDeliveryConfig"]:
    """Return the active walking configuration or None."""
    from .models import WalkingDeliveryConfig

    now = timezone.now()
    filter_kwargs = {
        "is_active": True,
        "effective_from__lte": now,
    }
    if active_only:
        filter_kwargs["status"] = "active"
    try:
        return WalkingDeliveryConfig.objects.filter(**filter_kwargs).order_by("-effective_from", "-created_at").first()
    except WalkingDeliveryConfig.DoesNotExist:
        return None


def courier_limits(config: Optional["WalkingDeliveryConfig"] = None) -> Dict:
    """Return walking courier operating limits."""
    if config is None:
        config = walking_config(active_only=True)
    if config is None:
        return {
            "max_distance_km": WALKING_DEFAULT_MAX_DISTANCE_KM,
            "max_weight_kg": WALKING_DEFAULT_MAX_WEIGHT_KG,
            "min_courier_age": WALKING_DEFAULT_MIN_AGE,
            "search_radius_km": WALKING_DEFAULT_SEARCH_RADIUS_KM,
        }
    return {
        "max_distance_km": getattr(config, "max_distance_km", WALKING_DEFAULT_MAX_DISTANCE_KM),
        "max_weight_kg": getattr(config, "max_weight_kg", WALKING_DEFAULT_MAX_WEIGHT_KG),
        "min_courier_age": getattr(config, "min_courier_age", WALKING_DEFAULT_MIN_AGE),
        "search_radius_km": getattr(config, "search_radius_km", WALKING_DEFAULT_SEARCH_RADIUS_KM),
    }


def serialize_walking_config(config: Optional["WalkingDeliveryConfig"]) -> Dict:
    """Serialize walking config for API responses."""
    if config is None:
        return {"status": "inactive", "labels": WALKING_LABELS}
    return {
        "status": getattr(config, "status", "inactive"),
        "labels": WALKING_LABELS,
        "max_distance_km": str(getattr(config, "max_distance_km", WALKING_DEFAULT_MAX_DISTANCE_KM)),
        "max_weight_kg": str(getattr(config, "max_weight_kg", WALKING_DEFAULT_MAX_WEIGHT_KG)),
        "min_courier_age": getattr(config, "min_courier_age", WALKING_DEFAULT_MIN_AGE),
        "tiers": config.tiers,
        "search_radius_km": str(getattr(config, "search_radius_km", WALKING_DEFAULT_SEARCH_RADIUS_KM)),
    }


# ── Age calculation ───────────────────────────────────────────────────────────


def age_on(birth_date: date) -> int:
    """Calculate age on today's date."""
    today = date.today()
    age = today.year - birth_date.year
    if (today.month, today.day) < (birth_date.month, birth_date.day):
        age -= 1
    return age


# ── Walking quote (fixed pricing) ─────────────────────────────────────────────


def walking_quote(distance_km: Decimal, config: Optional["WalkingDeliveryConfig"] = None) -> Dict:
    """Return walking quote for a given distance.

    Reads the active authorised rate card so admin-managed tiers and splits
    apply; falls back to the approved defaults only for the tier boundaries.
    Returns fixed pricing based on distance tiers:
    - Up to 500m: 40 MRU (32 MRU courier, 8 MRU YALA)
    - Up to 1km: 50 MRU (40 MRU courier, 10 MRU YALA)
    - Up to 1.5km: 60 MRU (48 MRU courier, 12 MRU YALA)
    - Up to 2km: 70 MRU (56 MRU courier, 14 MRU YALA)
    """
    if config is None:
        config = walking_config(active_only=True)
    if config is None or not config.is_operational:
        raise WalkingLimitError(
            "Walking delivery is not available.",
            code="walking_unavailable",
        )

    limits = courier_limits(config)
    courier_rate = (
        Decimal(str(getattr(config, "courier_share_percent", 80))) / Decimal("100")
    )
    platform_rate = (
        Decimal(str(getattr(config, "platform_share_percent", 20))) / Decimal("100")
    )
    tiers = config.tiers or WALKING_TIERS
    distance_km = max(Decimal(str(distance_km)), Decimal("0"))

    ordered = sorted(tiers, key=lambda t: Decimal(str(t["max_distance_km"])))
    for tier in ordered:
        max_km = Decimal(str(tier["max_distance_km"]))
        if distance_km <= max_km:
            customer_price = Decimal(str(tier["customer_price"]))
            earning = (customer_price * courier_rate).quantize(TWO_PLACES, ROUND_HALF_UP)
            return {
                "customer_price": customer_price,
                "courier_earning": earning,
                "platform_commission": customer_price - earning,
                "commission_rate": courier_rate,
                "platform_rate": platform_rate,
                "tier_label": f"up to {int(max_km * 1000)} m",
                "tier_max_distance_m": int(max_km * 1000),
                "max_distance_km": limits["max_distance_km"],
                "max_weight_kg": limits["max_weight_kg"],
                "min_courier_age": limits["min_courier_age"],
                "currency": getattr(config, "currency", "MRU") or "MRU",
            }

    # Distance exceeds maximum allowed
    raise WalkingLimitError(
        f"Walking deliveries cannot exceed {limits['max_distance_km']} km",
        code="walking_distance_exceeded",
    )


# ── Validation ────────────────────────────────────────────────────────────────


class WalkingLimitError(Exception):
    """Raised when a delivery exceeds walking courier limits."""

    def __init__(self, message, code="walking_limit"):
        self.message = message
        self.code = code
        super().__init__(message)


def delivery_fits_walking_courier(delivery, settings=None) -> bool:
    """Check if a delivery is eligible for walking courier."""
    config = walking_config(active_only=True)
    if config is None:
        return False

    limits = courier_limits(config)

    # Check distance
    if delivery.distance_km > limits["max_distance_km"]:
        return False

    # Check weight (if available)
    if hasattr(delivery, "weight_kg") and delivery.weight_kg is not None:
        if delivery.weight_kg > limits["max_weight_kg"]:
            return False

    # Check package type (walking can only carry documents and small packages)
    package_type = getattr(delivery, "package_type", "small")
    if package_type not in ("document", "small"):
        return False

    return True


def validate_walking_delivery(
    distance_km: Optional[Decimal] = None,
    weight_kg: Optional[Decimal] = None,
    package_type: Optional[str] = None,
    service_category: Optional[str] = None,
    config: Optional["WalkingDeliveryConfig"] = None,
) -> None:
    """Validate that a delivery is eligible for walking courier.

    Raises WalkingLimitError if the delivery exceeds walking limits.
    The service category is accepted for caller convenience — the approved
    walking policy constrains distance, weight and package size only.
    """
    from .models import WalkingDeliveryConfig

    if config is None:
        config = walking_config(active_only=True)

    if config is None:
        raise WalkingLimitError("Walking delivery configuration is not active")

    limits = courier_limits(config)

    # Validate distance
    if distance_km is not None:
        distance_km = max(Decimal(str(distance_km)), Decimal("0"))
        if distance_km > limits["max_distance_km"]:
            raise WalkingLimitError(
                f"Walking deliveries cannot exceed {limits['max_distance_km']} km. "
                f"Requested: {distance_km} km."
            )

    # Validate weight
    if weight_kg is not None:
        weight_kg = max(Decimal(str(weight_kg)), Decimal("0"))
        if weight_kg > limits["max_weight_kg"]:
            raise WalkingLimitError(
                f"Walking couriers cannot carry packages over {limits['max_weight_kg']} kg. "
                f"Requested: {weight_kg} kg."
            )

    # Validate package type
    if package_type is not None:
        package_type = (package_type or "small").lower()
        if package_type not in ("document", "small"):
            raise WalkingLimitError(
                f"Walking couriers can only carry documents and small packages. "
                f"Requested: {package_type}."
            )


# ── ETA calculation ───────────────────────────────────────────────────────────


def walking_eta_minutes(distance_km: Decimal, config: Optional["WalkingDeliveryConfig"] = None) -> int:
    """Calculate estimated delivery time in minutes.

    Walking couriers average 5 km/hour (12 minutes per km).
    """
    distance_km = max(Decimal(str(distance_km)), Decimal("0"))
    minutes_per_km = 12  # 5 km/hour average walking speed
    base_time = 10  # Base time for pickup and dropoff

    total_minutes = int((distance_km * minutes_per_km) + base_time)
    return total_minutes


def nearest_walking_courier_priority(
    courier=None,
    *,
    straight_line_km=None,
    same_neighborhood: bool = False,
    rating=None,
) -> float:
    """Priority score for a walking courier candidate — lower is better.

    Ranks by distance to the pickup point, with a small bonus for couriers
    operating in the pickup neighbourhood and a smaller bonus for rating.
    The ``courier`` positional argument is kept for backwards compatibility.
    """
    if straight_line_km is not None:
        score = float(straight_line_km)
        if same_neighborhood:
            score -= 0.1
        score -= float(rating or 5.0) / 100.0
        return score
    # Legacy call style: bare courier object gets the best priority —
    # walking couriers get priority for short neighborhood deliveries.
    return 1
