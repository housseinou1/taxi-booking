export const DELIVERY_VEHICLE_TYPES = [
  {
    key: "walking",
    label: "Walking Courier",
    labels: {
      en: "Walking Courier",
      fr: "Livreur à pied",
      ar: "مندوب توصيل سيرًا على الأقدام",
    },
    icon: "🚶",
    description: "Neighbourhood deliveries on foot, up to 2 km and 5 kg.",
    maxPackage: "Documents & small parcels",
    maxDistanceKm: 2,
    maxWeightKg: 5,
  },
  {
    key: "car",
    label: "Vehicle / Car",
    icon: "🚗",
    description: "Car for large packages and bulky items.",
    maxPackage: "Large packages",
  },
  {
    key: "bicycle",
    label: "Bicycle",
    icon: "🚲",
    description: "Best for small food, pharmacy, and courier items.",
    maxPackage: "Small packages",
  },
  {
    key: "motorcycle",
    label: "Motorcycle",
    icon: "🏍️",
    description: "Fast city deliveries up to medium packages.",
    maxPackage: "Medium packages",
  },
];

const VEHICLE_LOOKUP = DELIVERY_VEHICLE_TYPES.reduce((map, item) => {
  map[item.key] = item;
  return map;
}, {});

export const WALKING_COURIER_LABELS = {
  en: "Walking Courier",
  fr: "Livreur à pied",
  ar: "مندوب توصيل سيرًا على الأقدام",
};

export function getDeliveryVehicleLabel(key = "motorcycle", language = "en") {
  const option = VEHICLE_LOOKUP[key];
  return option?.labels?.[language] || option?.label || "Motorcycle";
}

export function getDeliveryVehicleIcon(key = "motorcycle") {
  return VEHICLE_LOOKUP[key]?.icon || "🏍️";
}

export function isWalkingCourier(key = "") {
  return String(key || "").toLowerCase() === "walking";
}
