const { chromium } = require("@playwright/test");
const fs = require("fs");

const EMAIL = fs.readFileSync("C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local/admin_email.txt", "utf8").trim();
const TARGETS = JSON.parse(fs.readFileSync("C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local/targets.json", "utf8"));

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto("http://127.0.0.1:3011/login?next=%2Fadmin%2Fdriver-documents", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"], input[name="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"], input[name="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });
  await page.goto("http://127.0.0.1:3011/admin/driver-documents", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="search"]').first().waitFor({ timeout: 20000 });
  const query = await page.evaluate(async (id) => {
    const token = localStorage.getItem("access");
    const response = await fetch(`http://127.0.0.1:8000/admin/documents/register/?page_size=100`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = await response.json();
    const rows = payload.results || payload;
    const row = (Array.isArray(rows) ? rows : []).find((item) => Number(item.driver_id) === Number(id));
    return row?.identification_number || row?.phone_number || String(id);
  }, TARGETS.jpg.driver_id);
  await page.locator('input[type="search"]').first().fill(String(query));
  await page.waitForTimeout(800);
  await page.locator(".driver-docs__table button").filter({ hasText: /Actions/i }).first().click({ force: true });
  await page.getByRole("menuitem", { name: /Prévisualiser|Preview|profile|profil/i }).first().click({ force: true });
  await page.waitForTimeout(1500);
  const modal = await page.evaluate(() => {
    const node = document.querySelector(".admin-modal");
    const rect = node?.getBoundingClientRect();
    return { width: Math.round(rect?.width || 0), hasProfile: Boolean(document.querySelector(".driver-profile-modal")) };
  });
  await page.getByRole("button", { name: /^(Voir|View)$/ }).first().click({ force: true });
  await page.locator(".secure-doc-viewer").waitFor({ timeout: 15000 });
  await page.waitForTimeout(2000);
  const image = await page.evaluate(() => {
    const img = document.querySelector(".secure-doc-viewer__image");
    const canvas = document.querySelector(".secure-doc-viewer__canvas");
    const err = document.querySelector(".secure-doc-viewer__status");
    return {
      hasImg: Boolean(img),
      hasCanvas: Boolean(canvas),
      srcKind: (img?.getAttribute("src") || "").slice(0, 5),
      naturalWidth: img?.naturalWidth || 0,
      naturalHeight: img?.naturalHeight || 0,
      clientWidth: img?.clientWidth || 0,
      clientHeight: img?.clientHeight || 0,
      complete: img?.complete || false,
      status: err?.textContent || "",
    };
  });
  await page.screenshot({
    path: "C:/Users/Housseinou/Projects/Django/taxi-booking/release/document-preview-20261220/screenshots/02-driver-jpg-viewer.png",
    timeout: 60000,
    animations: "disabled",
  });
  console.log(JSON.stringify({ modal, image }));
  await browser.close();
})().catch((error) => {
  console.error("DEBUG_FAIL", error.message);
  process.exit(1);
});
