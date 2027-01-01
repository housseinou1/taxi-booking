/**
 * Working-city guidance for YALA Driver.
 *
 * A driver whose ``authapp.User.city`` is empty cannot accept city-scoped rides:
 * the backend rejects the accept with ``code: "driver_city_missing"``. Ride
 * offers are no longer sent to those accounts, so the app must explain the
 * situation up front instead of letting the driver discover it by tapping
 * Accept on a stale offer.
 */

import { tr } from "../i18nText";

export function getDriverCityMissingMessage() {
  return tr(
    "ui.driver_city_missing_banner",
    "Your working city isn't set, so ride requests can't be offered to you. Contact YALA support to have your operating city assigned."
  );
}

/**
 * True when the driver has no registered operating (working) city.
 *
 * ``/drivers/me/`` returns ``city`` (registry id or null), ``city_name`` and,
 * since the fix, an explicit ``city_missing`` flag. Older payloads only have
 * ``city``, so both are supported. Payloads that do not describe a city at all
 * (e.g. the public driver serializer) are treated as "unknown", not missing.
 */
export function isDriverCityMissing(profile) {
  if (!profile || typeof profile !== "object") return false;
  if (profile.city_missing === true) return true;
  if ("city" in profile) return profile.city === null || profile.city === "";
  return false;
}
