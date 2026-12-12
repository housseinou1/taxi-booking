import { MAJOR_OPERATING_CITIES, operatingCityKey, operatingCityLabel } from "../city/majorOperatingCities";

function regionName(region) {
  if (!region) return "";
  if (typeof region === "string") return region;
  return region.name || "";
}

function optionFromCatalog(spec, row) {
  const title = operatingCityLabel(spec.name);
  const region = regionName(row?.region) || spec.region || "";
  return {
    value: row?.id != null ? String(row.id) : `catalog:${operatingCityKey(spec.name)}`,
    label: region ? `${title} — ${region}` : title,
    hint: row?.id != null ? String(row.id) : "",
    cityName: spec.name,
    canonicalName: spec.name,
    registryCityIds: row?.registry_city_ids || [],
    primaryRegistryCityId: row?.primary_registry_city_id ?? null,
  };
}

/**
 * Header and admin selectors list the official operating catalog.
 * API rows supply database ids. A location missing from the payload is still listed.
 */
export function mapOperatingCitiesToOptions(rows, { includeAll = true } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const byKey = new Map();
  for (const row of list) {
    const key = operatingCityKey(row?.canonical_name || row?.name);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, row);
  }

  const catalogKeys = new Set(MAJOR_OPERATING_CITIES.map((spec) => operatingCityKey(spec.name)));
  const opts = MAJOR_OPERATING_CITIES.map((spec) => optionFromCatalog(spec, byKey.get(operatingCityKey(spec.name))));
  for (const row of list) {
    const key = operatingCityKey(row?.canonical_name || row?.name);
    if (key && catalogKeys.has(key)) continue;
    const name = row?.name || "City";
    const region = regionName(row?.region);
    opts.push({
      value: row?.id != null ? String(row.id) : `extra:${name}`,
      label: region ? `${name} — ${region}` : name,
      hint: row?.id != null ? String(row.id) : "",
      cityName: name,
      canonicalName: row?.canonical_name || name,
      registryCityIds: row?.registry_city_ids || [],
      primaryRegistryCityId: row?.primary_registry_city_id ?? null,
    });
  }

  if (includeAll) {
    return [{ value: "", label: "All cities" }, ...opts];
  }
  return opts;
}

/** Driver admin filters match on ``city_name`` text — offer the 13 canonical names only. */
export function mapOperatingCitiesToNameFilterOptions(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return [
    { value: "", label: "All cities" },
    ...list.map((row) => ({
      value: row.canonical_name || row.name,
      label: row.name,
    })),
  ];
}

/** Fleet vehicles use ``cities.City`` ids — map to primary registry id per metro. */
export function mapOperatingCitiesToRegistryOptions(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const opts = list
    .filter((row) => row.primary_registry_city_id != null)
    .map((row) => ({
      value: String(row.primary_registry_city_id),
      label: row.name,
    }));
  return [{ value: "", label: "All cities" }, ...opts];
}
