import fs from "fs";
import path from "path";

import { CORPORATE_IDENTITY, FORBIDDEN_PUBLIC_PHRASES } from "../approvedCorporateIdentity";
import { WEBSITE_I18N } from "../websiteI18n";

const root = path.join(__dirname, "..", "..", "..", "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

const PUBLIC_SOURCES = [
  "frontend/src/website/websiteI18n.js",
  "frontend/src/website/HomePage.js",
  "frontend/src/website/WebsiteApp.js",
  "frontend/src/landing/LandingPage.js",
  "frontend/public/index.html",
  "frontend/src/locales/en/translation.json",
  "frontend/src/locales/fr/translation.json",
  "frontend/src/locales/ar/translation.json",
  "release/CEO_PERMANENT_REQUIREMENTS.md",
];

describe("permanent corporate identity", () => {
  test("the requirements record names the approved identity and forbids Created by", () => {
    const record = read("release/CEO_PERMANENT_REQUIREMENTS.md");
    expect(record).toContain(CORPORATE_IDENTITY.legalName);
    expect(record).toContain(CORPORATE_IDENTITY.values.en);
    expect(record).toContain(CORPORATE_IDENTITY.signature.name);
    expect(record).toContain(CORPORATE_IDENTITY.signature.role.en);
    expect(record).toContain(CORPORATE_IDENTITY.signature.profession.en);
    expect(record).toContain("Created by");
    expect(record).toMatch(/must not|Forbidden/i);
  });

  test("website copy in every language comes from the identity record", () => {
    for (const lang of ["en", "fr", "ar"]) {
      expect(WEBSITE_I18N[lang].heroBrand).toBe(CORPORATE_IDENTITY.legalName);
      expect(WEBSITE_I18N[lang].heroKicker).toBe(CORPORATE_IDENTITY.values[lang]);
      expect(WEBSITE_I18N[lang].companyName).toBe(CORPORATE_IDENTITY.legalName);
      expect(WEBSITE_I18N[lang].companyClosing1).toBe(CORPORATE_IDENTITY.legalName);
      expect(WEBSITE_I18N[lang].fdName).toBe(CORPORATE_IDENTITY.signature.name);
      expect(WEBSITE_I18N[lang].ftrCeoFounder).toBe(CORPORATE_IDENTITY.signature.role[lang]);
      expect(WEBSITE_I18N[lang].ftrCeoProfession).toBe(CORPORATE_IDENTITY.signature.profession[lang]);
      expect(WEBSITE_I18N[lang].ftrCeoCreated).toBe("");
      expect(WEBSITE_I18N[lang].heroCredit).toBe("");
    }
  });

  test("the browser title and static shell keep the approved company name", () => {
    const company = JSON.parse(read("frontend/src/website/seo/company.json"));
    expect(company.company.nameByLang).toEqual(CORPORATE_IDENTITY.browserTitle);
    const html = read("frontend/public/index.html");
    expect(html).toContain(`<title>${CORPORATE_IDENTITY.browserTitle.en}</title>`);
    expect(html).not.toMatch(/<title>[^<]*Yala Delivery[^<]*<\/title>/);
    expect(html).toContain(
      `name="apple-mobile-web-app-title" content="${CORPORATE_IDENTITY.browserTitle.en}"`
    );
    const manifest = JSON.parse(read("frontend/public/manifest.json"));
    expect(manifest.name).toBe(CORPORATE_IDENTITY.browserTitle.en);
    expect(manifest.short_name).toBe("YALA Technologies");
    expect(manifest.name).not.toMatch(/Yala Delivery/i);

    const app = read("frontend/src/App.js");
    expect(app).toContain("const USE_NEW_WEBSITE_HOME = true;");
    expect(app).toContain('from \'./documentTitle\'');
    expect(app).toContain("applyDocumentTitle");
    // Delivery must never be hard-assigned as the default website/admin title.
    expect(app).not.toMatch(
      /if \(getWebsiteRoute\(currentPath\)\) return;[\s\S]{0,240}document\.title = "Yala Delivery"/
    );

    const titlePolicy = read("frontend/src/documentTitle.js");
    expect(titlePolicy).toContain("approvedCorporateIdentity");
    expect(titlePolicy).toContain("corporateBrowserTitle");
    expect(titlePolicy).toContain('delivery: "Yala Delivery"');
    expect(titlePolicy).toMatch(/isAdminPath/);
    expect(titlePolicy).toMatch(/isPublicWebsitePath/);
  });

  test("public sources do not contain a retired credit line", () => {
    for (const relativePath of PUBLIC_SOURCES) {
      if (relativePath.endsWith("CEO_PERMANENT_REQUIREMENTS.md")) continue;
      const source = read(relativePath);
      for (const phrase of FORBIDDEN_PUBLIC_PHRASES) {
        expect(source).not.toContain(phrase);
      }
    }
  });

  test("the company heading is not prefixed with MR", () => {
    const home = read("frontend/src/website/HomePage.js");
    expect(home).not.toMatch(/MR\s*\{t\("companyClosing1"\)\}/);
    expect(home).not.toMatch(/MR\s*\{t\("heroBrand"\)\}/);
    expect(home).not.toContain("🇲🇷");
  });
});
