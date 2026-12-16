import catalogData from "../data/operatingPlaces.json";

export const OPERATING_CITIES = [
  "Nouakchott",
  "Nouadhibou",
  "Atar",
  "Akjoujt",
  "Rosso",
  "Aleg",
  "Kaedi",
  "Selibaby",
  "Kiffa",
  "Aioun el Atrouss",
  "Nema",
  "Tidjikja",
  "Zouerate",
];

const BOUNDS = { minLat: 14.4, maxLat: 27.6, minLng: -17.6, maxLng: -4.4 };

export function foldPlace(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isInMauritania(lat, lng) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= BOUNDS.minLat &&
    latitude <= BOUNDS.maxLat &&
    longitude >= BOUNDS.minLng &&
    longitude <= BOUNDS.maxLng
  );
}

export function catalogPlaces() {
  return catalogData.places || [];
}

export function placeStatus(place) {
  if (place?.coordinates_verified && isInMauritania(place.lat, place.lng)) return "verified_coordinates";
  if (place?.verified) return "verified_name";
  return "needs_research";
}

export function searchAddressPlaces({ city = "", query = "", limit = 12, extraPlaces = [] } = {}) {
  const folded = foldPlace(query);
  if (!folded) return [];
  const named = catalogPlaces().concat(Array.isArray(extraPlaces) ? extraPlaces : [])
    .filter((place) => {
      if (city && place.city !== city) return false;
      const fields = [place.name_fr, place.name_ar, place.moughataa, place.sector, ...(place.aliases || [])];
      return fields.some((field) => foldPlace(field).includes(folded));
    })
    .map((place) => ({ ...place, status: placeStatus(place) }));
  const research = searchUnverifiedNames({ city, query }).map((item) => ({
    id: `research-${foldPlace(item.name)}`,
    city: item.city,
    name_fr: item.name,
    name_ar: "",
    moughataa: "",
    kind: "research",
    verified: false,
    coordinates_verified: false,
    lat: null,
    lng: null,
    status: "needs_research",
    reason: item.reason,
  }));
  const seen = new Set();
  const combined = [];
  named.concat(research).forEach((place) => {
    const key = `${place.city}:${foldPlace(place.name_fr)}`;
    if (seen.has(key)) return;
    seen.add(key);
    combined.push(place);
  });
  const kindRank = {
    moughataa: 0,
    municipality: 1,
    neighborhood: 2,
    sector: 2,
    extension: 2,
    market: 3,
    intersection: 3,
    landmark: 3,
    research: 4,
  };
  combined.sort((left, right) => {
    const byKind = (kindRank[left.kind] ?? 5) - (kindRank[right.kind] ?? 5);
    if (byKind) return byKind;
    const byPin = Number(right.status === "verified_coordinates") - Number(left.status === "verified_coordinates");
    if (byPin) return byPin;
    const byDistrict = foldPlace(left.moughataa).localeCompare(foldPlace(right.moughataa));
    if (byDistrict) return byDistrict;
    return foldPlace(left.name_fr).localeCompare(foldPlace(right.name_fr));
  });
  return combined.slice(0, limit);
}

export function hasConfirmedPin(source, lat, lng) {
  return ["verified", "gps", "map", "saved", "recent"].includes(source) && isInMauritania(lat, lng);
}

export function searchVerifiedPlaces({ city = "", query = "", kind = "", limit = 12 } = {}) {
  const folded = foldPlace(query);
  return catalogPlaces()
    .filter((place) => {
      if (city && place.city !== city) return false;
      if (kind && place.kind !== kind) return false;
      if (!place.coordinates_verified || !isInMauritania(place.lat, place.lng)) return false;
      if (!folded) return true;
      const fields = [place.name_fr, place.name_ar, place.moughataa, ...(place.aliases || [])];
      return fields.some((field) => foldPlace(field).includes(folded));
    })
    .slice(0, limit);
}

export function searchUnverifiedNames({ city = "", query = "" } = {}) {
  const folded = foldPlace(query);
  if (!folded) return [];
  return (catalogData.unverified_names || [])
    .filter((item) => (!city || item.city === city) && foldPlace(item.name).includes(folded))
    .slice(0, 6);
}

export function moughataasForCity(city) {
  return catalogPlaces().filter((place) => place.city === city && place.kind === "moughataa");
}

export function composeAddress(parts = {}) {
  const landmark = String(parts.landmark || "").trim();
  return [parts.city, parts.moughataa, parts.neighborhood, parts.sector, parts.exact, landmark ? `near ${landmark}` : ""]
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .join(" · ")
    .slice(0, 255);
}

function kilometers(lat1, lng1, lat2, lng2) {
  const radius = 6371;
  const p = Math.PI / 180;
  const x =
    0.5 -
    Math.cos((lat2 - lat1) * p) / 2 +
    Math.cos(lat1 * p) * Math.cos(lat2 * p) * (1 - Math.cos((lng2 - lng1) * p)) / 2;
  return 2 * radius * Math.asin(Math.sqrt(Math.max(0, x)));
}

export function nearbyLandmarks(lat, lng, city, limit = 5) {
  if (!isInMauritania(lat, lng)) return [];
  return catalogPlaces()
    .filter((place) => place.city === city && place.kind === "landmark" && place.coordinates_verified)
    .map((place) => ({ ...place, distanceKm: kilometers(lat, lng, place.lat, place.lng) }))
    .filter((place) => place.distanceKm <= 3)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

export function isPhoneVerificationError(message) {
  const text = String(message || "");
  return (
    text.includes("phone_verification_required") ||
    text.includes("Verify your phone number before requesting a delivery") ||
    text.includes("Please verify your phone number before requesting a delivery") ||
    text.includes("Veuillez vérifier votre numéro de téléphone") ||
    text.includes("يرجى التحقق من رقم هاتفك")
  );
}

export const PHONE_VERIFICATION_COPY = {
  en: "Please verify your phone number before requesting a delivery.",
  fr: "Veuillez vérifier votre numéro de téléphone avant de commander une livraison.",
  ar: "يرجى التحقق من رقم هاتفك قبل طلب خدمة التوصيل.",
};

export function phoneVerificationMessage(language) {
  const code = String(language || "en").slice(0, 2).toLowerCase();
  return PHONE_VERIFICATION_COPY[code] || PHONE_VERIFICATION_COPY.en;
}
