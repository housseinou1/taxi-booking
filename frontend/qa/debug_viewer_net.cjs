const { chromium } = require("@playwright/test");
const fs = require("fs");

const EMAIL = fs.readFileSync("C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local/admin_email.txt", "utf8").trim();
const TARGETS = JSON.parse(fs.readFileSync("C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local/targets.json", "utf8"));

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const events = [];
  page.on("request", (req) => {
    if (req.url().includes("/file") || req.url().includes("/access")) {
      events.push({ type: "req", url: req.url().replace(/\?.*/, ""), method: req.method() });
    }
  });
  page.on("response", (res) => {
    if (res.url().includes("/file") || res.url().includes("/access")) {
      events.push({
        type: "res",
        url: res.url().replace(/\?.*/, ""),
        status: res.status(),
        mime: res.headers()["content-type"] || "",
      });
    }
  });
  page.on("requestfailed", (req) => {
    if (req.url().includes("/file") || req.url().includes("/access")) {
      events.push({ type: "fail", url: req.url().replace(/\?.*/, ""), error: req.failure()?.errorText || "" });
    }
  });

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
  await page.getByRole("menuitem").first().click({ force: true });
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /^(Voir|View)$/ }).first().click({ force: true });
  await page.waitForTimeout(18000);
  const ui = await page.evaluate(() => ({
    viewer: Boolean(document.querySelector(".secure-doc-viewer")),
    img: Boolean(document.querySelector(".secure-doc-viewer__image")),
    status: document.querySelector(".secure-doc-viewer__status")?.textContent || "",
    alert: document.querySelector(".secure-doc-viewer [role='alert']")?.textContent || "",
  }));
  console.log(JSON.stringify({ events, ui }));
  await browser.close();
})().catch((error) => {
  console.error("DEBUG_FAIL", error.message);
  process.exit(1);
});
