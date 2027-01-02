import { MARKET } from '../../marketConfig';
import { foldPlace, searchAddressPlaces, searchVerifiedPlaces } from '../../geo/placeSearch';

/**
 * Filter locations for autocomplete based on a query string and city.
 * Performs case-insensitive substring matching.
 * Results are sorted by relevance: starts-with matches first, then contains matches.
 *
 * @param {string} query - The search query string
 * @param {string} city - The city to filter locations for
 * @param {Array} [locations] - Optional custom locations array (defaults to MARKET.locations)
 * @returns {Array} Filtered and sorted locations
 */
function matchesQuery(location, normalizedQuery) {
  const fields = [location.label, location.labelAr, ...(location.aliases || [])];
  return fields.some((field) => {
    const text = String(field || "").toLowerCase();
    if (text.includes(normalizedQuery)) return true;
    const foldedQuery = foldPlace(normalizedQuery);
    return foldedQuery !== "" && foldPlace(field).includes(foldedQuery);
  });
}

export function filterLocations(query, city, locations) {
  let locationsList = locations || MARKET.locations;

  if (!locations && query && query.trim()) {
    const seen = new Set(
      locationsList.filter((loc) => loc.city === city).map((loc) => foldPlace(loc.label))
    );
    const extra = searchVerifiedPlaces({ city, query, limit: 8 })
      .filter((place) => !seen.has(foldPlace(place.name_fr)))
      .map((place) => ({
        city: place.city,
        label: place.name_fr,
        labelAr: place.name_ar,
        aliases: place.aliases || [],
        position: [place.lat, place.lng],
        source: "openstreetmap",
      }));
    const namedOnly = searchAddressPlaces({ city, query, limit: 8 })
      .filter((place) => place.status !== "verified_coordinates" && !seen.has(foldPlace(place.name_fr)))
      .map((place) => ({
        city: place.city,
        label: place.name_fr,
        labelAr: place.name_ar,
        aliases: place.aliases || [],
        needsMap: true,
        position: null,
      }));
    locationsList = locationsList.concat(extra, namedOnly);
  }

  if (!query || !query.trim()) {
    return locationsList.filter((loc) => loc.city === city);
  }

  const normalizedQuery = query.trim().toLowerCase();

  // Filter locations by city and case-insensitive substring match
  const matches = locationsList.filter((loc) => {
    if (loc.city !== city) return false;
    return matchesQuery(loc, normalizedQuery);
  });

  // Sort by relevance: starts-with first, then contains
  matches.sort((a, b) => {
    const aStartsWith = a.label.toLowerCase().startsWith(normalizedQuery);
    const bStartsWith = b.label.toLowerCase().startsWith(normalizedQuery);

    if (aStartsWith && !bStartsWith) return -1;
    if (!aStartsWith && bStartsWith) return 1;
    return a.label.localeCompare(b.label);
  });

  return matches;
}
