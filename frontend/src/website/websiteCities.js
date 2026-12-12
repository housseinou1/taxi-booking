/**
 * Public city pages — one page per approved YALA operating city.
 *
 * Source of truth for the APPROVED city list is
 * `frontend/src/admin/city/majorOperatingCities.js` (MAJOR_OPERATING_CITIES).
 * The public copy lives in `./seo/cityPages.json` and is validated against that
 * list by `__tests__/websiteCities.test.js`, so this module can never advertise
 * a city the company does not operate in.
 *
 * URL namespace: `/taxi-<slug>`.
 * `/cities/…` is deliberately NOT used: nginx proxies `^/…|cities/|…/` to Django
 * for the cities API, so a `/cities/<slug>` marketing route would never reach
 * the website bundle.
 */

import company from "./seo/company.json";
import cityData from "./seo/cityPages.json";
import { MAJOR_OPERATING_CITIES } from "../admin/city/majorOperatingCities";

export const CITY_PATH_PREFIX = cityData.pathPrefix;
export const CITY_DATA_VERSION = cityData.version;

/** `/coverage` — the 13-city hub page. */
export const COVERAGE_HUB_PATH = company.coverage.hubPath;

/**
 * Public coverage pages stay the 13 wilaya capitals.
 * Toulel is an operational village and is not a separate marketing page.
 */
export const APPROVED_OPERATING_CITY_NAMES = MAJOR_OPERATING_CITIES
  .filter((row) => row.kind !== "village")
  .map((row) => row.name);

/** Ordered marketing pages, in the order the company presents its coverage. */
export const CITY_PAGES = cityData.cities.map((entry) => ({
  ...entry,
  path: `${CITY_PATH_PREFIX}${entry.slug}`,
}));

export const CITY_SLUGS = CITY_PAGES.map((city) => city.slug);

/** The 13 official city names in one sentence (used by static shells and llms.txt). */
export const CITY_LIST_SENTENCE = CITY_PAGES.map((city) => city.names.en).join(", ");

export function cityPath(slug) {
  return `${CITY_PATH_PREFIX}${slug}`;
}

export function getCityPageBySlug(slug) {
  if (!slug) return null;
  const wanted = String(slug).toLowerCase();
  return CITY_PAGES.find((city) => city.slug === wanted) || null;
}

/** `/taxi-nouadhibou` → city entry (null when the path is not a city page). */
export function getCityPageByPath(pathname) {
  const p = (pathname || "/").replace(/\/+$/, "") || "/";
  if (!p.startsWith(CITY_PATH_PREFIX)) return null;
  return getCityPageBySlug(p.slice(CITY_PATH_PREFIX.length));
}

export function pickLang(value, lang) {
  if (!value) return "";
  const l = lang === "fr" || lang === "ar" ? lang : "en";
  return value[l] || value.en || "";
}

/**
 * Page title. Always ends with the full official name so a search or AI engine
 * never sees the shortened "YALA Technologies" form.
 */
export function cityPageTitle(city, lang) {
  const name = pickLang(city.names, lang);
  const brand = pickLang(company.company.nameByLang, lang);
  if (lang === "fr") return `Taxi à ${name} | YALA Rider, Driver et livraison — ${brand}`;
  if (lang === "ar") return `تاكسي في ${name} | يالا رايدر ودرايفر وديليفري — ${brand}`;
  return `Taxi in ${name} | YALA Rider, Driver & Delivery — ${brand}`;
}

/** Visible H1 of a city page (keyword-led, city-specific). */
export function cityPageH1(city, lang) {
  const name = pickLang(city.names, lang);
  if (lang === "fr") return `Taxi et livraison à ${name}`;
  if (lang === "ar") return `التاكسي والتوصيل في ${name}`;
  return `Taxi and delivery in ${name}`;
}

export function cityPageDescription(city, lang) {
  const name = pickLang(city.names, lang);
  const region = pickLang(city.region, lang);
  const country = pickLang(company.company.country, lang);
  if (lang === "fr") {
    return `${name} (région du ${region}) fait partie des 13 villes d'exploitation approuvées de YALA Technologies – Mauritanie. Courses avec YALA Rider, chauffeurs avec YALA Driver, colis avec YALA Delivery. Statut confirmé ville par ville.`;
  }
  if (lang === "ar") {
    return `${name} (ولاية ${region}) إحدى المدن الثلاث عشرة المعتمدة للعمل لدى يالا تكنولوجيز – موريتانيا. رحلات عبر يالا رايدر، وسائقون عبر يالا درايفر، وطرود عبر يالا ديليفري في ${country}. تُؤكَّد حالة الخدمة مدينةً بمدينة.`;
  }
  return `${name} (${region} region, ${country}) is one of the 13 approved operating cities of YALA Technologies – Mauritania. Taxi rides with YALA Rider, driver onboarding with YALA Driver and parcel delivery with YALA Delivery. Service status is confirmed city by city.`;
}

/** First body paragraph: the city's factual role plus the company's shared context. */
export function cityPageIntro(city, lang) {
  return `${pickLang(city.names, lang)} is ${pickLang(city.role, lang)}. ${pickLang(city.note, lang)}`;
}

/** Explains the three products in the context of one city. */
export function cityServicesIntro(city, lang) {
  const name = pickLang(city.names, lang);
  if (lang === "fr") {
    return `YALA Technologies – Mauritanie relie passagers, chauffeurs indépendants et coursiers à ${name} au moyen de trois applications : YALA Rider pour réserver un taxi, YALA Driver pour les chauffeurs partenaires et YALA Delivery pour l'envoi de colis.`;
  }
  if (lang === "ar") {
    return `تربط يالا تكنولوجيز – موريتانيا الركاب والسائقين المستقلين وشركاء التوصيل في ${name} عبر ثلاثة تطبيقات: يالا رايدر لحجز سيارة أجرة، ويالا درايفر للسائقين الشركاء، ويالا ديليفري لإرسال الطرود.`;
  }
  return `YALA Technologies – Mauritania connects passengers, independent drivers and couriers in ${name} through three applications: YALA Rider to book a taxi, YALA Driver for partner drivers and YALA Delivery for sending parcels.`;
}

export default CITY_PAGES;
