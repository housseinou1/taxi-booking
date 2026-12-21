const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const CREDS = "C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local";
const EMAIL = fs.readFileSync(path.join(CREDS, "admin_email.txt"), "utf8").trim();
const OUT = "C:/Users/Housseinou/Projects/Django/taxi-booking/release/document-preview-20261220/screenshots";

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto("http://127.0.0.1:3011/login?next=%2Fadmin%2Fdelivery%2Fcouriers%2F1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });
  await page.goto("http://127.0.0.1:3011/admin/delivery/couriers/1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  console.log("URL", page.url());
  const docsTab = page.getByRole("tab", { name: /Documents/i });
  console.log("DOCS_TAB", await docsTab.count());
  if (await docsTab.count()) await docsTab.click({ force: true });
  await page.waitForTimeout(1000);
  console.log("VIEW", await page.getByRole("button", { name: /^(View|Voir)$/ }).count());
  const photoRow = page.locator("tr").filter({ hasText: /National ID|Profile Photo|Photo de profil|Carte nationale/i }).first();
  console.log("PHOTO_ROW", await photoRow.count());
  if (await photoRow.count()) {
    await photoRow.getByRole("button", { name: /^(View|Voir)$/ }).first().click({ force: true });
  } else if (await page.getByRole("button", { name: /^(View|Voir)$/ }).count()) {
    await page.getByRole("button", { name: /^(View|Voir)$/ }).first().click({ force: true });
  }
  await page.waitForTimeout(2500);
  console.log("VIEWER", await page.locator(".secure-doc-viewer").count());
  console.log("IMG", await page.locator(".secure-doc-viewer__image").count());
  console.log("STATUS", await page.locator(".secure-doc-viewer__status").allTextContents());
  await page.screenshot({ path: path.join(OUT, "debug-courier-viewer.png"), timeout: 60000, animations: "disabled" });
  await browser.close();
})().catch((error) => {
  console.error("DEBUG_FAIL", error.message);
  process.exit(1);
});
