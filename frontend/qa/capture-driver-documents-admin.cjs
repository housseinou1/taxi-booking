/**
 * Capture Driver Documents screens for local CEO review.
 * Uses a mock CEO session and the live local register payloads.
 * Does not deploy.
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
const PACK = path.join(__dirname, "..", "..", "release", "driver-documents-20261219");
const OUT = path.join(PACK, "screenshots");
const REGISTER = JSON.parse(fs.readFileSync(path.join(PACK, "register-payload.json"), "utf8"));
const PROFILES = JSON.parse(fs.readFileSync(path.join(PACK, "profiles-payload.json"), "utf8"));

const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 2 })).toString("base64url")}.sig`;
const USER = {
  id: 2,
  email: "ceo-verify@yala.local",
  role: "ceo",
  is_staff: true,
  is_superuser: true,
  user_type: "admin",
  full_name: "Housseinou Sakho",
};
const PERM = {
  role: "ceo",
  role_label: "Founder / CEO",
  elevated: true,
  national_city_access: true,
  authorized_city_names: REGISTER.cities,
  home_route: "/admin",
  modules: ["home", "ceo", "ops", "drivers", "rides", "system"],
  actions: {
    "drivers.verify_documents": true,
    "analytics.export": true,
  },
  feature_flags: {},
};

function json(data) {
  return { status: 200, contentType: "application/json", body: JSON.stringify(data) };
}

fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const launchOpts = { headless: true };
  const exe = resolveChromium();
  if (exe) launchOpts.executablePath = exe;
  const browser = await chromium.launch(launchOpts);
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();

  await page.route("**/*", async (route) => {
    const request = route.request();
    const type = request.resourceType();
    if (type !== "xhr" && type !== "fetch") return route.continue();
    const url = new URL(request.url());
    const p = url.pathname;
    if (p.includes("/auth/me")) return route.fulfill(json(USER));
    if (p.includes("permissions") || p.endsWith("/admin/me/permissions/")) return route.fulfill(json(PERM));
    if (p.includes("/admin/documents/register/export")) {
      return route.fulfill({ status: 200, contentType: "text/csv", body: "Identification number,Full name\n" });
    }
    if (p.includes("/admin/documents/register")) return route.fulfill(json(REGISTER));
    const profileMatch = p.match(/\/admin\/documents\/driver\/(\d+)\/profile\/?$/);
    if (profileMatch) return route.fulfill(json(PROFILES[profileMatch[1]] || { documents: [] }));
    if (p.includes("/history")) return route.fulfill(json({ history: [] }));
    if (p.includes("/access")) {
      return route.fulfill(json({ file_url: "about:blank", expires_in_seconds: 3600 }));
    }
    return route.fulfill(json({}));
  });

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(
    ({ access, user }) => {
      localStorage.setItem("access", access);
      localStorage.setItem("refresh", access);
      localStorage.setItem("user", JSON.stringify(user));
    },
    { access: jwt, user: USER }
  );

  const shot = async (filePath) => {
    await page.screenshot({ path: filePath, fullPage: true, timeout: 90000, animations: "disabled" });
  };

  const openRegister = async (lang) => {
    await page.goto(`${BASE}/admin/driver-documents?lang=${lang}`, {
      waitUntil: "networkidle",
      timeout: 90000,
    });
    await page.waitForSelector(".driver-docs", { timeout: 30000 });
    await page.waitForTimeout(800);
  };

  await openRegister("en");
  await shot(path.join(OUT, "01-register-desktop-en.png"));

  await page.getByRole("combobox", { name: /City/i }).click();
  await page.waitForTimeout(300);
  const citySearch = page.getByPlaceholder(/Search city/i);
  if (await citySearch.count()) {
    await citySearch.fill("Toulel");
    await page.waitForTimeout(300);
  }
  await shot(path.join(OUT, "01b-city-dropdown-desktop-en.png"));
  await page.keyboard.press("Escape");
  await page.locator(".driver-docs__table-wrap").evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  await page.waitForTimeout(200);
  await shot(path.join(OUT, "01c-register-scrolled-desktop-en.png"));
  await page.locator(".driver-docs__table-wrap").evaluate((el) => {
    el.scrollLeft = 0;
  });

  await page.getByRole("button", { name: /Missing Required Documents/i }).click();
  await page.waitForTimeout(400);
  await shot(path.join(OUT, "02-missing-filter-desktop-en.png"));

  await page.getByRole("button", { name: /Reset Filters/i }).click();
  await page.waitForTimeout(300);
  const firstDriver =
    REGISTER.results.find((row) => Number(row.uploaded_documents) > 0)?.full_name ||
    REGISTER.results[0]?.full_name;
  if (firstDriver) {
    await page.getByRole("button", { name: firstDriver }).click();
    await page.waitForSelector(".driver-profile", { timeout: 15000 });
    await page.waitForTimeout(500);
    await shot(path.join(OUT, "03-profile-desktop-en.png"));
    await page.getByRole("button", { name: "Close", exact: true }).click();
  }

  await page.getByRole("button", { name: /Actions|Actions|إجراءات/ }).first().click();
  await page.waitForTimeout(300);
  await shot(path.join(OUT, "03b-actions-desktop-en.png"));
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 834, height: 1112 });
  await openRegister("en");
  await shot(path.join(OUT, "04-register-tablet-en.png"));

  await page.setViewportSize({ width: 390, height: 844 });
  await openRegister("en");
  await shot(path.join(OUT, "05-register-mobile-en.png"));

  await page.setViewportSize({ width: 1440, height: 960 });
  await openRegister("fr");
  await shot(path.join(OUT, "06-register-desktop-fr.png"));

  await openRegister("ar");
  await shot(path.join(OUT, "07-register-desktop-ar.png"));

  await page.setViewportSize({ width: 390, height: 844 });
  await openRegister("fr");
  await shot(path.join(OUT, "08-register-mobile-fr.png"));
  await openRegister("ar");
  await shot(path.join(OUT, "09-register-mobile-ar.png"));

  fs.writeFileSync(
    path.join(OUT, "manifest.json"),
    JSON.stringify(
      {
        base: BASE,
        registered_drivers: REGISTER.statistics.registered_drivers,
        register_count: REGISTER.count,
        cities: REGISTER.cities,
      },
      null,
      2
    )
  );
  console.log("Wrote", OUT);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
