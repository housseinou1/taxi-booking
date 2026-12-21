/**
 * Permanent regression: browser tab titles for website + Admin stay corporate.
 * Yala Delivery may only appear on the dedicated Delivery surface.
 */
import {
  PRODUCT_BROWSER_TITLES,
  applyDocumentTitle,
  corporateBrowserTitle,
  isAdminPath,
  isPublicWebsitePath,
  resolveDocumentTitle,
} from "../documentTitle";
import { CORPORATE_IDENTITY } from "../website/approvedCorporateIdentity";

describe("document title policy", () => {
  beforeEach(() => {
    window.__YALA_APP_TYPE__ = "web";
    localStorage.clear();
    document.title = "";
    document.head.innerHTML =
      '<meta name="application-name" content="stale" />' +
      '<meta name="apple-mobile-web-app-title" content="stale" />';
  });

  test.each([
    ["en", CORPORATE_IDENTITY.browserTitle.en],
    ["fr", CORPORATE_IDENTITY.browserTitle.fr],
    ["ar", CORPORATE_IDENTITY.browserTitle.ar],
  ])("corporate title is localized for %s", (lang, expected) => {
    expect(corporateBrowserTitle(lang)).toBe(expected);
  });

  test.each([
    "/",
    "/about",
    "/safety",
    "/contact",
    "/support",
    "/coverage",
    "/taxi-nouakchott",
    "/website/rider",
  ])("public website path %s is corporate", (path) => {
    expect(isPublicWebsitePath(path)).toBe(true);
    expect(
      resolveDocumentTitle({ pathname: path, language: "en", appType: "web" })
    ).toBe(CORPORATE_IDENTITY.browserTitle.en);
  });

  test.each(["/admin", "/admin/", "/admin/cities", "/admin-dashboard"])(
    "admin path %s is corporate in every language",
    (path) => {
      expect(isAdminPath(path)).toBe(true);
      for (const lang of ["en", "fr", "ar"]) {
        expect(
          resolveDocumentTitle({ pathname: path, language: lang, appType: "web" })
        ).toBe(CORPORATE_IDENTITY.browserTitle[lang]);
        expect(
          resolveDocumentTitle({
            pathname: path,
            language: lang,
            appType: "web",
          })
        ).not.toBe(PRODUCT_BROWSER_TITLES.delivery);
      }
    }
  );

  test("sticky courier session cannot rename website or admin tabs", () => {
    localStorage.setItem("yala_delivery_courier", "1");
    expect(
      resolveDocumentTitle({ pathname: "/", language: "en", appType: "web" })
    ).toBe(CORPORATE_IDENTITY.browserTitle.en);
    expect(
      resolveDocumentTitle({
        pathname: "/admin/cities",
        language: "fr",
        appType: "web",
      })
    ).toBe(CORPORATE_IDENTITY.browserTitle.fr);
    expect(
      resolveDocumentTitle({
        pathname: "/login",
        language: "en",
        appType: "web",
        nextRoute: "/admin",
      })
    ).toBe(CORPORATE_IDENTITY.browserTitle.en);
  });

  test("delivery branding stays on dedicated courier routes", () => {
    expect(
      resolveDocumentTitle({
        pathname: "/delivery/courier",
        language: "en",
        appType: "web",
      })
    ).toBe(PRODUCT_BROWSER_TITLES.delivery);
    expect(
      resolveDocumentTitle({
        pathname: "/login",
        language: "en",
        appType: "web",
        nextRoute: "/delivery/courier",
      })
    ).toBe(PRODUCT_BROWSER_TITLES.delivery);
    expect(
      resolveDocumentTitle({
        pathname: "/",
        language: "en",
        appType: "delivery",
      })
    ).toBe(PRODUCT_BROWSER_TITLES.delivery);
  });

  test("rider and driver dedicated apps keep product titles", () => {
    expect(
      resolveDocumentTitle({ pathname: "/", language: "en", appType: "rider" })
    ).toBe(PRODUCT_BROWSER_TITLES.rider);
    expect(
      resolveDocumentTitle({ pathname: "/", language: "en", appType: "driver" })
    ).toBe(PRODUCT_BROWSER_TITLES.driver);
  });

  test("applyDocumentTitle writes corporate metadata for admin and website", () => {
    applyDocumentTitle({
      pathname: "/admin/cities",
      language: "en",
      appType: "web",
    });
    expect(document.title).toBe(CORPORATE_IDENTITY.browserTitle.en);
    expect(
      document.querySelector('meta[name="application-name"]').getAttribute("content")
    ).toBe(CORPORATE_IDENTITY.browserTitle.en);
    expect(
      document
        .querySelector('meta[name="apple-mobile-web-app-title"]')
        .getAttribute("content")
    ).toBe(CORPORATE_IDENTITY.browserTitle.en);
  });

  test("Arabic admin title uses the approved Arabic company name", () => {
    applyDocumentTitle({
      pathname: "/admin",
      language: "ar",
      appType: "web",
    });
    expect(document.title).toBe(CORPORATE_IDENTITY.browserTitle.ar);
  });
});
