/**
 * YALA operating locations. Selectors show the 13 wilaya capitals and the
 * village of Toulel. Smaller towns and duplicate registry rows stay in the
 * database and are hidden from operational working-city lists.
 */
export const MAJOR_OPERATING_CITIES = [
  { name: "Aioun", region: "Hodh El Gharbi" },
  { name: "Akjoujt", region: "Inchiri" },
  { name: "Aleg", region: "Brakna" },
  { name: "Atar", region: "Adrar" },
  { name: "Kaédi", region: "Gorgol" },
  { name: "Kiffa", region: "Assaba" },
  { name: "Néma", region: "Hodh Ech Chargui" },
  { name: "Nouadhibou", region: "Dakhlet Nouadhibou" },
  { name: "Nouakchott", region: "Nouakchott" },
  { name: "Rosso", region: "Trarza" },
  { name: "Sélibaby", region: "Guidimakha" },
  { name: "Tidjikja", region: "Tagant" },
  { name: "Zouérat", region: "Tiris Zemmour" },
  { name: "Toulel", region: "Gorgol", kind: "village" },
];

export const PRINCIPAL_WORKING_CITY_NAMES = MAJOR_OPERATING_CITIES.map((row) => row.name);

const NOUAKCHOTT_BOROUGHS = new Set([
  "nouakchott nord",
  "nouakchott ouest",
  "nouakchott sud",
]);

/** Legacy region rows that were named after the city instead of the wilaya. */
const LEGACY_REGION_TO_WILAYA = {
  atar: "Adrar",
  kaedi: "Gorgol",
  nouadhibou: "Dakhlet Nouadhibou",
  rosso: "Trarza",
};

export function normalizeCityNameKey(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const ORDER_INDEX = new Map(
  MAJOR_OPERATING_CITIES.map((row, index) => [normalizeCityNameKey(row.name), index])
);

const MAJOR_ALIASES = new Map([
  ["kaedi", "kaedi"],
  ["aioun", "aioun"],
  ["aioun el atrouss", "aioun"],
  ["ayoun el atrous", "aioun"],
  ["selibaby", "selibaby"],
  ["zouerat", "zouerat"],
  ["zouerate", "zouerat"],
  ["nema", "nema"],
]);

export function operatingPlaceKind(name) {
  const key = operatingCityKey(name);
  const spec = MAJOR_OPERATING_CITIES.find((row) => operatingCityKey(row.name) === key);
  return spec?.kind || "city";
}

export function operatingCityLabel(name) {
  if (!name) return "";
  return operatingPlaceKind(name) === "village" ? `${name} (village)` : name;
}

export function isNouakchottBoroughName(name) {
  return NOUAKCHOTT_BOROUGHS.has(normalizeCityNameKey(name));
}

export function operatingCityKey(name) {
  const key = normalizeCityNameKey(name);
  if (!key) return null;
  if (isNouakchottBoroughName(name) || key.startsWith("nouakchott")) return "nouakchott";
  if (key.startsWith("aioun") || key.startsWith("ayoun")) return "aioun";
  if (MAJOR_ALIASES.has(key)) return MAJOR_ALIASES.get(key);
  if (ORDER_INDEX.has(key)) return key;
  return null;
}

/** True for an approved operating location. Boroughs and other towns are false. */
export function isMajorOperatingCityName(name) {
  // Borough rows collapse into Nouakchott but are not selectable labels themselves.
  if (isNouakchottBoroughName(name)) return false;
  const key = operatingCityKey(name);
  return key != null && ORDER_INDEX.has(key);
}

export function compareMajorCityNames(a, b) {
  const ka = operatingCityKey(a);
  const kb = operatingCityKey(b);
  const ia = ka != null ? ORDER_INDEX.get(ka) ?? 999 : 999;
  const ib = kb != null ? ORDER_INDEX.get(kb) ?? 999 : 999;
  if (ia !== ib) return ia - ib;
  return String(a || "").localeCompare(String(b || ""), undefined, { sensitivity: "base" });
}

function regionScore(cityRegion, approvedRegion) {
  const raw = normalizeCityNameKey(cityRegion);
  const approved = normalizeCityNameKey(approvedRegion);
  if (raw === approved) return 2;
  const mapped = LEGACY_REGION_TO_WILAYA[raw];
  return mapped && normalizeCityNameKey(mapped) === approved ? 1 : 0;
}

function pickOperationalRow(matches, approvedRegion) {
  const ranked = [...matches].sort((a, b) => {
    const aBorough = isNouakchottBoroughName(a?.name) ? 1 : 0;
    const bBorough = isNouakchottBoroughName(b?.name) ? 1 : 0;
    if (aBorough !== bBorough) return aBorough - bBorough;
    const aRegion = regionScore(a?.region, approvedRegion);
    const bRegion = regionScore(b?.region, approvedRegion);
    if (aRegion !== bRegion) return bRegion - aRegion;
    const aActive = a?.is_active === false ? 0 : 1;
    const bActive = b?.is_active === false ? 0 : 1;
    if (aActive !== bActive) return bActive - aActive;
    return Number(a?.id) - Number(b?.id);
  });
  return ranked[0];
}

/**
 * One row per approved operating city. Duplicate identifications collapse.
 * Nouakchott Nord, Ouest and Sud are not separate cities.
 * Nothing is deleted; non-matching rows are omitted from the returned list.
 */
export function collapseOperationalRegistry(cities, { includeInactive = true } = {}) {
  const list = Array.isArray(cities) ? cities : [];
  const groups = new Map();
  for (const city of list) {
    if (!includeInactive && city?.is_active === false) continue;
    const key = operatingCityKey(city?.name);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(city);
  }

  const rows = [];
  for (const spec of MAJOR_OPERATING_CITIES) {
    const key = normalizeCityNameKey(spec.name);
    const matches = groups.get(key) || [];
    if (!matches.length) continue;
    const pick = pickOperationalRow(matches, spec.region);
    const fromIds = Array.isArray(pick.hidden_duplicate_ids) ? pick.hidden_duplicate_ids.length : 0;
    rows.push({
      ...pick,
      name: spec.name,
      region: spec.region,
      place_kind: spec.kind || "city",
      registry_name: pick.registry_name || pick.name,
      registry_region: pick.registry_region || pick.region,
      hidden_duplicate_count: Math.max(matches.length - 1, fromIds, Number(pick.hidden_duplicate_count) || 0),
    });
  }
  return rows;
}

export function filterMajorOperatingLocationCities(cities) {
  return collapseOperationalRegistry(cities, { includeInactive: false });
}

/** Flatten `/cities/` grouped payload or a flat city array. */
export function flattenCityCatalog(data) {
  if (Array.isArray(data) && data.length && Array.isArray(data[0]?.cities)) {
    return data.flatMap((region) =>
      (region.cities || []).map((city) => ({
        ...city,
        region: city.region || region.name || region.region || "",
      }))
    );
  }
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.cities)) return data.cities;
  return Array.isArray(data) ? data : [];
}

/**
 * Selectable working-city options for Driver and Courier UIs.
 * Only principal regional cities; current non-principal city is preserved disabled.
 * Nouakchott is always kept when present; disabled with explanation when current.
 */
export function buildWorkingCitySelectOptions(
  cities,
  { currentCityName = "", currentCityId = null, disableCurrent = true } = {}
) {
  const flat = flattenCityCatalog(cities);
  const operating = filterMajorOperatingLocationCities(flat);
  const currentKey = operatingCityKey(currentCityName);
  const currentId = currentCityId != null && currentCityId !== "" ? String(currentCityId) : null;

  const options = operating.map((city) => {
    const value = String(city.id);
    const label = city.name;
    const isNouakchott = operatingCityKey(label) === "nouakchott";
    const sameById = currentId != null && value === currentId;
    const sameByName =
      currentKey != null && operatingCityKey(label) === currentKey;
    const isCurrent = sameById || sameByName;
    if (disableCurrent && isCurrent) {
      const disabledReason = isNouakchott
        ? "Nouakchott is already the current authorized working city"
        : "Already the current authorized working city";
      return {
        value,
        label,
        hint: city.region || "",
        description: disabledReason,
        disabled: true,
        disabledReason,
      };
    }
    return {
      value,
      label,
      hint: city.region || "",
      description: city.region || "",
    };
  });

  const hasCurrent =
    (currentId && options.some((opt) => opt.value === currentId)) ||
    (currentKey && options.some((opt) => operatingCityKey(opt.label) === currentKey));

  if (currentCityName && !hasCurrent && !isMajorOperatingCityName(currentCityName)) {
    const preserved =
      (currentId && flat.find((city) => String(city.id) === currentId)) ||
      flat.find((city) => operatingCityKey(city?.name) === currentKey) ||
      { id: currentId || "preserved", name: currentCityName };
    const disabledReason =
      "Current working city is not a principal regional city (preserved; choose a principal city to change)";
    options.push({
      value: String(preserved.id),
      label: preserved.name || currentCityName,
      hint: preserved.region || "",
      description: disabledReason,
      disabled: true,
      preserved: true,
      disabledReason,
    });
  }

  return options;
}

/** City options for Rider, Driver and Delivery selectors. */
export function operatingChoicesFromGroupedCities(data, currentId) {
  const flat = flattenCityCatalog(data);
  const operating = collapseOperationalRegistry(flat, { includeInactive: false });
  if (currentId == null || currentId === "") return operating;
  if (operating.some((city) => String(city.id) === String(currentId))) return operating;
  const current = flat.find((city) => String(city.id) === String(currentId));
  return current ? [...operating, { ...current, preserved: true }] : operating;
}
