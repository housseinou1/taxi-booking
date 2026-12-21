const { chromium } = require("@playwright/test");
const fs = require("fs");

const CREDS = "C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local";
const EMAIL = fs.readFileSync(`${CREDS}/admin_email.txt`, "utf8").trim();

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto("http://127.0.0.1:3011/login?next=%2Fadmin%2Fdriver-documents", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"], input[name="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"], input[name="password"]').first().press("Enter");
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 25000 });
  await page.goto("http://127.0.0.1:3011/admin/driver-documents", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const info = await page.evaluate(async () => {
    const token = localStorage.getItem("access");
    const register = await fetch("http://127.0.0.1:8000/admin/documents/register/?page_size=200", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = await register.json();
    const rows = payload.results || payload;
    const list = Array.isArray(rows) ? rows : [];
    return {
      status: register.status,
      count: list.length,
      driverIds: list.map((row) => row.driver_id),
      keys: payload && typeof payload === "object" ? Object.keys(payload) : [],
    };
  });
  console.log("REGISTER", info.status, "COUNT", info.count, "IDS", info.driverIds.join(","), "KEYS", info.keys.join(","));
  const visible = await page.locator(".driver-docs__table tbody tr").count();
  console.log("VISIBLE", visible);
  const text = await page.locator(".driver-docs").innerText();
  console.log("HAS_LOADING", /Chargement|Loading/i.test(text));
  console.log("HAS_ERROR", /erreur|error|Impossible/i.test(text));
  await browser.close();
})().catch((error) => {
  console.error("DEBUG_FAIL", error.message);
  process.exit(1);
});
