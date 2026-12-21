/**
 * Capture production-readiness screens from the local admin UI.
 * Uses a local CEO account against the local API. Does not deploy.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

function resolveChromium() {
  const base = path.join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs
    .readdirSync(base)
    .filter((d) => d.startsWith("chromium-"))
    .sort()
    .reverse();
  for (const d of dirs) {
    const candidate = path.join(base, d, "chrome-win64", "chrome.exe");
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

const BASE = (process.argv[2] || "http://127.0.0.1:3011").replace(/\/$/, "");
const OUT = path.join(__dirname, "..", "..", "release", "production-readiness-20261219", "screenshots");
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const launchOpts = { headless: true };
  const exe = resolveChromium();
  if (exe) launchOpts.executablePath = exe;
  const browser = await chromium.launch(launchOpts);
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());

  await page.goto(`${BASE}/login?next=/admin/company-information`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.getByLabel("Email").fill("ceo-verify@yala.local");
  await page.getByLabel("Password").fill("LocalReady-2026!");
  await page.getByRole("button", { name: /Log in/i }).click();
  await page.waitForURL(/\/admin\//, { timeout: 30000 });
  await page.waitForTimeout(1500);

  const shot = async (name) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, name), fullPage: true, animations: "disabled" });
  };

  await page.goto(`${BASE}/admin/company-information`, { waitUntil: "networkidle", timeout: 60000 });
  await page.locator("h3", { hasText: "Company Information" }).waitFor({ timeout: 30000 });
  await page.locator(".corr-panel").getByText("YALA TECHNOLOGIES – MAURITANIA SUARL").waitFor({ timeout: 30000 });
  await shot("01-company-information-desktop-en.png");

  await page.locator(".corr-header select").selectOption("ar");
  await page.waitForTimeout(1000);
  await shot("02-company-information-desktop-ar.png");
  await page.locator(".corr-header select").selectOption("en");
  await page.waitForTimeout(600);

  await page.goto(`${BASE}/admin/correspondence/create?template=official_administrative_letter`, {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await page.locator(".corr-preview").waitFor({ timeout: 20000 });
  await shot("03-letterhead-preview-desktop-en.png");

  await page.goto(`${BASE}/admin/correspondence/templates`, { waitUntil: "networkidle", timeout: 60000 });
  await shot("04-templates-desktop-en.png");

  await page.goto(`${BASE}/admin/correspondence/4`, { waitUntil: "networkidle", timeout: 60000 });
  await page.locator(".corr-preview").waitFor({ timeout: 20000 });
  await shot("05-letter-detail-optional-nif-desktop-en.png");

  await page.goto(`${BASE}/admin/correspondence/pending`, { waitUntil: "networkidle", timeout: 60000 });
  await shot("06-pending-approvals-desktop-en.png");

  await page.goto(`${BASE}/admin/correspondence/archives`, { waitUntil: "networkidle", timeout: 60000 });
  await shot("07-archives-desktop-en.png");

  await page.goto(`${BASE}/admin/driver-documents`, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForSelector(".driver-docs, table", { timeout: 30000 });
  await shot("08-driver-documents-local-ui-desktop-en.png");

  const citySelect = page.getByRole("combobox", { name: /City/i }).first();
  if (await citySelect.count()) {
    await citySelect.click();
    const citySearch = page.getByPlaceholder(/Search city/i);
    if (await citySearch.count()) {
      await citySearch.fill("Toulel");
    }
    await page.waitForTimeout(400);
    await shot("09-driver-documents-cities-desktop-en.png");
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/admin/company-information`, { waitUntil: "networkidle", timeout: 60000 });
  await shot("10-company-information-mobile-en.png");
  await page.goto(`${BASE}/admin/driver-documents`, { waitUntil: "networkidle", timeout: 60000 });
  await shot("11-driver-documents-mobile-en.png");

  await browser.close();
  console.log("SCREENSHOTS_OK", OUT);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
