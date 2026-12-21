const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const OUT = "C:/Users/Housseinou/Projects/Django/taxi-booking/release/document-preview-20261220/screenshots";
const CREDS = "C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local";
const EMAIL = fs.readFileSync(path.join(CREDS, "admin_email.txt"), "utf8").trim();
const TARGETS = JSON.parse(fs.readFileSync(path.join(CREDS, "targets.json"), "utf8"));

async function login(page, nextPath) {
  await page.goto(`http://127.0.0.1:3011/login?next=${encodeURIComponent(nextPath)}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"], input[name="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"], input[name="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await login(page, "/admin/riders");

  await page.goto("http://127.0.0.1:3011/admin/riders", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const includeTest = page.locator("label.drivers-test-toggle input");
  if (await includeTest.count()) await includeTest.check({ force: true });
  await page.waitForTimeout(2000);
  const idRow = page.locator("tr").filter({ hasText: /ID document on file/i }).first();
  if (!(await idRow.count())) throw new Error("No rider with an identity document");
  await idRow.getByRole("button", { name: /details/i }).click({ force: true });
  await page.waitForTimeout(1200);
  const viewId = page.getByRole("button", { name: /view national id document/i });
  await viewId.scrollIntoViewIfNeeded();
  await viewId.click({ force: true });
  await page.locator(".secure-doc-viewer").waitFor({ timeout: 15000 });
  await page.locator(".secure-doc-viewer__image, .secure-doc-viewer canvas").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "08-rider-document-preview.png"), timeout: 60000, animations: "disabled" });
  await page.keyboard.press("Escape");

  await page.goto("http://127.0.0.1:3011/admin/delivery/couriers/1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const docsTab = page.getByRole("tab", { name: /Documents/i });
  if (await docsTab.count()) await docsTab.click({ force: true });
  await page.waitForTimeout(1000);
  const insuranceRow = page.locator("tr").filter({ hasText: /Insurance|Assurance/i }).first();
  const viewButtons = (await insuranceRow.count())
    ? insuranceRow.getByRole("button", { name: /^(View|Voir)$/ })
    : page.getByRole("button", { name: /^(View|Voir)$/ });
  if (!(await viewButtons.count())) throw new Error("Courier view button missing");
  await viewButtons.first().click({ force: true });
  await page.locator(".secure-doc-viewer").waitFor({ timeout: 15000 });
  await page.locator(".secure-doc-viewer canvas, .secure-doc-viewer__image").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "09-courier-document-preview.png"), timeout: 60000, animations: "disabled" });
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:3011/admin/driver-documents", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".driver-docs__name").length >= 1, null, { timeout: 20000 });
  const names = page.locator(".driver-docs__name");
  await names.nth((await names.count()) - 1).scrollIntoViewIfNeeded();
  await names.nth((await names.count()) - 1).click({ force: true });
  await page.locator(".driver-profile-modal").waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const view = page.locator(".doc-review-card").getByRole("button", { name: /^(Voir|View)$/ }).first();
  await view.scrollIntoViewIfNeeded();
  await view.click({ force: true });
  await page.locator(".secure-doc-viewer").waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "10-driver-documents-mobile.png"), timeout: 60000, animations: "disabled" });

  await browser.close();
  console.log("CAPTURE_REST_OK");
})().catch((error) => {
  console.error("CAPTURE_REST_FAIL", error.message);
  process.exit(1);
});
