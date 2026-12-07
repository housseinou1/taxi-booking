/** Package size → eligible courier types (matches backend courier_routing.py). */

import { DELIVERY_VEHICLE_TYPES } from "./deliveryVehicleTypes";

export const PACKAGE_COURIER_OPTIONS = {
  document: ["walking", "bicycle", "motorcycle"],
  small: ["walking", "bicycle", "motorcycle"],
  medium: ["motorcycle"],
  large: ["car"],
  extra_large: ["car"],
};

const PRICE_MULTIPLIER = {
  walking: 1.0,
  bicycle: 1.0,
  motorcycle: 1.2,
  car: 1.5,
};

const ETA_ADJUSTMENT = {
  walking: 12,
  bicycle: 8,
  motorcycle: 0,
  car: 5,
};

export function getEligibleCourierTypes(packageType = "small") {
  const key = String(packageType || "small").toLowerCase();
  return PACKAGE_COURIER_OPTIONS[key] || ["motorcycle"];
}

export function getDefaultCourierType(packageType = "small") {
  // Motorcycle stays the default so existing bookings are unchanged.
  const options = getEligibleCourierTypes(packageType);
  if (options.includes("motorcycle")) return "motorcycle";
  return options[0] || "motorcycle";
}

export function getCourierTypeOptions(packageType = "small", { includeWalking = false } = {}) {
  const eligible = new Set(getEligibleCourierTypes(packageType));
  return DELIVERY_VEHICLE_TYPES.filter((item) => {
    if (!eligible.has(item.key)) return false;
    // Walking is only offered when an approved rate card is active.
    if (item.key === "walking" && !includeWalking) return false;
    return true;
  }).map((item) => ({
    ...item,
    key: item.key,
    label: item.label,
    priceMultiplier: PRICE_MULTIPLIER[item.key] || 1,
    etaAdjustment: ETA_ADJUSTMENT[item.key] || 0,
  }));
}
