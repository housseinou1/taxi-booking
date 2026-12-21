const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const CREDS = "C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local";
const EMAIL = fs.readFileSync(path.join(CREDS, "admin_email.txt"), "utf8").trim();
const OUT = "C:/Users/Housseinou/Projects/Django/taxi-booking/release/document-preview-20261220/screenshots";

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto("http://127.0.0.1:3011/login?next=%2Fadmin%2Friders", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });
  await page.goto("http://127.0.0.1:3011/admin/riders", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.locator("label.drivers-test-toggle input").check({ force: true });
  await page.waitForTimeout(2000);
  console.log("ID_ROWS", await page.locator("tr").filter({ hasText: /ID document on file/i }).count());
  const idRow = page.locator("tr").filter({ hasText: /ID document on file/i }).first();
  await idRow.getByRole("button", { name: /details/i }).click({ force: true });
  await page.waitForTimeout(1500);
  const viewId = page.getByRole("button", { name: /view national id document/i });
  console.log("VIEW_BTN", await viewId.count());
  await viewId.scrollIntoViewIfNeeded();
  await viewId.click({ force: true });
  await page.waitForTimeout(2500);
  console.log("VIEWER", await page.locator(".secure-doc-viewer").count());
  console.log("IMG", await page.locator(".secure-doc-viewer__image").count());
  console.log("STATUS", await page.locator(".secure-doc-viewer__status").allTextContents());
  console.log("ERROR", await page.locator(".riders-detail__error").allTextContents());
  await page.screenshot({ path: path.join(OUT, "debug-rider-viewer.png"), timeout: 60000, animations: "disabled" });
  await browser.close();
})().catch((error) => {
  console.error("DEBUG_FAIL", error.message);
  process.exit(1);
});
