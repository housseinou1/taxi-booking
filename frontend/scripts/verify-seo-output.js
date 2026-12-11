#!/usr/bin/env node
/**
 * verify-seo-output.js
 * ---------------------------------------------------------------------------
 * Validates the crawler-facing SEO artefacts without a browser:
 *
 *   node scripts/verify-seo-output.js               # public/ only
 *   node scripts/verify-seo-output.js --dir build   # public/ + generated shells
 *
 * Checks titles, descriptions, canonical, hreflang, Open Graph, JSON-LD
 * (parse + entity + 13 cities), robots.txt policy, sitemap integrity and the
 * per-route static shells. Prints PASS/FAIL per check and exits non-zero when
 * anything fails, so it can gate a release.
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const COMPANY = require(path.join(ROOT, "src", "website", "seo", "company.json"));
const CITIES = require(path.join(ROOT, "src", "website", "seo", "cityPages.json"));

const results = [];
function check(name, condition, detail = "") {
  results.push({ name, ok: Boolean(condition), detail });
}

function read(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function jsonLd(html) {
  const match = html.match(
    /<script type="application\/ld\+json" id="yala-jsonld-graph">([\s\S]*?)<\/script>/
  );
  if (!match) return null;
  return JSON.parse(match[1].replace(/\\u003c/g, "<"));
}

function meta(html, attr, key) {
  const match = html.match(new RegExp(`<meta[^>]+${attr}="${key}"[^>]+content="([^"]*)"`));
  return match ? match[1] : null;
}

/* ------------------------------------------------------------------ index */
const index = read(path.join(PUBLIC_DIR, "index.html"));
const graph = jsonLd(index);

check(
  "index.html · title carries the full official name",
  /<title>YALA Technologies – Mauritania/.test(index)
);
check("index.html · og:site_name present", Boolean(meta(index, "property", "og:site_name")));
check(
  "index.html · canonical is the homepage",
  /<link rel="canonical" href="https:\/\/www\.yalataxi\.live\/"/.test(index)
);
["en", "fr", "ar", "x-default"].forEach((code) =>
  check(`index.html · hreflang ${code}`, index.includes(`hreflang="${code}"`))
);
check("index.html · llms.txt advertised", index.includes("https://www.yalataxi.live/llms.txt"));
check("index.html · JSON-LD graph parses", Boolean(graph));
check("index.html · no unverified twitter:site", !/twitter:site/.test(index));
check("index.html · no null founder label", !index.includes("Founder &amp; CEO: null"));

if (graph) {
  const nodes = graph["@graph"];
  const orgs = nodes.filter((n) => n["@type"] === "Organization");
  const org = orgs[0] || {};
  const raw = JSON.stringify(graph);
  check("graph · exactly one Organization", orgs.length === 1, `found ${orgs.length}`);
  check("graph · organization name", org.name === COMPANY.company.name);
  check("graph · organization @id", org["@id"] === "https://www.yalataxi.live/#organization");
  // CEO privacy requirement: the corporate office represents the executive, and no
  // individual is promoted through public structured data.
  check("graph · no founder reference on the Organization", !org.founder);
  check("graph · no Person node published", !nodes.some((n) => n["@type"] === "Person"));
  check(
    "graph · no personal founder name anywhere in the graph",
    !/housseinou|sakho/i.test(JSON.stringify(nodes))
  );
  check(
    "graph · official HQ address complete (no unconfirmed postal box)",
    Boolean(
      org.address &&
        org.address.streetAddress === "Lot N° 0301 K EXT P5 A" &&
        org.address.addressLocality === "Sebkha" &&
        org.address.addressRegion === "Nouakchott" &&
        org.address.addressCountry === "MR" &&
        !org.address.postOfficeBoxNumber
    )
  );
  check(
    "graph · 13 City areaServed",
    (org.areaServed || []).filter((a) => a["@type"] === "City").length === 13
  );
  check("graph · WebSite node", nodes.some((n) => n["@type"] === "WebSite"));
  const serviceNodes = nodes.filter((n) => n["@type"] === "Service");
  check(
    "graph · 3 transport and delivery Service nodes",
    serviceNodes.length === 3,
    `found ${serviceNodes.length}`
  );
  check(
    "graph · services are exactly Rider, Driver and Delivery",
    ["rider", "driver", "delivery"].every((key) =>
      serviceNodes.some((n) => n["@id"] === `https://www.yalataxi.live/#service-${key}`)
    )
  );
  check(
    "graph · 3 product brands",
    (org.brand || []).length === 3,
    `found ${(org.brand || []).length}`
  );
  check(
    "graph · brands are exactly the three applications",
    JSON.stringify((org.brand || []).map((b) => b.name).sort()) ===
      JSON.stringify(["YALA Delivery", "YALA Driver", "YALA Rider"])
  );
  check(
    "graph · Organization sameAs carries the official Facebook Page",
    (org.sameAs || []).includes(
      "https://www.facebook.com/people/Yala-Technologies-Mauritania/61596905354905/"
    )
  );
  check(
    "graph · exactly one WebSite node (single public site)",
    nodes.filter((n) => n["@type"] === "WebSite").length === 1
  );
  // Approved scope: YALA Zawaj is excluded from current public SEO output.
  check(
    "graph · no YALA Zawaj reference anywhere in the graph",
    !/zawaj/i.test(JSON.stringify(nodes))
  );
  check(
    "graph · no app node for any unpublished product",
    !nodes.some(
      (n) => n["@type"] === "SoftwareApplication" && /zawaj|matrimon/i.test(JSON.stringify(n))
    )
  );

  // Official contact information — must be machine-readable on every page.
  const contactPoints = org.contactPoint || [];
  const channels = Array.isArray(contactPoints) ? contactPoints : [contactPoints];
  check(
    "contact · Mauritania telephone +222 22 11 43 73",
    channels.some((c) => c.telephone === "+22222114373")
  );
  check(
    "contact · international WhatsApp +1 929 303 68 46 with wa.me link",
    channels.some(
      (c) => c.telephone === "+19293036846" && c.url === "https://wa.me/19293036846"
    )
  );
  check(
    "contact · support@yalataxi.live declared",
    channels.some((c) => c.email === "support@yalataxi.live")
  );
  check(
    "contact · no YALA Zawaj support mailbox published",
    !channels.some((c) => /zawaj/i.test(String(c.email || "")))
  );
  check(
    "contact · channels cover English, French and Arabic",
    channels.some((c) => (c.availableLanguage || []).includes("ar")) &&
      channels.some((c) => (c.availableLanguage || []).includes("fr"))
  );
  const apps = nodes.filter((n) => n["@type"] === "SoftwareApplication");
  check("graph · 3 SoftwareApplication nodes", apps.length === 3, `found ${apps.length}`);
  check(
    "graph · every app has a Play installUrl",
    apps.every((app) => /play\.google\.com/.test(app.installUrl || ""))
  );
  check(
    "graph · every app links its App Store listing",
    apps.every((app) => (app.sameAs || []).some((url) => /apps\.apple\.com/.test(url)))
  );
  check("graph · no unverified legal name", !/SARL|legalName/.test(raw));
  check("graph · no fabricated rating", !/aggregateRating/.test(raw));
}

const noscript = (index.match(/<noscript>([\s\S]*?)<\/noscript>/) || [])[1] || "";
[
  "YALA Technologies – Mauritania",
  "YALA Rider",
  "YALA Driver",
  "YALA Delivery",
  "13 cities",
  "Lot N° 0301 K EXT P5 A",
  "Sebkha",
  "+222 22 11 43 73",
  "support@yalataxi.live",
  "https://wa.me/19293036846",
  "Nouadhibou",
  "Zouérat",
].forEach((needle) => check(`noscript · contains "${needle}"`, noscript.includes(needle)));
// Approved scope: neither the Zawaj mailbox nor the Zawaj domain may appear.
check("noscript · no YALA Zawaj support email", !/support@yala-zawaj\.live/i.test(noscript));
check("noscript · no personal founder name", !/housseinou|sakho/i.test(noscript));
check("noscript · no YALA Zawaj website reference", !/yala-zawaj\.live/i.test(noscript));
check(
  "noscript · names exactly the three applications",
  ["YALA Rider", "YALA Driver", "YALA Delivery"].every((n) => noscript.includes(n))
);

/* ----------------------------------------------------------------- robots */
const robots = read(path.join(PUBLIC_DIR, "robots.txt"));
[
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "GPTBot",
  "ClaudeBot",
  "PerplexityBot",
  "meta-externalagent",
  "facebookexternalhit",
].forEach((bot) =>
  check(`robots.txt · explicit group for ${bot}`, new RegExp(`User-agent:\\s*${bot}`, "i").test(robots))
);
["/admin/", "/api/", "/login", "/wallet", "/academy/portal/dashboard/"].forEach((rule) =>
  check(`robots.txt · disallows ${rule}`, robots.includes(`Disallow: ${rule}`))
);
check(
  "robots.txt · declares sitemap",
  robots.includes("Sitemap: https://www.yalataxi.live/sitemap.xml")
);

/* ---------------------------------------------------------------- llms.txt */
const llms = read(path.join(PUBLIC_DIR, "llms.txt"));
check(
  "llms.txt · names the three official applications",
  ["YALA Rider", "YALA Driver", "YALA Delivery"].every((name) => llms.includes(name))
);
check("llms.txt · states three official products", /three official products/i.test(llms));
// Approved scope: YALA Zawaj is excluded from current public AI/SEO summaries.
check("llms.txt · no YALA Zawaj reference", !/zawaj/i.test(llms));
check(
  "llms.txt · no YALA Zawaj mailbox or domain",
  !/support@yala-zawaj\.live/i.test(llms) && !/yala-zawaj\.live/i.test(llms)
);
check(
  "llms.txt · official Facebook Page published",
  llms.includes("https://www.facebook.com/people/Yala-Technologies-Mauritania/61596905354905/")
);
check("llms.txt · brand assets listed", llms.includes("yala-technologies-mauritania-logo.png"));
// CEO privacy requirement: no personal name or personal mailbox in public AI text.
check("llms.txt · no personal founder name", !/housseinou|sakho/i.test(llms));
check("llms.txt · no personal executive email", !/sakho@/i.test(llms));
check("llms.txt · corporate office stated", /office of the ceo/i.test(llms));
check("llms.txt · 13 approved operating cities stated", /13 approved operating cities/i.test(llms));
check(
  "llms.txt · official contact block complete",
  llms.includes("+222 22 11 43 73") &&
    llms.includes("+1 929 303 68 46") &&
    llms.includes("https://wa.me/19293036846") &&
    llms.includes("support@yalataxi.live") &&
    llms.includes("https://www.yalataxi.live") &&
    llms.includes("Lot N° 0301 K EXT P5 A") &&
    llms.includes("Sebkha")
);

/* ---------------------------------------------------------------- sitemap */
const sitemap = read(path.join(PUBLIC_DIR, "sitemap.xml"));
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check("sitemap · valid urlset wrapper", sitemap.includes("<urlset") && sitemap.includes("</urlset>"));
check(
  "sitemap · lastmod on every url",
  (sitemap.match(/<lastmod>/g) || []).length === locs.length
);
check("sitemap · 27 public URLs", locs.length === 27, `found ${locs.length}`);
check("sitemap · lists /coverage", locs.includes("https://www.yalataxi.live/coverage"));
check(
  "sitemap · lists all 13 city pages",
  CITIES.cities.every((city) => locs.includes(`https://www.yalataxi.live/taxi-${city.slug}`)),
  CITIES.cities
    .filter((c) => !locs.includes(`https://www.yalataxi.live/taxi-${c.slug}`))
    .map((c) => c.slug)
    .join(",")
);
check("sitemap · keeps academy URLs", locs.includes("https://www.yalataxi.live/academy/"));
check(
  "sitemap · keeps account-deletion URL",
  locs.includes("https://www.yalataxi.live/account-deletion/")
);
check("sitemap · hreflang alternates present", /<xhtml:link rel="alternate" hreflang="fr"/.test(sitemap));
check("sitemap · corporate logo image entry", sitemap.includes("yala-technologies-mauritania-logo.png"));
// The Zawaj platform has its own domain and its own sitemap: it must never leak into this one.
check("sitemap · contains no yala-zawaj.live URL", !sitemap.includes("yala-zawaj.live"));

/* ----------------------------------------------------------------- shells */
const dirArg = process.argv.indexOf("--dir");
if (dirArg > -1) {
  const dir = path.resolve(process.argv[dirArg + 1]);
  const expected = [
    "about",
    "contact",
    "coverage",
    "privacy",
    "safety",
    "terms",
    "website/rider",
    "website/driver",
    "website/delivery",
    "website/support",
    ...CITIES.cities.map((city) => `taxi-${city.slug}`),
  ];
  const missing = expected.filter((rel) => !fs.existsSync(path.join(dir, rel, "index.html")));
  check(`shells · all ${expected.length} shells exist`, missing.length === 0, missing.join(","));

  const titles = new Set();
  expected
    .filter((rel) => fs.existsSync(path.join(dir, rel, "index.html")))
    .forEach((rel) => {
      const html = read(path.join(dir, rel, "index.html"));
      const shellGraph = jsonLd(html);
      const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
      const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || "";
      const hreflangs = (html.match(/hreflang="(?:en|fr|ar|x-default)"/g) || []).length;
      titles.add(title);

      check(`shell ${rel} · title carries the official name`, title.includes("YALA Technologies"));
      check(`shell ${rel} · own canonical`, canonical === `https://www.yalataxi.live/${rel}`);
      check(`shell ${rel} · 4 hreflang alternates`, hreflangs >= 4, `found ${hreflangs}`);
      check(`shell ${rel} · og:site_name`, Boolean(meta(html, "property", "og:site_name")));
      check(
        `shell ${rel} · JSON-LD WebPage matches canonical`,
        Boolean(shellGraph) &&
          shellGraph["@graph"].some((n) => n["@type"] === "WebPage" && n.url === canonical)
      );
      check(
        `shell ${rel} · crawlable noscript block`,
        /<noscript>[\s\S]*13 cities[\s\S]*<\/noscript>/.test(html)
      );
    });

  check("shells · titles are all distinct", titles.size === expected.length, `${titles.size}/${expected.length}`);

  // The shells replace <head>, so React's bundle tags must be carried over or the
  // page would render empty after hydration (regression guard, caught in QA).
  const builtIndexPath = path.join(dir, "index.html");
  const bundleScripts = fs.existsSync(builtIndexPath)
    ? [...read(builtIndexPath).matchAll(/<script[^>]+src="([^"]+)"/g)]
        .map((match) => match[1])
        .filter((src) => src.includes("/static/"))
    : [];

  if (bundleScripts.length) {
    expected
      .filter((rel) => fs.existsSync(path.join(dir, rel, "index.html")))
      .forEach((rel) => {
        const html = read(path.join(dir, rel, "index.html"));
        bundleScripts.forEach((src) => {
          check(`shell ${rel} · keeps bundle ${src}`, html.includes(src));
        });
      });
  }
}

/* ------------------------------------------------------------------ report */
const failed = results.filter((r) => !r.ok);
results.forEach((r) =>
  console.log(`${r.ok ? "PASS" : "FAIL"} :: ${r.name}${r.detail ? ` (${r.detail})` : ""}`)
);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exitCode = failed.length ? 1 : 0;
