import { useMemo } from "react";

import { useOptionalPermissions } from "../permissions/PermissionContext";
import {
  MAJOR_OPERATING_CITY_NAMES,
  operatingCityKey,
  PRINCIPAL_WORKING_CITY_NAMES,
} from "./majorOperatingCities";

export const ALL_CITIES_VALUE = "";
export const UNASSIGNED_CITY_VALUE = "__unassigned__";
export const NATIONAL_OVERVIEW_VALUE = "__national__";

function filterAuthorizedNames(names, permissions) {
  if (
    !permissions ||
    permissions.elevated ||
    permissions.role === "ceo" ||
    permissions.national_city_access === true
  ) {
    return names;
  }
  const allowed = Array.isArray(permissions.authorized_city_names)
    ? permissions.authorized_city_names
    : permissions.assigned_city?.name
      ? [permissions.assigned_city.name]
      : null;
  if (!allowed) return names;
  const allowedKeys = new Set(allowed.map((name) => operatingCityKey(name)).filter(Boolean));
  return names.filter((name) => allowedKeys.has(operatingCityKey(name)));
}

/** 13 principal cities for Driver/Courier working-city selectors. */
export function officialCityNamesForAccess(permissions) {
  return filterAuthorizedNames(PRINCIPAL_WORKING_CITY_NAMES, permissions);
}

/** All 14 approved operating locations (includes Toulel) for Admin City Performance. */
export function operatingCityNamesForAccess(permissions) {
  return filterAuthorizedNames(MAJOR_OPERATING_CITY_NAMES, permissions);
}

export function officialCityFilterOptions(permissions) {
  return [
    { value: ALL_CITIES_VALUE, label: "All cities" },
    { value: UNASSIGNED_CITY_VALUE, label: "Unassigned city" },
    ...officialCityNamesForAccess(permissions).map((name) => ({ value: name, label: name })),
  ];
}

export function useOfficialCityFilterOptions() {
  const permissions = useOptionalPermissions()?.permissions;
  return useMemo(() => officialCityFilterOptions(permissions), [permissions]);
}

export function recordMatchesCity(recordCity, selected) {
  if (!selected) return true;
  if (selected === UNASSIGNED_CITY_VALUE) return !String(recordCity || "").trim();
  const selectedKey = operatingCityKey(selected);
  const recordKey = operatingCityKey(recordCity);
  if (selectedKey && recordKey) return selectedKey === recordKey;
  return String(recordCity || "").trim().toLowerCase() === String(selected).trim().toLowerCase();
}
