import { applyWebsiteSeo, buildPageGraph, canonicalFor, resolvePage } from "../websiteSeo";
import companyData from "../seo/company.json";

const brands = (graph) =>
  graph["@graph"].find((node) => node["@type"] === "Organization").brand.map((b) => b.name);

describe("websiteSeo", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.title = "";
  });

  test("sets YALA Technologies branding on home (EN)", () => {
    applyWebsiteSeo("home", "en");
    expect(document.title).toBe("YALA Technologies – Mauritania");
    expect(document.querySelector('meta[property="og:title"]')?.content).toBe(
      "YALA Technologies – Mauritania"
    );
    expect(document.querySelector('link[rel="canonical"]')?.href).toBe(
      "https://www.yalataxi.live/"
    );
    expect(document.querySelector('meta[name="robots"]')?.content).toBe("index, follow");
    expect(document.getElementById("yala-jsonld-graph")).toBeTruthy();
  });

  test("French home metadata localises the country", () => {
    applyWebsiteSeo("home", "fr");
    expect(document.documentElement.lang).toBe("fr");
    expect(document.title).toBe("YALA Technologies – Mauritanie");
  });

  test("Arabic home metadata sets RTL direction", () => {
    applyWebsiteSeo("home", "ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.title).toBe("يالا تكنولوجيز – موريتانيا");
  });

  test("rider page canonical is the marketing path only", () => {
    applyWebsiteSeo("rider", "en");
    expect(document.querySelector('link[rel="canonical"]')?.href).toBe(
      "https://www.yalataxi.live/website/rider"
    );
    expect(document.title).toBe("YALA Technologies – Mauritania");
    expect(resolvePage("rider", "en").title).toMatch(/YALA Rider/);
  });

  test("every page emits og:site_name and the hreflang set", () => {
    applyWebsiteSeo("about", "en");
    expect(document.querySelector('meta[property="og:site_name"]')?.content).toBe(
      "YALA Technologies – Mauritania"
    );
    ["en", "fr", "ar", "x-default"].forEach((code) => {
      expect(document.querySelector(`link[rel="alternate"][hreflang="${code}"]`)).toBeTruthy();
    });
    expect(
      document.querySelector('link[rel="alternate"][hreflang="fr"]')?.getAttribute("href")
    ).toBe("https://www.yalataxi.live/about?lang=fr");
  });

  test("city pages resolve their own copy and canonical", () => {
    const { page, graph } = applyWebsiteSeo("city", "en", { citySlug: "nouadhibou" });
    expect(page.path).toBe("/taxi-nouadhibou");
    expect(page.title).toContain("Nouadhibou");
    expect(document.querySelector('link[rel="canonical"]')?.href).toBe(
      "https://www.yalataxi.live/taxi-nouadhibou"
    );
    const nodes = graph["@graph"];
    expect(nodes.filter((node) => node["@type"] === "Place")).toHaveLength(1);
    expect(nodes.filter((node) => node["@type"] === "Organization")).toHaveLength(1);
    expect(
      nodes.filter((node) => node["@type"] === "BreadcrumbList")[0].itemListElement
    ).toHaveLength(3);
  });

  test("an unknown city slug falls back to a marketing page, never invents a city", () => {
    const page = resolvePage("city", "en", "atlantis");
    expect(page.city).toBeNull();
    expect(page.path).toBe("/");
  });

  test("the three published products are declared as brands of one company", () => {
    // YALA Zawaj is excluded from public SEO by CEO instruction (includeInPublicSeo: false).
    expect(brands(buildPageGraph(resolvePage("home", "en"), "en"))).toEqual([
      "YALA Rider",
      "YALA Driver",
      "YALA Delivery",
    ]);
  });

  test("YALA Zawaj stays out of public SEO while its data is preserved", () => {
    const nodes = buildPageGraph(resolvePage("home", "en"), "en")["@graph"];
    const zawajLeak = nodes.filter((node) => /zawaj/i.test(JSON.stringify(node)));
    expect(zawajLeak).toEqual([]);

    // Nothing is deleted: the full platform definition stays in company.json,
    // flagged includeInPublicSeo:false so it can be re-enabled later.
    const zawaj = companyData.platforms.find((p) => p.key === "zawaj");
    expect(zawaj).toBeDefined();
    expect(zawaj.name).toBe("YALA Zawaj");
    expect(zawaj.includeInPublicSeo).toBe(false);
  });

  test("official contact information is declared as ContactPoint nodes", () => {
    const graph = buildPageGraph(resolvePage("home", "en"), "en");
    const org = graph["@graph"].find((node) => node["@type"] === "Organization");
    const channels = org.contactPoint;

    expect(Array.isArray(channels)).toBe(true);
    expect(
      channels.some((c) => c.telephone === "+22222114373" && c.email === "support@yalataxi.live")
    ).toBe(true);
    expect(
      channels.some(
        (c) => c.telephone === "+19293036846" && c.url === "https://wa.me/19293036846"
      )
    ).toBe(true);
    // The Zawaj support mailbox is excluded from public SEO by CEO instruction,
    // but its definition is preserved in company.json for later re-enablement.
    expect(channels.some((c) => c.email === "support@yala-zawaj.live")).toBe(false);
    const zawajChannel = companyData.company.channels.find((c) => c.key === "zawaj-support");
    expect(zawajChannel).toBeDefined();
    expect(zawajChannel.includeInPublicSeo).toBe(false);
    channels.forEach((channel) => {
      expect(channel["@type"]).toBe("ContactPoint");
      expect(channel.contactType).toBe("customer support");
      expect(channel.name).toBeTruthy();
    });
  });

  test("contact channels are localised for French and Arabic", () => {
    const fr = buildPageGraph(resolvePage("home", "fr"), "fr");
    const ar = buildPageGraph(resolvePage("home", "ar"), "ar");
    const names = (graph) =>
      graph["@graph"]
        .find((node) => node["@type"] === "Organization")
        .contactPoint.map((c) => c.name);
    expect(names(fr).join(" ")).toMatch(/Assistance/);
    expect(names(ar).join(" ")).toMatch(/الدعم/);
  });

  test("no member or private Zawaj path is ever advertised", () => {
    const raw = JSON.stringify(buildPageGraph(resolvePage("home", "en"), "en"));
    expect(raw).not.toMatch(
      /yala-zawaj\.live\/(fr|ar)\/(account|dashboard|admin|sign-in|register|checkout)/
    );
  });

  test("FAQ structured data is limited to the support page", () => {
    applyWebsiteSeo("support", "en");
    let graph = JSON.parse(document.getElementById("yala-jsonld-graph").textContent);
    expect(graph["@graph"].some((node) => node["@type"] === "FAQPage")).toBe(true);

    document.head.innerHTML = "";
    applyWebsiteSeo("home", "en");
    graph = JSON.parse(document.getElementById("yala-jsonld-graph").textContent);
    expect(graph["@graph"].some((node) => node["@type"] === "FAQPage")).toBe(false);
  });

  test("canonicalFor normalises trailing slashes and absolute URLs", () => {
    expect(canonicalFor("/")).toBe("https://www.yalataxi.live/");
    expect(canonicalFor("/about/")).toBe("https://www.yalataxi.live/about");
    expect(canonicalFor("https://www.yalataxi.live/coverage")).toBe(
      "https://www.yalataxi.live/coverage"
    );
  });
});
