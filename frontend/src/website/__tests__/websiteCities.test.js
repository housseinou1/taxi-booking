import {
  APPROVED_OPERATING_CITY_NAMES,
  CITY_PAGES,
  CITY_SLUGS,
  COVERAGE_HUB_PATH,
  cityPageDescription,
  cityPageH1,
  cityPageTitle,
  cityPath,
  getCityPageByPath,
  getCityPageBySlug,
  pickLang,
} from "../websiteCities";
import { MAJOR_OPERATING_CITIES, normalizeCityNameKey } from "../../admin/city/majorOperatingCities";

describe("public city pages", () => {
  test("covers the 13 wilaya capitals and keeps Toulel off the public city pages", () => {
    expect(CITY_PAGES).toHaveLength(13);
    expect(APPROVED_OPERATING_CITY_NAMES).toHaveLength(13);
    const metros = MAJOR_OPERATING_CITIES.filter((row) => row.kind !== "village");
    expect(metros).toHaveLength(13);
    expect(MAJOR_OPERATING_CITIES.some((row) => row.name === "Toulel" && row.kind === "village")).toBe(true);

    const approved = metros.map((row) => normalizeCityNameKey(row.name)).sort();
    const published = CITY_PAGES.map((city) => normalizeCityNameKey(city.city)).sort();
    expect(published).toEqual(approved);
  });

  test("lists the 13 cities the CEO approved, in the published order", () => {
    expect(CITY_SLUGS).toEqual([
      "nouakchott",
      "nouadhibou",
      "rosso",
      "atar",
      "kaedi",
      "kiffa",
      "nema",
      "aioun-el-atrouss",
      "aleg",
      "tidjikja",
      "selibaby",
      "zouerat",
      "akjoujt",
    ]);
  });

  test("slugs are unique, URL-safe and never collide with the backend /cities/ API", () => {
    const slugs = CITY_PAGES.map((city) => city.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    slugs.forEach((slug) => expect(slug).toMatch(/^[a-z0-9-]+$/));
    CITY_PAGES.forEach((city) => {
      expect(city.path).toBe(`/taxi-${city.slug}`);
      // nginx proxies ^/(…|cities/|…)/ to Django, so a /cities/… marketing route
      // would never reach the website bundle.
      expect(city.path.startsWith("/cities")).toBe(false);
    });
    expect(COVERAGE_HUB_PATH).toBe("/coverage");
  });

  test("every city has English, French and Arabic copy", () => {
    CITY_PAGES.forEach((city) => {
      ["en", "fr", "ar"].forEach((lang) => {
        expect(pickLang(city.names, lang)).toBeTruthy();
        expect(pickLang(city.region, lang)).toBeTruthy();
        expect(pickLang(city.role, lang)).toBeTruthy();
        expect(pickLang(city.note, lang)).toBeTruthy();
      });
      expect(Array.isArray(city.aliases)).toBe(true);
    });
  });

  test("titles always carry the official company name and the city", () => {
    CITY_PAGES.forEach((city) => {
      const en = cityPageTitle(city, "en");
      expect(en).toContain(city.names.en);
      expect(en).toContain("YALA Technologies – Mauritania");
      expect(cityPageTitle(city, "fr")).toContain("YALA Technologies – Mauritanie");
      expect(cityPageTitle(city, "ar")).toContain("يالا تكنولوجيز – موريتانيا");
      expect(cityPageH1(city, "en")).toContain(city.names.en);
    });
  });

  test("descriptions are unique per city (no thin duplicate content)", () => {
    const descriptions = CITY_PAGES.map((city) => cityPageDescription(city, "en"));
    expect(new Set(descriptions).size).toBe(CITY_PAGES.length);
    descriptions.forEach((text) => {
      expect(text).toContain("13 approved operating cities");
      expect(text).toContain("city by city");
    });
  });

  test("path and slug helpers resolve only published cities", () => {
    expect(getCityPageBySlug("nouakchott")?.city).toBe("Nouakchott");
    expect(getCityPageBySlug("atlantis")).toBeNull();
    expect(getCityPageByPath("/taxi-zouerat")?.slug).toBe("zouerat");
    expect(getCityPageByPath("/taxi-zouerat/")?.slug).toBe("zouerat");
    expect(getCityPageByPath("/coverage")).toBeNull();
    expect(getCityPageByPath("/about")).toBeNull();
    expect(getCityPageByPath("/cities/nouakchott")).toBeNull();
    expect(cityPath("aleg")).toBe("/taxi-aleg");
  });
});
