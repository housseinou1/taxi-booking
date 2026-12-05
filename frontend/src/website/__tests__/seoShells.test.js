/**
 * The build-time static shells (scripts/generate-seo-shells.js) are what a
 * non-JavaScript crawler receives for /about, /coverage, /taxi-nouakchott, …
 * These tests generate them into a temp directory and verify both the HTML and
 * the graph parity with the runtime SEO module (src/website/websiteSeo.js).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

const seo = require("../../../scripts/generate-seo-shells");
import { applyWebsiteSeo } from "../websiteSeo";

const PUBLIC = path.resolve(__dirname, "../../../public");
const BASE = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
const CITIES = require("../seo/cityPages.json").cities;

let dir;
let routes;

function shellFor(routePath) {
  return fs.readFileSync(path.join(dir, routePath.replace(/^\//, ""), "index.html"), "utf8");
}

function graphOf(html) {
  const match = html.match(
    /<script type="application\/ld\+json" id="yala-jsonld-graph">([\s\S]*?)<\/script>/
  );
  return match ? JSON.parse(match[1].replace(/\\u003c/g, "<")) : null;
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "yala-seo-shells-"));
  routes = seo.writeShells(BASE, dir);
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("generated static shells", () => {
  test("one shell per public URL (10 marketing pages + 13 cities)", () => {
    expect(routes).toHaveLength(23);
    expect(routes).toContain("/about");
    expect(routes).toContain("/coverage");
    CITIES.forEach((city) => expect(routes).toContain(`/taxi-${city.slug}`));
    routes.forEach((routePath) => {
      expect(fs.existsSync(path.join(dir, routePath.replace(/^\//, ""), "index.html"))).toBe(true);
    });
  });

  test("each shell declares its own title, canonical and hreflang set", () => {
    const titles = new Set();
    routes.forEach((routePath) => {
      const html = shellFor(routePath);
      const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
      const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || "";

      expect(title).toContain("YALA Technologies");
      expect(canonical).toBe(`${seo.SITE}${routePath}`);
      expect(html).toContain('property="og:site_name"');
      expect(html).toContain('id="yala-jsonld-graph"');
      ["en", "fr", "ar", "x-default"].forEach((code) => {
        expect(html).toContain(`hreflang="${code}"`);
      });
      titles.add(title);
    });
    expect(titles.size).toBe(routes.length);
  });

  test("each shell carries the company identity and all 13 cities without JavaScript", () => {
    routes.forEach((routePath) => {
      const html = shellFor(routePath);
      const noscript = (html.match(/<noscript>([\s\S]*?)<\/noscript>/) || [])[1] || "";
      expect(noscript).toContain("YALA Technologies – Mauritania");
      expect(noscript).toContain("13 cities");
      expect(noscript).toContain("Lot N° 0301 K EXT P5 A");
      expect(noscript).toContain("support@yalataxi.live");
      CITIES.forEach((city) => expect(noscript).toContain(city.names.en));
    });
  });

  test("city shells advertise the city, its wilaya and the three services", () => {
    const html = shellFor("/taxi-kaedi");
    const graph = graphOf(html)["@graph"];

    expect(html).toContain("Kaédi");
    expect(html).toContain("Gorgol");

    const place = graph.find((node) => node["@type"] === "Place");
    expect(place.name).toBe("Kaédi");

    const cityServices = graph.filter(
      (node) => node["@type"] === "Service" && node.areaServed && node.areaServed["@id"]
    );
    expect(cityServices).toHaveLength(3);
    cityServices.forEach((service) => expect(service.areaServed["@id"]).toBe(place["@id"]));

    const breadcrumb = graph.find((node) => node["@type"] === "BreadcrumbList");
    expect(breadcrumb.itemListElement).toHaveLength(3);
  });

  test("shell graph matches the runtime graph structure", () => {
    const cases = [
      { route: "coverage", routePath: "/coverage", options: {} },
      { route: "about", routePath: "/about", options: {} },
      { route: "city", routePath: "/taxi-nouadhibou", options: { citySlug: "nouadhibou" } },
    ];

    cases.forEach(({ route, routePath, options }) => {
      const { graph } = applyWebsiteSeo(route, "en", options);
      const runtimeTypes = graph["@graph"]
        .map((node) => node["@type"])
        .filter((type) => type !== "FAQPage")
        .sort();
      const shellTypes = graphOf(shellFor(routePath))["@graph"]
        .map((node) => node["@type"])
        .sort();
      expect(shellTypes).toEqual(runtimeTypes);
    });
  });

  test("shells keep the React bundle tags so each page still hydrates", () => {
    const baseWithBundle = BASE.replace(
      "</head>",
      '<script defer="defer" src="/static/js/main.tests.js"></script></head>'
    );
    const dirWithBundle = fs.mkdtempSync(path.join(os.tmpdir(), "yala-seo-bundle-"));
    try {
      seo.writeShells(baseWithBundle, dirWithBundle);
      ["taxi-nouakchott", "coverage", "about"].forEach((rel) => {
        const html = fs.readFileSync(path.join(dirWithBundle, rel, "index.html"), "utf8");
        expect(html).toContain('<script defer="defer" src="/static/js/main.tests.js"></script>');
        expect(html).toContain('id="root"');
      });
    } finally {
      fs.rmSync(dirWithBundle, { recursive: true, force: true });
    }
  });

  test("no shell contains a private route or a fabricated claim", () => {
    routes.forEach((routePath) => {
      const html = shellFor(routePath);
      expect(routePath.startsWith("/admin")).toBe(false);
      expect(routePath.startsWith("/api")).toBe(false);
      expect(html).not.toMatch(/aggregateRating/);
      expect(html).not.toMatch(/SARL/);
    });
  });
});
