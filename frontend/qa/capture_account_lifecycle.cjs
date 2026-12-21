const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const OUT = "C:/Users/Housseinou/Projects/Django/taxi-booking/release/account-lifecycle-20261220/screenshots";
const CREDS = "C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local";
const EMAIL = fs.readFileSync(path.join(CREDS, "admin_email.txt"), "utf8").trim();

async function login(page, nextPath, language) {
  await page.goto(`http://127.0.0.1:3011/login?next=${encodeURIComponent(nextPath)}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.evaluate((lang) => localStorage.setItem("sx_language", lang), language);
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"], input[name="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"], input[name="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await login(page, "/admin/drivers", "fr");

  await page.goto("http://127.0.0.1:3011/admin/drivers", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await page.locator(".admin-lib-table, .drivers-table, table").first().evaluate((node) => {
    const scroller = node.closest("[class*='scroll'], .admin-lib-table-wrap, div") || node.parentElement;
    if (scroller) scroller.scrollLeft = scroller.scrollWidth;
  }).catch(() => {});
  await page.screenshot({ path: path.join(OUT, "01-drivers-list-desktop.png"), timeout: 60000, animations: "disabled" });
  const driverActions = page.getByRole("button", { name: /actions/i }).first();
  await driverActions.scrollIntoViewIfNeeded();
  await driverActions.click({ force: true });
  await page.getByRole("menu").waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(OUT, "02-driver-actions-menu.png"), timeout: 60000, animations: "disabled" });
  await page.getByRole("menuitem", { name: /suspendre le compte|suspend account/i }).click({ force: true });
  await page.getByRole("dialog").waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(OUT, "03-driver-suspend-dialog.png"), timeout: 60000, animations: "disabled" });
  await page.getByRole("button", { name: /annuler|cancel/i }).click({ force: true });

  await page.goto("http://127.0.0.1:3011/admin/riders", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /actions/i }).first().click({ force: true });
  await page.getByRole("menu").waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(OUT, "04-rider-actions-menu.png"), timeout: 60000, animations: "disabled" });
  await page.keyboard.press("Escape");

  await page.goto("http://127.0.0.1:3011/admin/delivery/couriers", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /actions/i }).first().scrollIntoViewIfNeeded();
  const courierActions = page.getByRole("button", { name: /actions/i }).first();
  if (await courierActions.count()) {
    await courierActions.click({ force: true });
    await page.getByRole("menu").waitFor({ timeout: 10000 });
  }
  await page.screenshot({ path: path.join(OUT, "05-courier-actions-menu.png"), timeout: 60000, animations: "disabled" });
  await page.keyboard.press("Escape");

  await page.goto("http://127.0.0.1:3011/admin/drivers/archives", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(OUT, "06-driver-archives.png"), timeout: 60000, animations: "disabled" });
  await page.goto("http://127.0.0.1:3011/admin/riders/archives", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "07-rider-archives.png"), timeout: 60000, animations: "disabled" });
  await page.goto("http://127.0.0.1:3011/admin/delivery/archives", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "08-courier-archives.png"), timeout: 60000, animations: "disabled" });

  await page.evaluate(() => localStorage.setItem("sx_language", "ar"));
  await page.goto("http://127.0.0.1:3011/admin/drivers", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: /إجراءات|actions/i }).first().click({ force: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "09-driver-actions-arabic-rtl.png"), timeout: 60000, animations: "disabled" });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.goto("http://127.0.0.1:3011/admin/drivers", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: /actions/i }).first().click({ force: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "10-driver-actions-mobile.png"), timeout: 60000, animations: "disabled" });

  await browser.close();
  console.log("LIFECYCLE_CAPTURE_OK");
})().catch((error) => {
  console.error("LIFECYCLE_CAPTURE_FAIL", error.message);
  process.exit(1);
});
