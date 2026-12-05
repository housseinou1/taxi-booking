/**
 * Static (no-JavaScript) search/AI metadata shipped in frontend/public.
 * These files are what a crawler sees before React runs.
 */
const fs = require("fs");
const path = require("path");

const PUBLIC = path.resolve(__dirname, "../../../public");
const INDEX = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
const LLMS = fs.readFileSync(path.join(PUBLIC, "llms.txt"), "utf8");
const SITEMAP = fs.readFileSync(path.join(PUBLIC, "sitemap.xml"), "utf8");
const ROBOTS = fs.readFileSync(path.join(PUBLIC, "robots.txt"), "utf8");
const CITIES = require("../seo/cityPages.json").cities;

function jsonLdGraph() {
  const match = INDEX.match(
    /<script[^>]*id="yala-jsonld-graph"[^>]*>([\s\S]*?)<\/script>/
  );
  expect(match).not.toBeNull();
  return JSON.parse(match[1].replace(/\\u003c/g, "<"));
}

describe("static public HTML (no JavaScript)", () => {
  test("official company metadata is present", () => {
    expect(INDEX).toMatch(/<title>YALA Technologies – Mauritania/);
    expect(INDEX).toMatch(
      /<meta[^>]+property="og:site_name"[^>]+content="YALA Technologies – Mauritania"/
    );
    expect(INDEX).toMatch(/<link rel="canonical" href="https:\/\/www\.yalataxi\.live\/"/);
    expect(INDEX).toMatch(/<meta name="robots" content="index, follow/);
    ["en", "fr", "ar", "x-default"].forEach((code) => {
      expect(INDEX).toContain(`hreflang="${code}"`);
    });
    expect(INDEX).toMatch(
      /<link rel="alternate" hreflang="fr" href="https:\/\/www\.yalataxi\.live\/\?lang=fr"/
    );
    expect(INDEX).toMatch(
      /<link rel="alternate" hreflang="x-default" href="https:\/\/www\.yalataxi\.live\/"/
    );
    expect(INDEX).toContain('href="https://www.yalataxi.live/llms.txt"');
  });

  test("structured data graph has one organization and the full product catalogue", () => {
    const graph = jsonLdGraph()["@graph"];
    const types = graph.map((node) => node["@type"]);

    expect(types.filter((type) => type === "Organization")).toHaveLength(1);
    expect(types.filter((type) => type === "Service")).toHaveLength(4);
    expect(types.filter((type) => type === "SoftwareApplication")).toHaveLength(3);
    expect(types).toContain("WebSite");
    expect(types).toContain("WebPage");
    expect(types).toContain("BreadcrumbList");

    const org = graph.find((node) => node["@type"] === "Organization");
    expect(org["@id"]).toBe("https://www.yalataxi.live/#organization");
    expect(org.name).toBe("YALA Technologies – Mauritania");
    expect(org.telephone).toBe("+22222114373");
    expect(org.email).toBe("support@yalataxi.live");
    expect(org.address.streetAddress).toBe("Lot N° 0301 K EXT P5 A");
    expect(org.address.addressLocality).toBe("Sebkha");
    // No postal box is published until the CEO confirms one.
    expect(org.address.postOfficeBoxNumber).toBeUndefined();
    expect(org.address.addressCountry).toBe("MR");
    expect(org.founder["@id"]).toBe("https://www.yalataxi.live/#founder");
    expect(org.areaServed.filter((area) => area["@type"] === "City")).toHaveLength(13);

    const founder = graph.find((node) => node["@type"] === "Person");
    expect(founder.name).toBe("Housseinou Sakho");
    expect(founder.worksFor["@id"]).toBe("https://www.yalataxi.live/#organization");

    graph
      .filter((node) => node["@type"] === "SoftwareApplication")
      .forEach((app) => {
        expect(app.operatingSystem).toBe("Android, iOS");
        expect(app.installUrl).toMatch(/play\.google\.com/);
        expect(app.sameAs.join(" ")).toMatch(/apps\.apple\.com/);
        expect(app.provider["@id"]).toBe("https://www.yalataxi.live/#organization");
      });
  });

  test("declares all four products and the independent YALA Zawaj platform", () => {
    const nodes = jsonLdGraph()["@graph"];
    const org = nodes.find((node) => node["@type"] === "Organization");
    expect(org.brand.map((brand) => brand.name)).toEqual([
      "YALA Rider",
      "YALA Driver",
      "YALA Delivery",
      "YALA Zawaj",
    ]);

    const zawajSite = nodes.find(
      (node) => node["@type"] === "WebSite" && node.url === "https://www.yala-zawaj.live/"
    );
    expect(zawajSite["@id"]).toBe("https://www.yala-zawaj.live/#website");
    expect(zawajSite.publisher["@id"]).toBe("https://www.yalataxi.live/#organization");
    expect(zawajSite.inLanguage).toEqual(["fr", "ar"]);

    const zawajService = nodes.find(
      (node) => node["@id"] === "https://www.yala-zawaj.live/#service-zawaj"
    );
    expect(zawajService.serviceType).toBe("Matrimonial and marriage platform");
    expect(zawajService.offers).toBeUndefined();

    // No Zawaj mobile app is published, and its member area is never advertised.
    expect(
      nodes.some(
        (node) => node["@type"] === "SoftwareApplication" && /zawaj/i.test(JSON.stringify(node))
      )
    ).toBe(false);
    expect(SITEMAP).not.toContain("yala-zawaj.live");
    expect(LLMS).toContain("YALA Zawaj");
    expect(LLMS).toContain("opening soon");
  });

  test("official contact information is reachable without JavaScript", () => {
    const nodes = jsonLdGraph()["@graph"];
    const org = nodes.find((node) => node["@type"] === "Organization");
    const channels = org.contactPoint;
    expect(channels.some((c) => c.telephone === "+22222114373")).toBe(true);
    expect(channels.some((c) => c.url === "https://wa.me/19293036846")).toBe(true);
    expect(channels.some((c) => c.email === "support@yala-zawaj.live")).toBe(true);

    const noscript = (INDEX.match(/<noscript>([\s\S]*?)<\/noscript>/) || [])[1] || "";
    expect(noscript).toContain("tel:+22222114373");
    expect(noscript).toContain("https://wa.me/19293036846");
    expect(noscript).toContain("mailto:support@yalataxi.live");
    expect(noscript).toContain("mailto:support@yala-zawaj.live");
    expect(noscript).toContain("www.yala-zawaj.live");

    expect(LLMS).toContain("+1 929 303 68 46");
    expect(LLMS).toContain("https://wa.me/19293036846");
    expect(LLMS).toContain("support@yala-zawaj.live");
  });

  test("no invented or unverified claims in the graph", () => {
    const raw = JSON.stringify(jsonLdGraph());
    expect(raw).not.toMatch(/SARL/);
    expect(raw).not.toMatch(/legalName/);
    expect(raw).not.toMatch(/aggregateRating/);
    expect(raw).not.toMatch(/foundingDate/);
    expect(INDEX).not.toMatch(/twitter:site/);
    expect(raw).not.toMatch(
      /sameAs":\s*\[\s*"https:\/\/www\.(facebook|instagram|linkedin|x|twitter)/
    );
  });

  test("company information is readable without JavaScript", () => {
    const noscript = INDEX.match(/<noscript>([\s\S]*?)<\/noscript>/);
    expect(noscript).not.toBeNull();
    const text = noscript[1];
    expect(text).toContain("YALA Technologies – Mauritania");
    expect(text).toContain("YALA Rider");
    expect(text).toContain("YALA Driver");
    expect(text).toContain("YALA Delivery");
    expect(text).toContain("13 cities");
    expect(text).toContain("Lot N° 0301 K EXT P5 A");
    expect(text).toContain("Sebkha");
    expect(text).not.toContain("BP 2853");
    expect(text).toContain("+222 22 11 43 73");
    expect(text).toContain("support@yalataxi.live");
    CITIES.forEach((city) => expect(text).toContain(city.names.en));
  });

  test("llms.txt is an accurate AI summary", () => {
    expect(LLMS).toContain("YALA Technologies – Mauritania");
    expect(LLMS).toContain("يالا تكنولوجيز – موريتانيا");
    expect(LLMS).toContain("Housseinou Sakho");
    expect(LLMS).toContain("## Coverage — 13 approved operating cities");
    CITIES.forEach((city) => expect(LLMS).toContain(city.names.en));
    expect(LLMS).toContain("https://apps.apple.com/us/app/yala-rider/id6840065640");
    expect(LLMS).toContain("yala-technologies-mauritania-logo.png");
    expect(LLMS).toContain("## Not public");
    // Both stores are live; the previous "Android only" claim was stale.
    expect(LLMS).not.toContain("Android only");
    expect(LLMS).toMatch(/Last updated: \d{4}-\d{2}-\d{2}/);
  });

  test("robots.txt explicitly permits AI crawlers and blocks private surfaces", () => {
    [
      "Googlebot",
      "Bingbot",
      "OAI-SearchBot",
      "GPTBot",
      "ClaudeBot",
      "PerplexityBot",
      "meta-externalagent",
      "facebookexternalhit",
    ].forEach((bot) => {
      expect(ROBOTS).toMatch(new RegExp(`User-agent:\\s*${bot}`));
    });
    ["/admin/", "/api/", "/login", "/register", "/wallet", "/academy/portal/dashboard/"].forEach(
      (privatePath) => {
        expect(ROBOTS).toContain(`Disallow: ${privatePath}`);
      }
    );
    expect(ROBOTS).toMatch(/Sitemap: https:\/\/www\.yalataxi\.live\/sitemap\.xml/);
  });

  test("sitemap lists every public URL with hreflang alternates", () => {
    const locs = [...SITEMAP.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(locs).toHaveLength(27);
    expect(locs).toContain("https://www.yalataxi.live/");
    expect(locs).toContain("https://www.yalataxi.live/coverage");
    expect(locs).toContain("https://www.yalataxi.live/academy/");
    expect(locs).toContain("https://www.yalataxi.live/academy/portal/courses/");
    expect(locs).toContain("https://www.yalataxi.live/account-deletion/");
    CITIES.forEach((city) => {
      expect(locs).toContain(`https://www.yalataxi.live/taxi-${city.slug}`);
    });
    expect((SITEMAP.match(/<lastmod>/g) || []).length).toBe(locs.length);
    expect(SITEMAP).toMatch(
      /<xhtml:link rel="alternate" hreflang="fr" href="https:\/\/www\.yalataxi\.live\/\?lang=fr"\s*\/>/
    );
    expect(SITEMAP).toMatch(
      /<xhtml:link rel="alternate" hreflang="ar" href="https:\/\/www\.yalataxi\.live\/website\/rider\?lang=ar"\s*\/>/
    );
  });
});
