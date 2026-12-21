#!/usr/bin/env node
/**
 * generate-seo-shells.js
 * ---------------------------------------------------------------------------
 * Writes the HTML a crawler sees BEFORE React runs.
 *
 * The production site is a single-page app: without this script every public URL
 * serves the identical `index.html` head (one title, one canonical for 10 pages),
 * so Google Images, Bing, OAI-SearchBot, ClaudeBot and Perplexity can only read
 * the homepage. This script writes a real static shell per public URL:
 *
 *     build/about/index.html          /about
 *     build/coverage/index.html       /coverage
 *     build/taxi-nouakchott/index.html /taxi-nouakchott   (13 cities)
 *     ...
 *
 * Each shell keeps the CRA asset tags of the built index.html (so React still
 * boots normally) but carries its own title, description, canonical, hreflang,
 * Open Graph, JSON-LD graph and a crawlable <noscript> company block.
 *
 * nginx must serve `/route` from `/route/index.html` — see
 * `try_files $uri $uri/index.html $uri/ /index.html;` in nginx/nginx.conf.
 *
 * Usage
 *   node scripts/generate-seo-shells.js                 # shells into ./build
 *   node scripts/generate-seo-shells.js --sitemap       # (re)write public/sitemap.xml
 *   node scripts/generate-seo-shells.js --base <html> --out <dir>   # explicit dirs
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SEO_DIR = path.join(ROOT, "src", "website", "seo");
const PUBLIC_DIR = path.join(ROOT, "public");

const companyData = require(path.join(SEO_DIR, "company.json"));
const pagesData = require(path.join(SEO_DIR, "pages.json"));
const cityData = require(path.join(SEO_DIR, "cityPages.json"));

const COMPANY = companyData.company;
const SITE = companyData.site.origin;
const LANGS = ["en", "fr", "ar"];
const ORG_ID = `${SITE}/#organization`;

/**
 * Public SEO scope. YALA Zawaj is currently EXCLUDED from public SEO/AI output by
 * CEO instruction. Its definition is preserved in company.json and re-enabled by
 * removing `"includeInPublicSeo": false`. Kept identical to websiteSeo.js so the
 * static shells and the React runtime never disagree.
 */
const publicPlatforms = () =>
  (companyData.platforms || []).filter((platform) => platform.includeInPublicSeo !== false);
const publicChannels = () =>
  (COMPANY.channels || []).filter((channel) => channel.includeInPublicSeo !== false);
const FOUNDER_ID = `${SITE}/#founder`;
const WEBSITE_ID = `${SITE}/#website`;
const LAST_MOD = pagesData.version;
const CITY_PATH_PREFIX = cityData.pathPrefix;

const CITIES = cityData.cities.map((city) => ({
  ...city,
  path: `${CITY_PATH_PREFIX}${city.slug}`,
}));

function langOf(value, lang) {
  if (!value) return "";
  return value[lang] || value.en || "";
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function canonicalFor(routePath) {
  const raw = String(routePath || "/");
  const pathOnly = raw.startsWith(SITE) ? raw.slice(SITE.length) || "/" : raw;
  const clean = pathOnly.replace(/\/+$/, "");
  return clean ? `${SITE}${clean}` : `${SITE}/`;
}

function alternateFor(routePath, lang) {
  const base = canonicalFor(routePath);
  if (!lang || lang === "x-default") return base;
  return `${base}?lang=${lang}`;
}

/* -------------------------------------------------------------------------- */
/* Copy for each public URL                                                   */
/* -------------------------------------------------------------------------- */

function cityTitle(city, lang) {
  const name = langOf(city.names, lang);
  const brand = langOf(COMPANY.nameByLang, lang);
  if (lang === "fr") return `Taxi à ${name} | YALA Rider, Driver et livraison — ${brand}`;
  if (lang === "ar") return `تاكسي في ${name} | يالا رايدر ودرايفر وديليفري — ${brand}`;
  return `Taxi in ${name} | YALA Rider, Driver & Delivery — ${brand}`;
}

function cityDescription(city, lang) {
  const name = langOf(city.names, lang);
  const region = langOf(city.region, lang);
  const country = langOf(COMPANY.country, lang);
  if (lang === "fr") {
    return `${name} (région du ${region}) fait partie des 13 villes d'exploitation approuvées de YALA Technologies – Mauritanie. Courses avec YALA Rider, chauffeurs avec YALA Driver, colis avec YALA Delivery. Statut confirmé ville par ville.`;
  }
  if (lang === "ar") {
    return `${name} (ولاية ${region}) إحدى المدن الثلاث عشرة المعتمدة للعمل لدى يالا تكنولوجيز – موريتانيا. رحلات عبر يالا رايدر، وسائقون عبر يالا درايفر، وطرود عبر يالا ديليفري في ${country}. تُؤكَّد حالة الخدمة مدينةً بمدينة.`;
  }
  return `${name} (${region} region, ${country}) is one of the 13 approved operating cities of YALA Technologies – Mauritania. Taxi rides with YALA Rider, driver onboarding with YALA Driver and parcel delivery with YALA Delivery. Service status is confirmed city by city.`;
}

function cityIntro(city, lang) {
  return `${langOf(city.names, lang)} is ${langOf(city.role, lang)}. ${langOf(city.note, lang)}`;
}

function pageByKey(key) {
  return pagesData.pages.find((page) => page.key === key) || pagesData.pages[0];
}

/** Every generated URL, in one list. English is the default shell language. */
function shellRoutes() {
  const routes = [];
  pagesData.pages.forEach((page) => {
    if (page.path === "/") return; // the homepage shell is public/index.html
    routes.push({
      kind: page.key === "coverage" ? "coverage" : "page",
      path: page.path,
      key: page.key,
      title: langOf(page.title, "en"),
      description: langOf(page.description, "en"),
      h1: langOf(page.h1, "en"),
    });
  });
  CITIES.forEach((city) => {
    routes.push({
      kind: "city",
      path: city.path,
      key: `city:${city.slug}`,
      city,
      title: cityTitle(city, "en"),
      description: cityDescription(city, "en"),
      h1: `Taxi and delivery in ${city.names.en}`,
    });
  });
  return routes;
}

/* -------------------------------------------------------------------------- */
/* JSON-LD graph (mirrors src/website/websiteSeo.js — structural parity is     */
/* asserted by __tests__/seoShells.test.js)                                   */
/* -------------------------------------------------------------------------- */

function cityAreaNodes() {
  return CITIES.map((city) => ({
    "@type": "City",
    name: city.names.en,
    alternateName: city.aliases,
    containedInPlace: { "@type": "Country", name: COMPANY.country.en },
  }));
}

function postalAddress() {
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

/** Official contact channels (ContactPoint) — mirrors src/website/websiteSeo.js. */
function contactPointNodes(lang) {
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
    if (channel.name) node.name = langOf(channel.name, lang);
    return node;
  });
}

function organizationNode(lang) {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: COMPANY.name,
    alternateName: COMPANY.alternativeNames,
    url: `${SITE}/`,
    // Verified official profiles only. Kept identical to websiteSeo.js so the
    // static shells and the React runtime never disagree about sameAs.
    sameAs: [COMPANY.social && COMPANY.social.facebook].filter(Boolean),
    logo: {
      "@type": "ImageObject",
      url: `${SITE}${COMPANY.assets.logo}`,
      width: COMPANY.assets.logoWidth,
      height: COMPANY.assets.logoHeight,
      caption: COMPANY.name,
    },
    image: `${SITE}${COMPANY.assets.ogImage}`,
    description: langOf(COMPANY.description, lang),
    email: COMPANY.email.support,
    telephone: COMPANY.phone.e164,
    // No founder/Person reference: the corporate office represents the executive.
    brand: brandNodes(),
    address: postalAddress(),
    knowsLanguage: COMPANY.languages,
    areaServed: [{ "@type": "Country", name: COMPANY.country.en }, ...cityAreaNodes()],
    contactPoint: contactPointNodes(lang),
  };
}

/** The published applications as Brand nodes. */
function brandNodes() {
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

function platformWebSiteNodes(lang) {
  return publicPlatforms().map((platform) => ({
    "@type": "WebSite",
    "@id": `${platform.url}#website`,
    url: platform.url,
    name: platform.name,
    alternateName: [`${platform.name} Mauritania`, platform.arabicName],
    description: langOf(platform.description, lang),
    inLanguage: platform.inLanguage,
    publisher: { "@id": ORG_ID },
  }));
}

function platformServiceNodes(lang) {
  return publicPlatforms().map((platform) => ({
    "@type": "Service",
    "@id": `${platform.url}#service-${platform.key}`,
    name: platform.name,
    serviceType: platform.serviceType,
    description: langOf(platform.description, lang),
    url: platform.url,
    provider: { "@id": ORG_ID },
    areaServed: { "@type": "Country", name: COMPANY.country.en },
    availableLanguage: platform.inLanguage,
  }));
}

/**
 * No Person node is published: executive references use the corporate office so
 * no individual is promoted through structured data (CEO privacy requirement).
 */
function founderNode() {
  return null;
}

function websiteNode() {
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

function serviceNodes() {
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

function appNodes() {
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

function baseNodes(lang) {
  return [
    organizationNode(lang),
    ...[founderNode()].filter(Boolean),
    websiteNode(),
    ...platformWebSiteNodes(lang),
    ...serviceNodes(),
    ...platformServiceNodes(lang),
    ...appNodes(),
  ];
}

function breadcrumbTrail(route, lang) {
  const home = { name: "Home", path: "/" };
  if (route.kind === "city") {
    return [
      home,
      { name: langOf(companyData.labels.coverageShort, lang), path: companyData.coverage.hubPath },
      { name: langOf(route.city.names, lang), path: route.city.path },
    ];
  }
  if (route.kind === "coverage") {
    return [
      home,
      { name: langOf(companyData.labels.coverageShort, lang), path: companyData.coverage.hubPath },
    ];
  }
  return [home, { name: route.h1, path: route.path }];
}

function graphForRoute(route, lang) {
  const canonical = canonicalFor(route.path);

  const webPage = {
    "@type": "WebPage",
    "@id": `${canonical}#webpage`,
    url: canonical,
    name: route.title,
    description: route.description,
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

  const breadcrumb = {
    "@type": "BreadcrumbList",
    "@id": `${canonical}#breadcrumb`,
    itemListElement: breadcrumbTrail(route, lang).map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: canonicalFor(crumb.path),
    })),
  };

  const nodes = [...baseNodes(lang), webPage, breadcrumb];

  if (route.kind === "city") {
    const placeId = `${canonical}#place`;
    const cityName = langOf(route.city.names, lang);
    nodes.push({
      "@type": "Place",
      "@id": placeId,
      name: cityName,
      address: {
        "@type": "PostalAddress",
        addressRegion: langOf(route.city.region, lang),
        addressCountry: COMPANY.countryCode,
      },
      containedInPlace: { "@type": "Country", name: COMPANY.country.en },
    });
    Object.keys(companyData.services).forEach((key) => {
      const service = companyData.services[key];
      nodes.push({
        "@type": "Service",
        "@id": `${canonical}#service-${key}`,
        name: `${service.name} — ${cityName}`,
        serviceType: service.serviceType,
        description: langOf(service.description, lang),
        url: `${SITE}${service.path}`,
        provider: { "@id": ORG_ID },
        areaServed: { "@id": placeId },
      });
    });
  }

  if (route.kind === "coverage") {
    nodes.push({
      "@type": "ItemList",
      "@id": `${SITE}${companyData.coverage.hubPath}#cities`,
      name: langOf(companyData.labels.coverageTitle, "en"),
      numberOfItems: CITIES.length,
      itemListElement: CITIES.map((city, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: city.names.en,
        url: canonicalFor(city.path),
      })),
    });
  }

  return { "@context": "https://schema.org", "@graph": nodes };
}

/* -------------------------------------------------------------------------- */
/* HTML rendering                                                             */
/* -------------------------------------------------------------------------- */

function cityListHtml() {
  return [
    "<ul>",
    ...CITIES.map(
      (city) =>
        `      <li><a href="${city.path}">${esc(city.names.en)}</a> — ${esc(
          city.region.en
        )} (${esc(city.names.ar)})</li>`
    ),
    "    </ul>",
  ].join("\n");
}

function appListHtml() {
  return COMPANY.apps
    .filter((app) => app.published)
    .map(
      (app) =>
        `<li>${esc(app.name)} (${esc(app.audience.en)}): <a href="${app.playUrl}">Google Play</a> · <a href="${app.appStoreUrl}">App Store</a></li>`
    )
    .join("\n      ");
}

/** Crawlable company facts for engines that do not execute JavaScript. */
function noscriptBlock(route, options = {}) {
  const { wrap = true } = options;
  const heading = route ? esc(route.title) : esc(COMPANY.name);
  const inner = `    <h1>${heading}</h1>
    <p>${esc(COMPANY.description.en)}</p>
    <p>${esc(COMPANY.status.en)}</p>
    <h2>Official company</h2>
    <ul>
      <li>Official name: ${esc(COMPANY.name)}</li>
      <li>Arabic name: ${esc(COMPANY.arabicName)}</li>
      ${COMPANY.founder ? `<li>Founder &amp; CEO: ${esc(COMPANY.founder)} (${esc(COMPANY.founderJobTitle.en)})</li>` : ""}
      <li>Head office: ${esc(COMPANY.address.display.en)}</li>
      <li>Telephone (Mauritania): <a href="tel:${COMPANY.phone.e164}">${esc(COMPANY.phone.display)}</a></li>
      <li>WhatsApp (international): <a href="${COMPANY.whatsapp.url}">${esc(COMPANY.whatsapp.display)}</a></li>
      <li>Support email: <a href="mailto:${COMPANY.email.support}">${esc(COMPANY.email.support)}</a></li>
      <li>Website: <a href="${SITE}/">${esc(SITE.replace("https://", ""))}</a></li>
      <li>Languages: English, French, Arabic</li>
    </ul>
    <h2>Coverage — 13 cities in Mauritania</h2>
    <p>YALA Technologies – Mauritania lists 13 approved operating cities.</p>
    ${cityListHtml()}
    <h2>Official applications</h2>
    <ul>
      ${appListHtml()}
    </ul>
    <p><a href="/coverage">All 13 operating cities</a> · <a href="/llms.txt">Machine-readable summary (llms.txt)</a> · <a href="/sitemap.xml">Sitemap</a></p>`;
  return wrap ? `<noscript>\n${inner}\n  </noscript>` : inner;
}

function renderHead(route) {
  const lang = "en";
  const canonical = canonicalFor(route.path);
  const brand = langOf(COMPANY.nameByLang, lang);
  const ogImage = `${SITE}${COMPANY.assets.ogImage}`;
  const graph = JSON.stringify(graphForRoute(route, lang), null, 2).replace(/</g, "\\u003c");
  const alternates = LANGS.map(
    (code) => `    <link rel="alternate" hreflang="${code}" href="${alternateFor(route.path, code)}" />`
  )
    .concat([
      `    <link rel="alternate" hreflang="x-default" href="${alternateFor(route.path, "x-default")}" />`,
    ])
    .join("\n");

  return [
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
    '    <meta name="google" content="notranslate" />',
    `    <title>${esc(route.title)}</title>`,
    `    <meta name="description" content="${esc(route.description)}" />`,
    '    <meta name="robots" content="index, follow, max-image-preview:large" />',
    `    <link rel="canonical" href="${canonical}" />`,
    alternates,
    `    <link rel="alternate" type="text/markdown" href="${SITE}/llms.txt" title="${esc(
      COMPANY.name
    )} — AI summary" />`,
    `    <meta name="application-name" content="${esc(brand)}" />`,
    `    <meta property="og:site_name" content="${esc(brand)}" />`,
    '    <meta property="og:type" content="website" />',
    `    <meta property="og:url" content="${canonical}" />`,
    `    <meta property="og:title" content="${esc(route.title)}" />`,
    `    <meta property="og:description" content="${esc(route.description)}" />`,
    `    <meta property="og:image" content="${ogImage}" />`,
    `    <meta property="og:image:width" content="${COMPANY.assets.ogImageWidth}" />`,
    `    <meta property="og:image:height" content="${COMPANY.assets.ogImageHeight}" />`,
    `    <meta property="og:image:alt" content="${esc(brand)} — official logo" />`,
    '    <meta property="og:locale" content="en_US" />',
    '    <meta property="og:locale:alternate" content="fr_MR" />',
    '    <meta property="og:locale:alternate" content="ar_MR" />',
    '    <meta name="twitter:card" content="summary_large_image" />',
    `    <meta name="twitter:title" content="${esc(route.title)}" />`,
    `    <meta name="twitter:description" content="${esc(route.description)}" />`,
    `    <meta name="twitter:image" content="${ogImage}" />`,
    '    <link rel="icon" href="/favicon.ico" type="image/x-icon" />',
    `    <link rel="icon" type="image/png" sizes="48x48" href="${COMPANY.assets.icon48}" />`,
    `    <link rel="icon" type="image/png" sizes="192x192" href="${COMPANY.assets.icon192}" />`,
    `    <link rel="apple-touch-icon" href="${COMPANY.assets.appleTouchIcon}" />`,
    '    <link rel="manifest" href="/manifest.json" />',
    `    <script type="application/ld+json" id="yala-jsonld-graph">\n${graph}\n    </script>`,
  ].join("\n");
}

/** Builds one static shell from the built index.html (keeps React's asset tags). */
function renderShell(baseHtml, route) {
  const stylesheets = (baseHtml.match(/<link[^>]+rel="stylesheet"[^>]*>/g) || []).join("\n    ");
  const preloads = (baseHtml.match(/<link[^>]+rel="(?:preload|modulepreload)"[^>]*>/g) || []).join(
    "\n    "
  );
  // react-scripts injects the bundle <script> into <head>; it MUST survive the
  // head rewrite or the page would render empty once the shell is served.
  const scripts = (baseHtml.match(/<script[^>]+src="[^"]*"[^>]*><\/script>/g) || []).join("\n    ");

  return baseHtml
    .replace(/<html[^>]*>/, '<html lang="en" translate="no">')
    .replace(
      /<head>[\s\S]*?<\/head>/,
      `<head>\n${renderHead(route)}\n    ${preloads}\n    ${stylesheets}\n    ${scripts}\n  </head>`
    )
    .replace(/<noscript>[\s\S]*?<\/noscript>/, noscriptBlock(route));
}

function writeFile(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, "utf8");
}

/**
 * Writes every static shell. `baseHtml` is the built (asset-injected) index.html.
 * @returns {string[]} the written route paths
 */
function writeShells(baseHtml, outDir) {
  const routes = shellRoutes();
  routes.forEach((route) => {
    const relative = route.path.replace(/^\//, "");
    writeFile(path.join(outDir, relative, "index.html"), renderShell(baseHtml, route));
  });
  return routes.map((route) => route.path);
}

/**
 * Rewrites the graph + <noscript> block of public/index.html (the homepage shell).
 * Idempotent: re-running regenerates both blocks from src/website/seo/*.json.
 */
function injectHomeShell() {
  const page = pageByKey("home");
  const homeRoute = {
    kind: "page",
    path: "/",
    key: "home",
    title: langOf(page.title, "en"),
    description: langOf(page.description, "en"),
    h1: langOf(page.h1, "en"),
  };
  const file = path.join(PUBLIC_DIR, "index.html");
  let html = fs.readFileSync(file, "utf8");
  const json = JSON.stringify(graphForRoute(homeRoute, "en"), null, 2).replace(/</g, "\\u003c");
  const inner = noscriptBlock(homeRoute, { wrap: false });

  html = html.replace(
    /(<script type="application\/ld\+json" id="yala-jsonld-graph">)[\s\S]*?(<\/script>)/,
    `$1\n${json}\n    $2`
  );
  html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, `<noscript>\n${inner}\n  </noscript>`);
  writeFile(file, html);
  return file;
}

/* -------------------------------------------------------------------------- */
/* XML sitemap                                                                */
/* -------------------------------------------------------------------------- */

function sitemapUrl({ loc, priority, changefreq, alternates = true, images = [] }) {
  const lines = ["  <url>", `    <loc>${esc(loc)}</loc>`];
  lines.push(`    <lastmod>${LAST_MOD}</lastmod>`);
  if (changefreq) lines.push(`    <changefreq>${changefreq}</changefreq>`);
  if (priority) lines.push(`    <priority>${priority}</priority>`);
  images.forEach((image) => {
    lines.push("    <image:image>");
    lines.push(`      <image:loc>${esc(image.loc)}</image:loc>`);
    lines.push(`      <image:title>${esc(image.title)}</image:title>`);
    if (image.caption) lines.push(`      <image:caption>${esc(image.caption)}</image:caption>`);
    lines.push("    </image:image>");
  });
  if (alternates) {
    LANGS.forEach((code) => {
      lines.push(
        `    <xhtml:link rel="alternate" hreflang="${code}" href="${esc(alternateFor(loc, code))}" />`
      );
    });
    lines.push(
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(
        alternateFor(loc, "x-default")
      )}" />`
    );
  }
  lines.push("  </url>");
  return lines.join("\n");
}

/** Every public URL, including the Django-rendered academy and deletion pages. */
function sitemapUrls() {
  const marketingOrder = [
    "coverage",
    "rider",
    "driver",
    "delivery",
    "about",
    "safety",
    "contact",
    "support",
    "privacy",
    "terms",
  ];

  const urls = [
    sitemapUrl({
      loc: `${SITE}/`,
      priority: "1.0",
      changefreq: "weekly",
      images: [
        {
          loc: `${SITE}${COMPANY.assets.logo}`,
          title: `${COMPANY.name} — official corporate logo`,
          caption: `${COMPANY.name} corporate logo (Mauritanian flag colours, Arabic branding)`,
        },
        {
          loc: `${SITE}${COMPANY.assets.ogImage}`,
          title: `${COMPANY.name} — official brand card`,
          caption: `${COMPANY.name} — taxi, mobility and delivery technology in Mauritania`,
        },
      ],
    }),
  ];

  marketingOrder.forEach((key) => {
    const page = pageByKey(key);
    urls.push(
      sitemapUrl({
        loc: canonicalFor(page.path),
        priority: ["rider", "driver", "delivery", "coverage"].includes(key) ? "0.9" : "0.7",
        changefreq: "monthly",
      })
    );
  });

  CITIES.forEach((city) => {
    urls.push(
      sitemapUrl({
        loc: canonicalFor(city.path),
        priority: "0.8",
        changefreq: "monthly",
      })
    );
  });

  [
    `${SITE}/academy/`,
    `${SITE}/academy/portal/courses/`,
    `${SITE}/account-deletion/`,
  ].forEach((loc) => {
    urls.push(sitemapUrl({ loc, priority: "0.6", changefreq: "monthly", alternates: false }));
  });

  return urls;
}

function renderSitemap() {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"',
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    sitemapUrls().join("\n"),
    "</urlset>",
    "",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

function parseArgs(argv) {
  const args = { sitemap: false, home: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--sitemap") args.sitemap = true;
    else if (token === "--home") args.home = true;
    else if (token === "--base") args.base = argv[(i += 1)];
    else if (token === "--out") args.out = argv[(i += 1)];
  }
  return args;
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  let wroteSitemap = false;
  let wroteShellCount = 0;

  if (args.home) injectHomeShell();

  if (args.sitemap) {
    writeFile(path.join(PUBLIC_DIR, "sitemap.xml"), renderSitemap());
    wroteSitemap = true;
  }

  const wantsShells = Boolean(args.base || args.out) || (!args.home && !args.sitemap);
  const basePath = args.base || path.join(ROOT, "build", "index.html");
  const outDir = args.out || path.join(ROOT, "build");

  if (wantsShells) {
    if (fs.existsSync(basePath)) {
      const baseHtml = fs.readFileSync(basePath, "utf8");
      wroteShellCount = writeShells(baseHtml, outDir).length;
    } else {
      console.error(
        `[seo] build/index.html not found at ${basePath}. Run "npm run build" first, or pass --base/--out.`
      );
      return 1;
    }
  }

  console.log(
    `[seo] sitemap ${wroteSitemap ? "written" : "skipped"} · static shells: ${wroteShellCount}`
  );
  return 0;
}

module.exports = {
  COMPANY,
  SITE,
  LANGS,
  CITIES,
  LAST_MOD,
  esc,
  canonicalFor,
  alternateFor,
  shellRoutes,
  cityTitle,
  cityDescription,
  cityIntro,
  pageByKey,
  langOf,
  graphForRoute,
  renderHead,
  renderShell,
  noscriptBlock,
  writeShells,
  injectHomeShell,
  sitemapUrls,
  renderSitemap,
  main,
};

if (require.main === module) {
  process.exitCode = main();
}
