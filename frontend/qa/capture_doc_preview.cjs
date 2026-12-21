const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const OUT = "C:/Users/Housseinou/Projects/Django/taxi-booking/release/document-preview-20261220/screenshots";
const CREDS = "C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local";
const EMAIL = fs.readFileSync(path.join(CREDS, "admin_email.txt"), "utf8").trim();
const TARGETS = JSON.parse(fs.readFileSync(path.join(CREDS, "targets.json"), "utf8"));

async function login(page) {
  await page.goto("http://127.0.0.1:3011/login?next=%2Fadmin%2Fdriver-documents", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"], input[name="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"], input[name="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });
}

async function registerQuery(page, driverId) {
  return page.evaluate(async (id) => {
    const token = localStorage.getItem("access");
    const response = await fetch(`http://127.0.0.1:8000/admin/documents/register/?page_size=100`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = await response.json();
    const rows = payload.results || payload;
    const row = (Array.isArray(rows) ? rows : []).find((item) => Number(item.driver_id) === Number(id));
    return row?.identification_number || row?.phone_number || String(id);
  }, driverId);
}

async function openDriverModal(page, driverId) {
  await page.goto("http://127.0.0.1:3011/admin/driver-documents", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="search"]').first().waitFor({ timeout: 20000 });
  await page.locator('input[type="search"]').first().fill(String(await registerQuery(page, driverId)));
  await page.waitForTimeout(800);
  await page.locator(".driver-docs__table button").filter({ hasText: /Actions/i }).first().click({ force: true });
  await page.getByRole("menuitem").first().click({ force: true });
  await page.locator(".driver-profile-modal").waitFor({ timeout: 15000 });
  await page.waitForTimeout(1000);
}

async function previewDocument(page, docId) {
  const card = page.locator(`.doc-review-card[data-document-id="${docId}"]`);
  await card.getByRole("button", { name: /^(Voir|View)$/ }).click({ force: true });
  await page.locator(".secure-doc-viewer").waitFor({ timeout: 15000 });
  await page.waitForFunction(() => {
    const img = document.querySelector(".secure-doc-viewer__image");
    const canvas = document.querySelector(".secure-doc-viewer__canvas");
    const alert = document.querySelector(".secure-doc-viewer [role='alert']");
    return Boolean(alert) || (img && img.naturalWidth > 8) || (canvas && canvas.width > 8);
  }, null, { timeout: 20000 });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await login(page);

  await page.goto("http://127.0.0.1:3011/admin/driver-documents", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="search"]').first().waitFor({ timeout: 20000 });
  await page.screenshot({ path: path.join(OUT, "01-driver-documents-desktop.png"), timeout: 60000, animations: "disabled" });

  if (TARGETS.jpg?.driver_id) {
    await openDriverModal(page, TARGETS.jpg.driver_id);
    const modalWidth = await page.evaluate(() => Math.round(document.querySelector(".admin-modal")?.getBoundingClientRect().width || 0));
    console.log("MODAL_WIDTH", modalWidth);
    await page.screenshot({ path: path.join(OUT, "02-driver-document-modal-wide.png"), timeout: 60000, animations: "disabled" });
    await previewDocument(page, TARGETS.jpg.doc_id);
    await page.screenshot({ path: path.join(OUT, "03-driver-jpeg-viewer.png"), timeout: 60000, animations: "disabled" });
    await page.getByRole("button", { name: /Agrandir|Zoom in/i }).click({ force: true });
    await page.getByRole("button", { name: /Pivoter|Rotate/i }).click({ force: true });
    await page.screenshot({ path: path.join(OUT, "04-driver-jpeg-zoom-rotate.png"), timeout: 60000, animations: "disabled" });
    await page.locator(".secure-doc-viewer__btn--close").click({ force: true });
  }

  if (TARGETS.png?.driver_id) {
    await openDriverModal(page, TARGETS.png.driver_id);
    await previewDocument(page, TARGETS.png.doc_id);
    await page.screenshot({ path: path.join(OUT, "05-driver-png-named-viewer.png"), timeout: 60000, animations: "disabled" });
    await page.locator(".secure-doc-viewer__btn--close").click({ force: true });
  }

  if (TARGETS.pdf_ui?.driver_id) {
    await openDriverModal(page, TARGETS.pdf_ui.driver_id);
    await previewDocument(page, TARGETS.pdf_ui.doc_id);
    await page.screenshot({ path: path.join(OUT, "06-driver-pdf-viewer.png"), timeout: 60000, animations: "disabled" });
    const next = page.getByRole("button", { name: /Page suivante|Next page/i });
    if (await next.count()) await next.click({ force: true });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, "07-driver-pdf-page-2.png"), timeout: 60000, animations: "disabled" });
    await page.locator(".secure-doc-viewer__btn--close").click({ force: true });
  }

  if (TARGETS.rider_id) {
    await page.goto("http://127.0.0.1:3011/admin/riders", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    const details = page.getByRole("button", { name: /Details|Détails|View/i }).first();
    if (await details.count()) {
      await details.click({ force: true });
      await page.waitForTimeout(1200);
      const viewDoc = page.getByRole("button", { name: /national id|identity|document/i }).first();
      if (await viewDoc.count()) {
        await viewDoc.click({ force: true });
        await page.locator(".secure-doc-viewer").waitFor({ timeout: 15000 });
        await page.waitForTimeout(1500);
      }
      await page.screenshot({ path: path.join(OUT, "08-rider-document-preview.png"), timeout: 60000, animations: "disabled" });
    }
  }

  if (TARGETS.courier_profile_id) {
    await page.goto(`http://127.0.0.1:3011/admin/delivery/couriers/${TARGETS.courier_profile_id}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    const docsTab = page.getByRole("tab", { name: /Documents/i });
    if (await docsTab.count()) await docsTab.click({ force: true });
    await page.waitForTimeout(800);
    const view = page.getByRole("button", { name: /^(View|Voir)$/ }).first();
    if (await view.count()) {
      await view.click({ force: true });
      await page.locator(".secure-doc-viewer").waitFor({ timeout: 15000 });
      await page.waitForTimeout(1500);
    }
    await page.screenshot({ path: path.join(OUT, "09-courier-document-preview.png"), timeout: 60000, animations: "disabled" });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:3011/admin/driver-documents", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "10-driver-documents-mobile.png"), timeout: 60000, animations: "disabled" });

  await browser.close();
  console.log("CAPTURE_OK");
})().catch((error) => {
  console.error("CAPTURE_FAIL", error.message);
  process.exit(1);
});
