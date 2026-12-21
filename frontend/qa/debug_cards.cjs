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
    return { found: Boolean(row), driver_id: row?.driver_id || null, query: row?.identification_number || row?.phone_number || String(id) };
  }, TARGETS.jpg.driver_id);
  await page.locator('input[type="search"]').first().fill(String(query.query));
  await page.waitForTimeout(800);
  const visibleActions = await page.locator(".driver-docs__table button").filter({ hasText: /Actions/i }).count();
  await page.locator(".driver-docs__table button").filter({ hasText: /Actions/i }).first().click({ force: true });
  await page.getByRole("menuitem").first().click({ force: true });
  await page.waitForTimeout(2500);
  const cards = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".doc-review-card")).map((node) => ({
      id: node.getAttribute("data-document-id"),
      buttons: Array.from(node.querySelectorAll("button")).map((btn) => btn.textContent.trim()).slice(0, 3),
    }))
  );
  console.log(JSON.stringify({ targetDoc: TARGETS.jpg.doc_id, targetDriver: TARGETS.jpg.driver_id, queryFound: query.found, visibleActions, cards }));
  await browser.close();
})().catch((error) => {
  console.error("DEBUG_FAIL", error.message);
  process.exit(1);
});
