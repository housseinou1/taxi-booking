/** Walking courier client helpers — mirrors backend deliveries/walking.py.
 *
 * Approved rate card (MRU): 40 / 50 / 60 / 70 for 0.5 / 1 / 1.5 / 2 km.
 * Courier share 80%, YALA commission 20%. Max 2 km, 5 kg, documents and
 * small packages only.
 */

export const WALKING_COURIER = "walking";

export const WALKING_DEFAULT_MAX_DISTANCE_KM = 2;
export const WALKING_DEFAULT_MAX_WEIGHT_KG = 5;
export const WALKING_COURIER_SHARE_PERCENT = 80;
export const WALKING_PLATFORM_SHARE_PERCENT = 20;

export const WALKING_TIERS = [
  { maxDistanceKm: 0.5, customerPrice: 40, courierEarning: 32, tierLabel: "500 m" },
  { maxDistanceKm: 1, customerPrice: 50, courierEarning: 40, tierLabel: "1 km" },
  { maxDistanceKm: 1.5, customerPrice: 60, courierEarning: 48, tierLabel: "1.5 km" },
  { maxDistanceKm: 2, customerPrice: 70, courierEarning: 56, tierLabel: "2 km" },
];

// Walking couriers carry documents and small packages only.
export const WALKING_PACKAGE_TYPES = ["document", "small"];

/** Estimated walking time: ~5 km/h plus pickup/dropoff handling. */
export function walkingEtaMinutes(distanceKm) {
  const km = Math.max(Number(distanceKm) || 0, 0);
  return Math.round(km * 12 + 10);
}

/** Fixed tier fare for a distance, or null when it exceeds the 2 km cap. */
export function estimateWalkingFare(distanceKm) {
  const km = Math.max(Number(distanceKm) || 0, 0);
  const tier = WALKING_TIERS.find((row) => km <= row.maxDistanceKm);
  if (!tier) {
    return null;
  }
  return {
    customerPrice: tier.customerPrice,
    courierEarning: tier.courierEarning,
    platformCommission: tier.customerPrice - tier.courierEarning,
    tierLabel: tier.tierLabel,
    maxDistanceKm: WALKING_DEFAULT_MAX_DISTANCE_KM,
    maxWeightKg: WALKING_DEFAULT_MAX_WEIGHT_KG,
    courierSharePercent: WALKING_COURIER_SHARE_PERCENT,
    platformSharePercent: WALKING_PLATFORM_SHARE_PERCENT,
    etaMinutes: walkingEtaMinutes(km),
    currency: "MRU",
  };
}

/** Whether a delivery fits the walking courier limits. */
export function isWalkingEligible({
  packageType,
  distanceKm,
  weightKg,
  maxDistanceKm,
  maxWeightKg,
} = {}) {
  const maxKm = Number(maxDistanceKm) || WALKING_DEFAULT_MAX_DISTANCE_KM;
  const maxKg = Number(maxWeightKg) || WALKING_DEFAULT_MAX_WEIGHT_KG;
  const km = Number(distanceKm) || 0;
  const kg = Number(weightKg) || 0;
  if (km > maxKm || kg > maxKg) {
    return false;
  }
  const pkg = String(packageType || "small").toLowerCase();
  return WALKING_PACKAGE_TYPES.includes(pkg);
}
