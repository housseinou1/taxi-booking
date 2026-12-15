/**
 * Public marketing site SEO: titles, meta, canonical, hreflang and JSON-LD.
 *
 * Source of truth: `./seo/company.json`, `./seo/pages.json`, `./seo/cityPages.json`.
 * The same files drive the static shells written by
 * `frontend/scripts/generate-seo-shells.js`, so served HTML and React output agree.
 *
 * Rules: exactly ONE Organization (@id #organization) inside ONE `@graph`
 * (#yala-jsonld-graph); the four products as `Brand` nodes (YALA Rider, Driver,
 * Delivery + the independent YALA Zawaj platform); only verified facts (no legal
 * name, social handle, rating, price or unverified app); per-page canonical plus
 * en/fr/ar/x-default alternates.
 */

import companyData from "./seo/company.json";
import pagesData from "./seo/pages.json";
import { WEBSITE_I18N } from "./websiteI18n";
import { CITY_PAGES, cityPageDescription, cityPageH1, cityPageTitle, pickLang } from "./websiteCities";

const SITE = companyData.site.origin;
const COMPANY = companyData.company;
const ORG_ID = `${SITE}/#organization`;
const FOUNDER_ID = `${SITE}/#founder`;
const WEBSITE_ID = `${SITE}/#website`;
const LANGS = ["en", "fr", "ar"];

/**
 * Public SEO scope.
 * YALA Zawaj is currently EXCLUDED from public SEO and AI-search output by CEO
 * instruction. Its full definition stays in company.json so no work is lost; it
 * is re-enabled by removing `"includeInPublicSeo": false` from that platform and
 * from its contact channel. Nothing is deleted.
 */
const publicPlatforms = () =>
  (companyData.platforms || []).filter((platform) => platform.includeInPublicSeo !== false);
const publicChannels = () =>
  (COMPANY.channels || []).filter((channel) => channel.includeInPublicSeo !== false);

export const GRAPH_SCRIPT_ID = "yala-jsonld-graph";
export const SITE_ORIGIN = SITE;

const normLang = (lang) => (LANGS.includes(lang) ? lang : "en");
const pageByKey = (key) =>
  pagesData.pages.find((page) => page.key === key) || pagesData.pages[0];

/** Absolute canonical for a path (accepts a ready-made absolute URL too). */
export function canonicalFor(path) {
  const raw = String(path || "/");
  const pathOnly = raw.startsWith(SITE) ? raw.slice(SITE.length) || "/" : raw;
  const clean = pathOnly.replace(/\/+$/, "");
  return clean ? `${SITE}${clean}` : `${SITE}/`;
}

/** `/about` → `…/about?lang=fr`; x-default → the bare URL. */
export function alternateFor(path, lang) {
  const base = canonicalFor(path);
  return !lang || lang === "x-default" ? base : `${base}?lang=${lang}`;
}

function upsertMeta(name, content, attr = "name") {
  if (!content) return;
  let el = document.querySelector(`meta[${attr}="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel, href, hreflang) {
  if (!href) return;
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.querySelector(selector);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    if (hreflang) el.setAttribute("hreflang", hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function upsertJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

export function postalAddress() {
  const a = COMPANY.address;
  const address = {
    "@type": "PostalAddress",
    streetAddress: a.streetAddress,
    addressLocality: a.addressLocality,
    addressRegion: a.addressRegion,
    addressCountry: a.addressCountry,
  };
  // A postal box is published only when the CEO confirms it is current.
  if (a.postOfficeBoxNumber) address.postOfficeBoxNumber = a.postOfficeBoxNumber;
  return address;
}

export function cityAreaNodes() {
  return CITY_PAGES.map((city) => ({
    "@type": "City",
    name: city.names.en,
    alternateName: city.aliases,
    containedInPlace: { "@type": "Country", name: COMPANY.country.en },
  }));
}

/** Four products: the three published apps + the independent YALA Zawaj platform. */
export function brandNodes() {
  const apps = COMPANY.apps
    .filter((app) => app.published)
    .map((app) => ({ "@type": "Brand", name: app.name, url: `${SITE}${app.path}` }));
  const platforms = publicPlatforms().map((platform) => ({
    "@type": "Brand",
    name: platform.name,
    url: platform.url,
  }));
  return [...apps, ...platforms];
}

/** YALA Zawaj is a separate website: its own WebSite node, published by this company. */
export function platformWebSiteNodes(lang) {
  const l = normLang(lang);
  return publicPlatforms().map((platform) => ({
    "@type": "WebSite",
    "@id": `${platform.url}#website`,
    url: platform.url,
    name: platform.name,
    alternateName: [`${platform.name} Mauritania`, platform.arabicName],
    description: pickLang(platform.description, l),
    inLanguage: platform.inLanguage,
    publisher: { "@id": ORG_ID },
  }));
}

/** The matrimonial service: no prices and no app link, because neither is public. */
export function platformServiceNodes(lang) {
  const l = normLang(lang);
  return publicPlatforms().map((platform) => ({
    "@type": "Service",
    "@id": `${platform.url}#service-${platform.key}`,
    name: platform.name,
    serviceType: platform.serviceType,
    description: pickLang(platform.description, l),
    url: platform.url,
    provider: { "@id": ORG_ID },
    areaServed: { "@type": "Country", name: COMPANY.country.en },
    availableLanguage: platform.inLanguage,
  }));
}

/**
 * Official contact channels as ContactPoint nodes (JSON-LD).
 * Data lives in company.json → channels: local telephone + email, the international
 * WhatsApp line, and the YALA Zawaj support mailbox (separate platform, separate inbox).
 */
export function contactPointNodes(lang) {
  const l = normLang(lang);
  return publicChannels().map((channel) => {
    const node = { "@type": "ContactPoint", contactType: channel.contactType };
    if (channel.telephone) node.telephone = channel.telephone;
    if (channel.email) node.email = channel.email;
    if (channel.url) node.url = channel.url;
    if (channel.availableLanguage) node.availableLanguage = channel.availableLanguage;
    if (channel.areaServedCountry) {
      node.areaServed = { "@type": "Country", name: channel.areaServedCountry };
    } else if (channel.areaServedText) {
      node.areaServed = channel.areaServedText;
    }
    if (channel.name) node.name = pickLang(channel.name, l);
    return node;
  });
}

/**
 * Verified official profiles of the company, for Organization.sameAs.
 * Only the Facebook Page has been confirmed (its permanent URL was read from the
 * Page's own canonical/og:url). No other social handle is known, so none is
 * invented here — sameAs must never contain a guessed or unverified profile.
 */
export function officialProfiles() {
  return [COMPANY.social && COMPANY.social.facebook].filter(Boolean);
}

export function organizationNode(lang) {
  const l = normLang(lang);
  const profiles = officialProfiles();
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: COMPANY.name,
    alternateName: COMPANY.alternativeNames,
    sameAs: profiles,
    url: `${SITE}/`,
    logo: {
      "@type": "ImageObject",
      url: `${SITE}${COMPANY.assets.logo}`,
      width: COMPANY.assets.logoWidth,
      height: COMPANY.assets.logoHeight,
      caption: COMPANY.name,
    },
    image: `${SITE}${COMPANY.assets.ogImage}`,
    description: COMPANY.description[l],
    email: COMPANY.email.support,
    telephone: COMPANY.phone.e164,
    // No founder/Person reference: the corporate office represents the executive.
    brand: brandNodes(),
    address: postalAddress(),
    knowsLanguage: COMPANY.languages,
    areaServed: [{ "@type": "Country", name: COMPANY.country.en }, ...cityAreaNodes()],
    contactPoint: contactPointNodes(l),
  };
}

/**
 * No Person node is published. Executive references use the corporate office
 * ("Office of the CEO" / "Direction Générale" / "الإدارة العامة") per the CEO
 * privacy requirement, so no individual is promoted through structured data.
 */
export function founderNode() {
  return null;
}

export function websiteNode() {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    url: `${SITE}/`,
    name: COMPANY.name,
    publisher: { "@id": ORG_ID },
    inLanguage: COMPANY.languages,
    description: COMPANY.description.en,
  };
}

export function serviceNodes() {
  return Object.keys(companyData.services).map((key) => {
    const service = companyData.services[key];
    return {
      "@type": "Service",
      "@id": `${SITE}/#service-${key}`,
      name: service.name,
      serviceType: service.serviceType,
      description: service.description.en,
      url: `${SITE}${service.path}`,
      provider: { "@id": ORG_ID },
      areaServed: [{ "@type": "Country", name: COMPANY.country.en }, ...cityAreaNodes()],
    };
  });
}

/** Both stores verified 2026-12-04. YALA Zawaj has no published app and is not declared. */
export function appNodes() {
  return COMPANY.apps
    .filter((app) => app.published)
    .map((app) => ({
      "@type": "SoftwareApplication",
      "@id": `${SITE}/#app-${app.key}`,
      name: app.name,
      applicationCategory: app.applicationCategory,
      operatingSystem: "Android, iOS",
      url: `${SITE}${app.path}`,
      installUrl: app.playUrl,
      sameAs: [app.appStoreUrl],
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "MRU",
        availability: "https://schema.org/InStock",
      },
      provider: { "@id": ORG_ID },
      publisher: { "@id": ORG_ID },
    }));
}

/* ------------------------------- page copy -------------------------------- */

export function resolvePage(route, lang, citySlug) {
  const l = normLang(lang);

  if (citySlug) {
    const city = CITY_PAGES.find((row) => row.slug === citySlug);
    if (city) {
      return {
        key: `city:${city.slug}`,
        path: city.path,
        title: cityPageTitle(city, l),
        description: cityPageDescription(city, l),
        h1: cityPageH1(city, l),
        lang: l,
        city,
      };
    }
  }

  const page = pageByKey(route);
  return {
    key: page.key,
    path: page.path,
    title: pickLang(page.title, l),
    description: pickLang(page.description, l),
    h1: pickLang(page.h1, l),
    lang: l,
    city: null,
  };
}

function navLabel(lang, key, fallback) {
  const dict = WEBSITE_I18N[lang] || WEBSITE_I18N.en;
  return dict[key] !== undefined ? dict[key] : fallback;
}

export function breadcrumbTrail(page, lang) {
  const home = { name: navLabel(lang, "navHome", "Home"), path: "/" };
  const coverage = {
    name: pickLang(companyData.labels.coverageShort || companyData.labels.coverageTitle, lang),
    path: companyData.coverage.hubPath,
  };
  if (page.city) {
    return [home, coverage, { name: pickLang(page.city.names, lang), path: page.city.path }];
  }
  if (page.key === "home") return [home];
  if (page.key === "coverage") return [home, { name: coverage.name, path: coverage.path }];
  return [home, { name: pickLang(pageByKey(page.key).h1, lang), path: page.path }];
}

function breadcrumbNode(page, lang) {
  const canonical = canonicalFor(page.path);
  return {
    "@type": "BreadcrumbList",
    "@id": `${canonical}#breadcrumb`,
    itemListElement: breadcrumbTrail(page, lang).map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: canonicalFor(crumb.path),
    })),
  };
}

function webPageNode(page, lang) {
  const canonical = canonicalFor(page.path);
  return {
    "@type": "WebPage",
    "@id": `${canonical}#webpage`,
    url: canonical,
    name: page.title,
    description: page.description,
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": ORG_ID },
    inLanguage: lang,
    primaryImageOfPage: {
      "@type": "ImageObject",
      url: `${SITE}${COMPANY.assets.ogImage}`,
      width: COMPANY.assets.ogImageWidth,
      height: COMPANY.assets.ogImageHeight,
    },
    breadcrumb: { "@id": `${canonical}#breadcrumb` },
  };
}

function cityNodes(page, lang) {
  const canonical = canonicalFor(page.path);
  const placeId = `${canonical}#place`;
  const cityName = pickLang(page.city.names, lang);
  const place = {
    "@type": "Place",
    "@id": placeId,
    name: cityName,
    address: {
      "@type": "PostalAddress",
      addressRegion: pickLang(page.city.region, lang),
      addressCountry: COMPANY.countryCode,
    },
    containedInPlace: { "@type": "Country", name: COMPANY.country.en },
  };
  const services = Object.keys(companyData.services).map((key) => {
    const service = companyData.services[key];
    return {
      "@type": "Service",
      "@id": `${canonical}#service-${key}`,
      name: `${service.name} — ${cityName}`,
      serviceType: service.serviceType,
      description: pickLang(service.description, lang),
      url: `${SITE}${service.path}`,
      provider: { "@id": ORG_ID },
      areaServed: { "@id": placeId },
    };
  });
  return [place, ...services];
}

function coverageNodes() {
  return [
    {
      "@type": "ItemList",
      "@id": `${SITE}${companyData.coverage.hubPath}#cities`,
      name: pickLang(companyData.labels.coverageTitle, "en"),
      numberOfItems: CITY_PAGES.length,
      itemListElement: CITY_PAGES.map((city, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: city.names.en,
        url: canonicalFor(city.path),
      })),
    },
  ];
}

/** FAQPage only where the questions are visibly rendered (support page). */
function faqNode(lang) {
  const dict = WEBSITE_I18N[lang] || WEBSITE_I18N.en;
  const questions = [];
  for (let i = 1; i <= 4; i += 1) {
    const q = dict[`faq${i}q`];
    const a = dict[`faq${i}a`];
    if (q && a) {
      questions.push({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      });
    }
  }
  if (!questions.length) return null;
  return {
    "@type": "FAQPage",
    "@id": `${canonicalFor("/website/support")}#faq`,
    mainEntity: questions,
  };
}

export function buildPageGraph(page, lang) {
  const nodes = [
    organizationNode(lang),
    ...[founderNode()].filter(Boolean),
    websiteNode(),
    ...platformWebSiteNodes(lang),
    ...serviceNodes(),
    ...platformServiceNodes(lang),
    ...appNodes(),
    webPageNode(page, lang),
    breadcrumbNode(page, lang),
  ];
  if (page.city) nodes.push(...cityNodes(page, lang));
  if (page.key === "coverage") nodes.push(...coverageNodes());
  if (page.key === "support") {
    const faq = faqNode(lang);
    if (faq) nodes.push(faq);
  }
  return { "@context": "https://schema.org", "@graph": nodes };
}

function setOgAlternates(locales) {
  document
    .querySelectorAll('meta[property="og:locale:alternate"]')
    .forEach((el) => el.remove());
  locales.forEach((locale) => {
    const el = document.createElement("meta");
    el.setAttribute("property", "og:locale:alternate");
    el.setAttribute("content", locale);
    document.head.appendChild(el);
  });
}

/**
 * Applies the full head for a marketing route or a city page.
 * @returns {{page: object, graph: object}}
 */
export function applyWebsiteSeo(route, lang = "en", options = {}) {
  const l = normLang(lang);
  const page = resolvePage(route, l, options.citySlug);
  const canonical = canonicalFor(page.path);
  const brand = pickLang(COMPANY.nameByLang, l);
  const ogImage = `${SITE}${COMPANY.assets.ogImage}`;
  const ogLocale = l === "fr" ? "fr_MR" : l === "ar" ? "ar_MR" : "en_US";
  const otherLocales = LANGS.filter((code) => code !== l).map((code) =>
    code === "fr" ? "fr_MR" : code === "ar" ? "ar_MR" : "en_US"
  );

  document.documentElement.lang = l;
  document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
  // The public website tab is the parent company in the selected language.
  // Product pages keep their own descriptions; they do not rename the company site.
  document.title = brand;

  upsertMeta("description", page.description);
  upsertMeta("robots", "index, follow");
  upsertMeta("application-name", brand);
  upsertLink("canonical", canonical);

  LANGS.forEach((code) => upsertLink("alternate", alternateFor(page.path, code), code));
  upsertLink("alternate", alternateFor(page.path, "x-default"), "x-default");

  upsertMeta("og:site_name", brand, "property");
  upsertMeta("og:type", "website", "property");
  upsertMeta("og:url", canonical, "property");
  upsertMeta("og:title", brand, "property");
  upsertMeta("og:description", page.description, "property");
  upsertMeta("og:image", ogImage, "property");
  upsertMeta("og:image:width", String(COMPANY.assets.ogImageWidth), "property");
  upsertMeta("og:image:height", String(COMPANY.assets.ogImageHeight), "property");
  upsertMeta("og:image:alt", `${brand} — official logo`, "property");
  upsertMeta("og:locale", ogLocale, "property");
  setOgAlternates(otherLocales);

  // No twitter:site — no X/Twitter handle has been verified for this company.
  upsertMeta("twitter:card", "summary_large_image");
  upsertMeta("twitter:title", brand);
  upsertMeta("twitter:description", page.description);
  upsertMeta("twitter:image", ogImage);
  upsertMeta("twitter:image:alt", `${brand} — official logo`);

  const graph = buildPageGraph(page, l);
  upsertJsonLd(GRAPH_SCRIPT_ID, graph);

  return { page, graph };
}

export default applyWebsiteSeo;
