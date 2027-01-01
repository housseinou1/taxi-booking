import i18n from "i18next";

/**
 * Safe translation helper for components that do not bind useTranslation().
 * Returns the translated string, or the provided fallback, or the key —
 * never undefined/empty, even before i18next init or under Jest mocks.
 */
export function tr(key, fallback) {
  try {
    const value = i18n.t(key, { defaultValue: fallback });
    if (value == null || value === "") return fallback ?? key;
    return value;
  } catch {
    return fallback ?? key;
  }
}

export default tr;
