const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const OUT = "C:/Users/Housseinou/Projects/Django/taxi-booking/release/account-lifecycle-20261220/screenshots";
const CREDS = "C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local";
const EMAIL = fs.readFileSync(path.join(CREDS, "admin_email.txt"), "utf8").trim();

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto("http://127.0.0.1:3011/login?next=%2Fadmin%2Fdrivers", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });

  await page.goto("http://127.0.0.1:3011/admin/drivers", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: /actions/i }).first().click({ force: true });
  await page.getByRole("menuitem", { name: /suspendre le compte/i }).click({ force: true });
  await page.getByRole("dialog").waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(OUT, "03-driver-suspend-dialog.png"), timeout: 60000, animations: "disabled" });
  await page.getByRole("button", { name: /annuler/i }).click({ force: true });

  await page.goto("http://127.0.0.1:3011/admin/drivers/archives", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "06-driver-archives.png"), timeout: 60000, animations: "disabled" });
  await page.goto("http://127.0.0.1:3011/admin/riders/archives", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "07-rider-archives.png"), timeout: 60000, animations: "disabled" });
  await page.goto("http://127.0.0.1:3011/admin/delivery/archives", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "08-courier-archives.png"), timeout: 60000, animations: "disabled" });

  await browser.close();
  console.log("FORM_CAPTURE_OK");
})().catch((error) => {
  console.error("FORM_CAPTURE_FAIL", error.message);
  process.exit(1);
});
