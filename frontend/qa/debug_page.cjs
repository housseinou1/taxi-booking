const { chromium } = require("@playwright/test");
const fs = require("fs");

const EMAIL = fs.readFileSync("C:/Users/Housseinou/AppData/Local/Temp/yala_doc_preview_local/admin_email.txt", "utf8").trim();

(async () => {
  const login = await fetch("http://127.0.0.1:8000/auth/login/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: "LocalDocPreview-2026" }),
  });
  const auth = await login.json();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto("http://127.0.0.1:3011/login?next=%2Fadmin%2Fdriver-documents", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);
  await page.evaluate(() => localStorage.setItem("sx_language", "fr"));
  await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"], input[name="password"]').first().fill("LocalDocPreview-2026");
  await page.locator('input[type="password"], input[name="password"]').first().press("Enter");
  await page.waitForTimeout(4000);
  const state = await page.evaluate(() => ({
    url: location.href,
    search: Boolean(document.querySelector('input[type="search"]')),
    login: Boolean(document.querySelector('input[type="password"]')),
    heading: document.querySelector("h1,h2")?.textContent || "",
  }));
  console.log(JSON.stringify({ loginStatus: login.status, hasAccess: Boolean(auth.access), state }));
  await browser.close();
})().catch((error) => {
  console.error("DEBUG_FAIL", error.message);
  process.exit(1);
});
