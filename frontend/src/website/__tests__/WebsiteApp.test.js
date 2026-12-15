import fs from "fs";
import path from "path";
import React from "react";
import { render, screen } from "@testing-library/react";

import WebsiteApp, { WEBSITE_ROUTES } from "../WebsiteApp";
import HomePage from "../HomePage";
import FounderCard, { CEO_CONTACT } from "../FounderCard";
import { WEBSITE_I18N, normalizeWebsiteLang } from "../websiteI18n";

/* The website reads the app's i18n language. Stub it so tests are deterministic. */
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: global.__ysLang || "en", changeLanguage: () => {} } }),
}));

const tFor = (lang) => (key) => WEBSITE_I18N[lang][key] ?? key;

describe("website translations", () => {
  test("all three languages exist", () => {
    expect(Object.keys(WEBSITE_I18N).sort()).toEqual(["ar", "en", "fr"]);
  });

  test("EN/FR/AR have identical key sets", () => {
    const en = Object.keys(WEBSITE_I18N.en).sort();
    expect(Object.keys(WEBSITE_I18N.fr).sort()).toEqual(en);
    expect(Object.keys(WEBSITE_I18N.ar).sort()).toEqual(en);
    expect(en.length).toBeGreaterThan(80);
  });

  test("normalizeWebsiteLang maps variants", () => {
    expect(normalizeWebsiteLang("fr-FR")).toBe("fr");
    expect(normalizeWebsiteLang("ar")).toBe("ar");
    expect(normalizeWebsiteLang("en-GB")).toBe("en");
    expect(normalizeWebsiteLang(undefined)).toBe("en");
    expect(normalizeWebsiteLang("de")).toBe("en");
  });
});

describe("WebsiteApp shell", () => {
  beforeEach(() => { global.__ysLang = "en"; });

  test("renders header, main and footer", () => {
    render(<WebsiteApp route="home" />);
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });

  test("exposes marketing navigation (home, services, cities, partners, about, support)", () => {
    render(<WebsiteApp route="home" />);
    const nav = screen.getByRole("navigation", { name: /main navigation/i });
    expect(nav.textContent).toMatch(/Home/);
    expect(nav.textContent).toMatch(/Services/);
    expect(nav.textContent).toMatch(/Cities/);
    expect(nav.textContent).toMatch(/Partners/);
    expect(nav.textContent).toMatch(/About Us/);
    expect(nav.textContent).toMatch(/Support/);
    expect(WEBSITE_ROUTES).toHaveLength(9);
    expect(WEBSITE_ROUTES).toContain("coverage");
  });

  test("renders the coverage hub and a city page", () => {
    const { unmount } = render(<WebsiteApp route="coverage" />);
    expect(screen.getByRole("main").textContent).toMatch(/13/);
    unmount();

    render(<WebsiteApp route="city" citySlug="nouadhibou" />);
    const main = screen.getByRole("main");
    expect(main.textContent).toMatch(/Nouadhibou/);
    expect(main.textContent).toMatch(/Dakhlet Nouadhibou/);
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      "https://www.yalataxi.live/taxi-nouadhibou"
    );
  });

  test("marks the active route with aria-current", () => {
    render(<WebsiteApp route="home" />);
    const nav = screen.getByRole("navigation", { name: /main navigation/i });
    expect(nav.querySelector('[aria-current="page"]').getAttribute("data-route")).toBe("home");
  });

  test("language selector offers EN, FR, and AR", () => {
    render(<WebsiteApp route="home" />);
    const select = screen.getByLabelText(/language/i);
    const options = [...select.querySelectorAll("option")].map((o) => o.textContent);
    expect(options).toEqual(["EN — English", "FR — Français", "AR — العربية"]);
    expect(select.value).toBe("en");
  });

  test("shows Sign in to app when a session is stored", () => {
    localStorage.setItem("access", "website-test-jwt");
    localStorage.setItem("user", JSON.stringify({ email: "r@test.local", role: "rider" }));
    render(<WebsiteApp route="home" />);
    expect(screen.getByRole("button", { name: /sign in to app/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /my account/i })).toBeInTheDocument();
    localStorage.clear();
  });

  test("login menu routes through /login without exposing bare /admin links", () => {
    const { container } = render(<WebsiteApp route="home" />);
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href") || "");
    expect(links.some((h) => h === "/admin" || h.startsWith("/admin/"))).toBe(false);
    expect(links.some((h) => h.includes("/login") && h.includes("admin"))).toBe(true);
    expect(screen.getByRole("button", { name: /login/i })).toBeInTheDocument();
  });

  test("home highlights nationwide coverage without invented ops statistics", () => {
    const { container } = render(<WebsiteApp route="home" />);
    const text = container.textContent;
    expect(text).toMatch(/13 major cities/i);
    expect(text).not.toContain("148");
  });
});

describe("footer CEO block (privacy-compliant corporate identity)", () => {
  test("keeps the CEO presentation in the footer and off the homepage hero", () => {
    const { container } = render(<WebsiteApp route="home" />);
    const hero = container.querySelector(".ys-hero-mr");
    expect(hero.textContent).not.toMatch(/Housseinou\s+Sakho/i);
    expect(hero.querySelector(".ys-hero-mr__credit")).toBeNull();
    const footer = container.querySelector(".ys-ftr-ceo");
    expect(footer.textContent).toMatch(/Housseinou Sakho/);
    expect(footer.textContent).toMatch(/Founder and CEO/);
    expect(footer.textContent).toMatch(/Computer Engineer and Full Stack Developer/);
    expect(footer.textContent).not.toMatch(/Created by/i);
    expect(screen.getAllByText(/Moving Mauritania Forward/i).length).toBeGreaterThan(0);
    expect(container.querySelector('a[href="mailto:support@yalataxi.live"]')).toBeTruthy();
    expect(container.querySelector('a[href="mailto:sakho@yalataxi.live"]')).toBeNull();
    expect(container.querySelector('a[href="https://www.yalataxi.live"]')).toBeTruthy();
    expect(screen.queryByText(/Created by/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("YALA TECHNOLOGIES – MAURITANIA SUARL").length).toBeGreaterThan(0);
    expect(screen.getByText("Professionalism • Innovation • Organization • Security • Reliability • Excellence")).toBeInTheDocument();
    expect(screen.getAllByText("YALA TECHNOLOGIES – MAURITANIA SUARL").length).toBeGreaterThan(0);
    expect(screen.getByText("About the company")).toBeInTheDocument();
    expect(screen.getByText("The three applications")).toBeInTheDocument();
  });

  test("keeps the approved heading, values and signature in English, French and Arabic", () => {
    const cases = [
      ["en", "Professionalism • Innovation • Organization • Security • Reliability • Excellence", "Founder and CEO", "Computer Engineer and Full Stack Developer"],
      ["fr", "Professionnalisme • Innovation • Organisation • Sécurité • Fiabilité • Excellence", "Fondateur et Directeur Général", "Ingénieur informaticien et développeur full stack"],
      ["ar", "الاحترافية • الابتكار • التنظيم • الأمان • الموثوقية • التميز", "المؤسس والرئيس التنفيذي", "مهندس حاسوب ومطوّر متكامل"],
    ];
    for (const [lang, values, founder, profession] of cases) {
      global.__ysLang = lang;
      const view = render(<WebsiteApp route="home" />);
      const hero = view.container.querySelector(".ys-hero-mr");
      expect(hero.querySelector("h1").textContent).toBe("YALA TECHNOLOGIES – MAURITANIA SUARL");
      expect(hero.textContent).toContain(values);
      expect(hero.textContent).not.toMatch(/On-Demand|à la demande|عند الطلب|Shopping/);
      const banner = view.container.querySelector(".ys-corp__closing");
      expect(banner.textContent).toContain("YALA TECHNOLOGIES – MAURITANIA SUARL");
      expect(banner.textContent).toContain(WEBSITE_I18N[lang].companyClosing2);
      expect(banner.textContent).toContain(WEBSITE_I18N[lang].companyClosing3);
      expect(banner.querySelector(".ys-corp__closing-name").textContent).not.toMatch(/MR|🇲🇷/);
      const footer = view.container.querySelector(".ys-ftr-ceo");
      expect(footer.textContent).toContain("Housseinou Sakho");
      expect(footer.textContent).toContain(founder);
      expect(footer.textContent).toContain(profession);
      expect(footer.textContent).not.toMatch(/Created by|Créé par|أنشأها/);
      expect(WEBSITE_I18N[lang].ftrCeoCreated).toBe("");
      view.unmount();
    }
    global.__ysLang = "en";
  });

  test("retired branding strings are absent from the website source", () => {
    const i18n = fs.readFileSync(path.join(__dirname, "../websiteI18n.js"), "utf8");
    const home = fs.readFileSync(path.join(__dirname, "../HomePage.js"), "utf8");
    const footer = fs.readFileSync(path.join(__dirname, "../WebsiteApp.js"), "utf8");
    expect(i18n).not.toMatch(/Created by|Créé par|أنشأها|Ride • Delivery|On-Demand Services|Services à la demande/);
    expect(home).not.toContain("🇲🇷");
    expect(footer).not.toContain("ftrCeoCreated");
  });
});

describe("customer support contact", () => {
  test("footer carries phone, WhatsApp and support email", () => {
    const { container } = render(<WebsiteApp route="home" />);
    expect(container.querySelector('a[href="tel:+22222114373"]')).toBeTruthy();
    expect(container.querySelector('a[href="https://wa.me/19293036846"]')).toBeTruthy();
    expect(container.querySelector('a[href="mailto:support@yalataxi.live"]')).toBeTruthy();
    expect(container.innerHTML).not.toContain("tel:+22114373");
  });

  test("WhatsApp link opens safely", () => {
    const { container } = render(<WebsiteApp route="home" />);
    const wa = container.querySelector('a[href="https://wa.me/19293036846"]');
    expect(wa.getAttribute("rel")).toContain("noopener");
    expect(wa.getAttribute("target")).toBe("_blank");
  });
});

describe("founder / CEO card (corporate, no personal identity)", () => {
  test("shows the office, role, company and tagline", () => {
    render(<FounderCard t={tFor("en")} />);
    expect(screen.getByText("Housseinou Sakho")).toBeInTheDocument();
    expect(screen.getByText("Chief Executive Officer (CEO)")).toBeInTheDocument();
    expect(screen.getByText("YALA Technologies")).toBeInTheDocument();
    // tagline shares its element with the company name, so match loosely
    expect(screen.getByText(/Moving Mauritania Forward/)).toBeInTheDocument();
  });

  test("uses the official support mailbox", () => {
    const { container } = render(<FounderCard t={tFor("en")} />);
    expect(container.querySelector('a[href^="mailto:sakho"]')).toBeNull();
  });

  test("email and website are clickable and use the official mailbox", () => {
    const { container } = render(<FounderCard t={tFor("en")} />);
    expect(container.querySelector('a[href="mailto:support@yalataxi.live"]')).toBeTruthy();
    expect(container.querySelector('a[href="https://www.yalataxi.live"]')).toBeTruthy();
  });

  test("the public contact address is the official support mailbox", () => {
    // Privacy directive: the corporate contact published in public output is the
    // shared company mailbox, not a personal executive address.
    expect(CEO_CONTACT.email).toBe("support@yalataxi.live");
    expect(CEO_CONTACT.email).not.toMatch(/sakho/i);
  });

  test("is not required on the marketing hero (lives on About when needed)", () => {
    const { container } = render(<HomePage t={tFor("en")} />);
    expect(container.querySelector(".ys-founder")).toBeNull();
    expect(screen.getAllByText(/YALA Technologies/).length).toBeGreaterThan(0);
  });

  test("renders in French and Arabic", () => {
    const fr = render(<FounderCard t={tFor("fr")} />);
    expect(fr.getByText("Directeur Général (CEO)")).toBeInTheDocument();
    expect(fr.getByText("Housseinou Sakho")).toBeInTheDocument();
    fr.unmount();
    const ar = render(<FounderCard t={tFor("ar")} />);
    expect(ar.getByText("الرئيس التنفيذي (CEO)")).toBeInTheDocument();
    expect(ar.getByText("Housseinou Sakho")).toBeInTheDocument();
  });
});

describe("Home page", () => {
  test("renders hero, three app download panels, and four why-yala pillars", () => {
    const { container } = render(<HomePage t={tFor("en")} />);
    expect(container.querySelector(".ys-hero-mr")).toBeTruthy();
    expect(container.querySelectorAll(".ys-app-panel")).toHaveLength(3);
    expect(container.querySelectorAll('[data-testid^="google-play-badge-"]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-testid^="app-store-badge-"]')).toHaveLength(3);
    expect(container.querySelectorAll(".ys-why__item")).toHaveLength(4);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  test("renders French and Arabic copy", () => {
    const fr = render(<HomePage t={tFor("fr")} />);
    expect(fr.getByText(/Pourquoi choisir YALA Technologies/)).toBeInTheDocument();
    fr.unmount();
    const ar = render(<HomePage t={tFor("ar")} />);
    expect(ar.getByText(/لماذا تختار YALA Technologies/)).toBeInTheDocument();
  });

  test("shows active Google Play and App Store controls for all three apps", () => {
    const { container } = render(<HomePage t={tFor("en")} />);
    const apps = [
      [
        "rider",
        "com.yala.rider.mr",
        "/qr/google-play-rider.png",
        "/qr/app-store-rider.png",
        "https://apps.apple.com/us/app/yala-rider/id6840065640",
      ],
      [
        "driver",
        "com.yala.driver.mr",
        "/qr/google-play-driver.png",
        "/qr/app-store-driver.png",
        "https://apps.apple.com/us/app/yala-driver/id6840620880",
      ],
      [
        "delivery",
        "com.yala.delivery.mr",
        "/qr/google-play-delivery.png",
        "/qr/app-store-delivery.png",
        "https://apps.apple.com/us/app/yala-delivery-mauritania/id6841044720",
      ],
    ];

    apps.forEach(([key, packageId, qrPath, appleQrPath, appleUrl]) => {
      const google = container.querySelector(`[data-testid="google-play-badge-${key}"]`);
      expect(google).toBeTruthy();
      expect(google.getAttribute("href")).toBe(
        `https://play.google.com/store/apps/details?id=${packageId}`
      );
      expect(google.getAttribute("target")).toBe("_blank");
      expect(google.getAttribute("rel")).toContain("noopener");
      expect(google.querySelector("img").getAttribute("src")).toBe("/badges/google-play-badge.png");

      const apple = container.querySelector(`[data-testid="app-store-badge-${key}"]`);
      expect(apple).toBeTruthy();
      expect(apple.tagName).toBe("A");
      expect(apple.getAttribute("href")).toBe(appleUrl);
      expect(apple.getAttribute("target")).toBe("_blank");
      expect(apple.getAttribute("rel")).toContain("noopener");
      expect(apple.getAttribute("aria-disabled")).toBeNull();
      expect(apple.querySelector("img").getAttribute("src")).toBe("/badges/app-store-badge.svg");

      const googleQr = container.querySelector(`[data-testid="google-play-qr-${key}"]`);
      expect(googleQr).toBeTruthy();
      expect(googleQr.getAttribute("href")).toBe(
        `https://play.google.com/store/apps/details?id=${packageId}`
      );
      expect(googleQr.querySelector("img").getAttribute("src")).toBe(qrPath);

      const appleQr = container.querySelector(`[data-testid="app-store-qr-${key}"]`);
      expect(appleQr).toBeTruthy();
      expect(appleQr.getAttribute("aria-disabled")).toBeNull();
      const appleQrLink = appleQr.querySelector("a");
      expect(appleQrLink).toBeTruthy();
      expect(appleQrLink.getAttribute("href")).toBe(appleUrl);
      expect(appleQrLink.querySelector("img").getAttribute("src")).toBe(appleQrPath);
    });

    expect(container.querySelectorAll('a[href*="apps.apple.com"]')).toHaveLength(6);
    expect(container.querySelector('a[href*="testflight"]')).toBeNull();
    expect(screen.getAllByText("Android")).toHaveLength(3);
    expect(screen.getAllByText("iOS")).toHaveLength(3);
  });

  test("keeps the download cards concise with no App Store placeholders left", () => {
    const { container } = render(<HomePage t={tFor("en")} />);

    expect(screen.queryByText("Coming soon")).toBeNull();
    expect(container.querySelectorAll(".ys-qr-placeholder")).toHaveLength(0);
    expect(container.querySelectorAll('a[href*="apps.apple.com"]')).toHaveLength(6);
    expect(screen.queryByText(/TestFlight|Apple approves|not been released/i)).toBeNull();
    expect(container.querySelector(".ys-app-panel__desc")).toBeNull();
    expect(screen.queryByText(/Scan to download/i)).toBeNull();
    expect(container.querySelectorAll(".ys-qr-card__platform")).toHaveLength(6);
  });
});

describe("RTL", () => {
  test("Arabic sets dir=rtl on the site root", () => {
    global.__ysLang = "ar";
    const { container } = render(<WebsiteApp route="home" />);
    expect(container.querySelector(".yala-site").getAttribute("dir")).toBe("rtl");
    global.__ysLang = "en";
  });

  test("English sets dir=ltr", () => {
    global.__ysLang = "en";
    const { container } = render(<WebsiteApp route="home" />);
    expect(container.querySelector(".yala-site").getAttribute("dir")).toBe("ltr");
  });
});

