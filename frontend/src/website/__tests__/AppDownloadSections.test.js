import fs from "fs";
import path from "path";

import React from "react";
import { render, screen } from "@testing-library/react";

import AppDownloadSections, {
  APP_STORE_QR,
  APP_STORE_URLS,
  GOOGLE_PLAY_QR,
  GOOGLE_PLAY_URLS,
  isApprovedAppStoreUrl,
} from "../AppDownloadSections";
import { WEBSITE_I18N } from "../websiteI18n";

const tFor = (lang) => (key) => WEBSITE_I18N[lang][key] ?? key;

const APPS = [
  { key: "rider", packageId: "com.yala.rider.mr", en: "YALA Rider — Passengers" },
  { key: "driver", packageId: "com.yala.driver.mr", en: "YALA Driver — Drivers" },
  { key: "delivery", packageId: "com.yala.delivery.mr", en: "YALA Delivery — Couriers" },
];

const publicFile = (relative) => path.resolve(__dirname, "..", "..", "..", "public", relative);

describe("three-app download section", () => {
  test("renders one clearly labelled section per app", () => {
    const { container } = render(<AppDownloadSections t={tFor("en")} />);

    expect(container.querySelector("#download-apps")).toBeTruthy();
    expect(screen.getByText("Get the YALA apps")).toBeInTheDocument();

    APPS.forEach(({ key, en }) => {
      const panel = container.querySelector(`[data-testid="app-download-${key}"]`);
      expect(panel).toBeTruthy();
      expect(panel.tagName).toBe("ARTICLE");
      expect(panel.textContent).toContain(en);
    });

    /* Rider = passengers, Driver = drivers, Delivery = couriers */
    expect(screen.getByText("YALA Rider — Passengers")).toBeInTheDocument();
    expect(screen.getByText("YALA Driver — Drivers")).toBeInTheDocument();
    expect(screen.getByText("YALA Delivery — Couriers")).toBeInTheDocument();
  });

  test("uses the existing official app icons and store badges", () => {
    const { container } = render(<AppDownloadSections t={tFor("en")} />);

    expect(container.querySelector('[data-testid="app-download-rider"] img[src="/yala-rider-logo.png"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="app-download-driver"] img[src="/yala-driver-logo.png"]')).toBeTruthy();
    expect(
      container.querySelector('[data-testid="app-download-delivery"] img[src="/icon-delivery-512.png"]')
    ).toBeTruthy();

    ["yala-rider-logo.png", "yala-driver-logo.png", "icon-delivery-512.png"].forEach((file) => {
      expect(fs.existsSync(publicFile(file))).toBe(true);
    });
    ["badges/google-play-badge.png", "badges/app-store-badge.svg"].forEach((file) => {
      expect(fs.existsSync(publicFile(file))).toBe(true);
    });
  });


  test("Google Play buttons open the verified listing over HTTPS only", () => {
    const { container } = render(<AppDownloadSections t={tFor("en")} />);

    APPS.forEach(({ key, packageId }) => {
      const badge = container.querySelector(`[data-testid="google-play-badge-${key}"]`);
      expect(badge).toBeTruthy();
      expect(badge.tagName).toBe("A");
      expect(badge.getAttribute("href")).toBe(
        `https://play.google.com/store/apps/details?id=${packageId}`
      );
      expect(badge.getAttribute("href")).not.toMatch(/^http:/);
      expect(badge.getAttribute("target")).toBe("_blank");
      expect(badge.getAttribute("rel")).toBe("noopener noreferrer");
      expect(badge.querySelector("img").getAttribute("src")).toBe("/badges/google-play-badge.png");
    });
  });

  test("Google Play QR cards link to the same verified URL as the button", () => {
    const { container } = render(<AppDownloadSections t={tFor("en")} />);

    APPS.forEach(({ key, packageId }) => {
      const qrLink = container.querySelector(`[data-testid="google-play-qr-${key}"]`);
      expect(qrLink).toBeTruthy();
      expect(qrLink.tagName).toBe("A");
      expect(qrLink.getAttribute("href")).toBe(GOOGLE_PLAY_URLS[key]);
      expect(qrLink.getAttribute("href")).toBe(
        `https://play.google.com/store/apps/details?id=${packageId}`
      );
      expect(qrLink.getAttribute("target")).toBe("_blank");
      expect(qrLink.getAttribute("rel")).toBe("noopener noreferrer");

      const img = qrLink.querySelector("img");
      expect(img.getAttribute("src")).toBe(GOOGLE_PLAY_QR[key]);
      expect(img.getAttribute("alt")).toContain("Google Play");
      expect(fs.existsSync(publicFile(GOOGLE_PLAY_QR[key].replace(/^\//, "")))).toBe(true);
    });
  });

  test("every verified App Store listing is a live link with a matching QR card", () => {
    const { container } = render(<AppDownloadSections t={tFor("en")} />);

    /* All three listings verified live on 2026-12-02 (HTTP 200 + Get button). */
    expect(Object.values(APP_STORE_URLS).every((url) => isApprovedAppStoreUrl(url))).toBe(true);
    expect(Object.values(APP_STORE_QR).every((qr) => typeof qr === "string" && qr.length > 0)).toBe(
      true
    );

    /* Official ids confirmed through App Store Connect / bundle-id lookup. */
    const APP_STORE_IDS = {
      rider: "6840065640",
      driver: "6840620880",
      delivery: "6841044720",
    };

    APPS.forEach(({ key }) => {
      const badge = container.querySelector(`[data-testid="app-store-badge-${key}"]`);
      expect(badge.tagName).toBe("A");
      expect(badge.getAttribute("href")).toBe(APP_STORE_URLS[key]);
      expect(badge.getAttribute("href")).toContain(`/id${APP_STORE_IDS[key]}`);
      expect(badge.getAttribute("target")).toBe("_blank");
      expect(badge.getAttribute("rel")).toBe("noopener noreferrer");
      expect(badge.getAttribute("aria-disabled")).toBeNull();
      expect(badge.querySelector("img").getAttribute("src")).toBe("/badges/app-store-badge.svg");

      const qr = container.querySelector(`[data-testid="app-store-qr-${key}"]`);
      expect(qr.getAttribute("aria-disabled")).toBeNull();
      expect(qr.querySelector(".ys-qr-placeholder")).toBeNull();
      expect(screen.queryByTestId(`app-store-coming-soon-${key}`)).toBeNull();

      const qrLink = qr.querySelector("a");
      expect(qrLink).toBeTruthy();
      expect(qrLink.getAttribute("href")).toBe(APP_STORE_URLS[key]);
      expect(qrLink.getAttribute("target")).toBe("_blank");
      expect(qrLink.getAttribute("rel")).toBe("noopener noreferrer");

      const img = qrLink.querySelector("img");
      expect(img.getAttribute("src")).toBe(APP_STORE_QR[key]);
      expect(fs.existsSync(publicFile(APP_STORE_QR[key].replace(/^\//, "")))).toBe(true);
    });

    expect(screen.queryByText("Coming soon on the App Store")).toBeNull();
    expect(container.querySelector('a[href*="testflight"]')).toBeNull();
  });

  test("never publishes the superseded Rider/Driver App Store ids", () => {
    /* 6841044721 has no storefront entry; 6841044722 is a music track. */
    expect(Object.values(APP_STORE_URLS).join(" ")).not.toMatch(/6841044721|6841044722/);
    expect(Object.values(APP_STORE_URLS).every((url) => /\/id68\d{8}$/.test(url))).toBe(true);
  });

  test("every rendered link is an absolute HTTPS store URL", () => {
    const { container } = render(<AppDownloadSections t={tFor("en")} />);
    const anchors = Array.from(container.querySelectorAll("a[href]"));

    expect(anchors).toHaveLength(12);
    anchors.forEach((anchor) => {
      const href = anchor.getAttribute("href");
      expect(href.startsWith("https://")).toBe(true);
      expect(href).not.toMatch(/localhost|example\.com|127\.0\.0\.1|placeholder|testflight/);
      expect(["play.google.com", "apps.apple.com"]).toContain(new URL(href).hostname);
    });
  });

  test("isApprovedAppStoreUrl accepts only official HTTPS App Store listings", () => {
    expect(isApprovedAppStoreUrl("https://apps.apple.com/mr/app/yala-rider/id1234567890")).toBe(true);
    expect(isApprovedAppStoreUrl("https://apps.apple.com/app/id1234567890")).toBe(true);
    expect(isApprovedAppStoreUrl("http://apps.apple.com/app/id1234567890")).toBe(false);
    expect(isApprovedAppStoreUrl("https://apps.apple.com/")).toBe(false);
    expect(isApprovedAppStoreUrl("https://testflight.apple.com/join/abc")).toBe(false);
    expect(isApprovedAppStoreUrl("https://play.google.com/store/apps/details?id=com.yala.rider.mr")).toBe(
      false
    );
    expect(isApprovedAppStoreUrl("https://apps.apple.com.evil.example/app/id1")).toBe(false);
    expect(isApprovedAppStoreUrl(null)).toBe(false);
    expect(isApprovedAppStoreUrl("")).toBe(false);
  });
});

describe("download section translations", () => {
  const DOWNLOAD_KEYS = [
    "downloadSectionTitle",
    "downloadSectionLead",
    "downloadGlobalNote",
    "downloadAppEyebrow",
    "downloadBadgesLabel",
    "downloadQrLabel",
    "appRiderSectionTitle",
    "appDriverSectionTitle",
    "appDeliverySectionTitle",
    "appStoreComingSoonBadge",
    "appStoreQrComingSoon",
    "googlePlayQrLabel",
    "appStoreQrLabel",
    "downloadOnAppStore",
    "getItOnGooglePlay",
    "androidPlatform",
    "iphoneIos",
  ];

  test("EN, FR and AR all define every download label", () => {
    DOWNLOAD_KEYS.forEach((key) => {
      ["en", "fr", "ar"].forEach((lang) => {
        expect(typeof WEBSITE_I18N[lang][key]).toBe("string");
        expect(WEBSITE_I18N[lang][key].trim().length).toBeGreaterThan(0);
      });
    });
  });

  test("French shows the passenger/driver/courier sections and App Store notice", () => {
    const { container } = render(<AppDownloadSections t={tFor("fr")} />);

    expect(container.textContent).toContain("YALA Rider — Passagers");
    expect(container.textContent).toContain("YALA Driver — Chauffeurs");
    expect(container.textContent).toContain("YALA Delivery — Coursiers");
    expect(screen.queryByText("Bientôt sur l'App Store")).toBeNull();
    expect(container.querySelectorAll('img[alt="Télécharger sur l\'App Store"]')).toHaveLength(3);
    expect(container.querySelectorAll('img[alt="Disponible sur Google Play"]')).toHaveLength(3);
    expect(container.textContent).not.toMatch(/appRiderSectionTitle|downloadGlobalNote/);
  });

  test("Arabic shows the passenger/driver/courier sections and App Store notice", () => {
    const { container } = render(<AppDownloadSections t={tFor("ar")} />);

    expect(container.textContent).toContain("YALA Rider — الركاب");
    expect(container.textContent).toContain("YALA Driver — السائقون");
    expect(container.textContent).toContain("YALA Delivery — المندوبون");
    expect(screen.queryByText("قريباً على App Store")).toBeNull();
    expect(container.querySelectorAll('img[alt="حمّل من App Store"]')).toHaveLength(3);
    expect(container.textContent).not.toMatch(/appRiderSectionTitle|downloadGlobalNote/);
  });

  test("explains worldwide downloads and Mauritania operations in every language", () => {
    const en = render(<AppDownloadSections t={tFor("en")} />);
    expect(en.container.textContent).toContain("every country");
    expect(en.container.textContent).toContain("operate in Mauritania");
    en.unmount();

    const fr = render(<AppDownloadSections t={tFor("fr")} />);
    expect(fr.container.textContent).toContain("tous les pays");
    expect(fr.container.textContent).toContain("en Mauritanie");
    fr.unmount();

    const ar = render(<AppDownloadSections t={tFor("ar")} />);
    expect(ar.container.textContent).toContain("جميع البلدان");
    expect(ar.container.textContent).toContain("موريتانيا");
  });
});
