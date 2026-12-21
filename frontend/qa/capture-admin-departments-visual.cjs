/**
 * Capture visual evidence for all 10 Admin Dashboard departments.
 * Uses a mock CEO session + stubbed API so pages render without production deploy.
 *
 * Usage: node qa/capture-admin-departments-visual.cjs [baseUrl]
 * Default baseUrl: http://127.0.0.1:3000
 */
const { chromium } = require("@playwright/test");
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

const BASE = (process.argv[2] || "http://127.0.0.1:3000").replace(/\/$/, "");
const OUT = path.join(
  __dirname,
  "..",
  "..",
  "release",
  "admin-dashboard-visual-20261218"
);

const DEPARTMENTS = [
  { id: "01-national-overview", path: "/admin", label: "National Overview" },
  { id: "02-city-management", path: "/admin/cities", label: "City Management" },
  { id: "03-driver-management", path: "/admin/drivers", label: "Driver Management" },
  { id: "04-rider-management", path: "/admin/riders", label: "Rider Management" },
  { id: "05-delivery-management", path: "/admin/delivery/couriers", label: "Delivery Management" },
  { id: "06-ambassador-management", path: "/admin/ambassadors", label: "Ambassador Management" },
  { id: "07-financial-management", path: "/admin/ops-center/finance", label: "Financial Management" },
  { id: "08-trust-safety", path: "/admin/trust-safety", label: "Trust & Safety" },
  { id: "09-human-resources", path: "/admin/hr", label: "Human Resources Management" },
  { id: "10-system-administration", path: "/admin/status", label: "System Administration" },
];

const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url")}.sig`;
const USER = {
  id: 1,
  email: "ceo@yala.test",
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
  home_route: "/admin",
  modules: [
    "home",
    "ceo",
    "ops",
    "rides",
    "analytics",
    "drivers",
    "riders",
    "delivery",
    "finance",
    "trust_safety",
    "security",
    "employees",
    "system",
    "support",
  ],
  features: {},
  assigned_city: { id: 1, name: "Nouakchott" },
  authorized_city_names: [
    "Nouakchott",
    "Nouadhibou",
    "Aïoun",
    "Akjoujt",
    "Aleg",
    "Atar",
    "Kaédi",
    "Kiffa",
    "Néma",
    "Rosso",
    "Sélibaby",
    "Tidjikja",
    "Toulel",
    "Zouérat",
  ],
};

function json(data) {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(data),
  };
}

fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const launchOpts = { headless: true };
  const exe = resolveChromium();
  if (exe) launchOpts.executablePath = exe;
  const browser = await chromium.launch(launchOpts);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  await page.route("**/*", async (route) => {
    const request = route.request();
    const type = request.resourceType();
    if (type !== "xhr" && type !== "fetch") return route.continue();
    const url = new URL(request.url());
    const p = url.pathname;

    if (p.includes("permissions") || p.endsWith("/admin/permissions/")) {
      return route.fulfill(json(PERM));
    }
    if (p.includes("/cities/management/operations/")) {
      return route.fulfill(
        json({
          period_label: "All time",
          rows: PERM.authorized_city_names.map((name, index) => ({
            city_id: index + 1,
            name,
            drivers: index === 0 ? 12 : 1,
            riders: 4,
            couriers: 2,
            online_drivers: 1,
            online_couriers: 0,
            completed_rides: 3,
            completed_deliveries: 1,
            service_revenue_mru: "100.00",
            driver_earnings_mru: "70.00",
            courier_earnings_mru: "20.00",
            yala_commission_mru: "30.00",
            ambassador_rewards_mru: "5.00",
          })),
          national: {
            drivers: 25,
            riders: 56,
            couriers: 28,
            online_drivers: 14,
            online_couriers: 4,
            completed_rides: 42,
            completed_deliveries: 14,
            service_revenue_mru: "1400.00",
            driver_earnings_mru: "980.00",
            courier_earnings_mru: "280.00",
            yala_commission_mru: "420.00",
            ambassador_rewards_mru: "70.00",
          },
          unassigned: {
            drivers: 2,
            riders: 1,
            couriers: 0,
            service_revenue_mru: "0.00",
            yala_commission_mru: "0.00",
          },
        })
      );
    }
    if (p.includes("/cities/management/") || p.includes("/cities/")) {
      return route.fulfill(
        json({
          cities: PERM.authorized_city_names.map((name, index) => ({
            id: index + 1,
            name,
            region: name === "Nouakchott" ? "Nouakchott" : "Mauritania",
            is_active: true,
            is_live: true,
            operational_status: "live",
            code: `C${index + 1}`,
            iso_country_code: "MR",
          })),
          regions: [{ id: 1, name: "Nouakchott" }],
          capabilities: {
            can_manage: true,
            can_ceo_actions: true,
            city_management_ready: true,
          },
        })
      );
    }
    if (p.includes("drivers") || p.includes("riders") || p.includes("courier") || p.includes("ambassador")) {
      return route.fulfill(json({ results: [], count: 0, next: null, previous: null }));
    }
    return route.fulfill(json({}));
  });

  const manifest = [];

  for (const dept of DEPARTMENTS) {
    await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.evaluate(
      ({ access, user }) => {
        localStorage.setItem("access", access);
        localStorage.setItem("refresh", access);
        localStorage.setItem("user", JSON.stringify(user));
      },
      { access: jwt, user: USER }
    );
    await page.goto(`${BASE}${dept.path}`, { waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await page.addStyleTag({
      content: "*{font-family:Segoe UI,Tahoma,Arial,sans-serif!important}",
    }).catch(() => {});

    const shot = async (filePath) => {
      const client = await context.newCDPSession(page);
      const { data } = await client.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
      });
      fs.writeFileSync(filePath, Buffer.from(data, "base64"));
      await client.detach().catch(() => {});
    };

    const desktop = path.join(OUT, `${dept.id}-desktop.png`);
    await shot(desktop);

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(500);
    const tablet = path.join(OUT, `${dept.id}-tablet.png`);
    await shot(tablet);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    const mobile = path.join(OUT, `${dept.id}-mobile.png`);
    await shot(mobile);

    await page.setViewportSize({ width: 1440, height: 960 });

    const title = await page.title();
    const brand = await page.locator(".admin-shell__brand-title").first().textContent().catch(() => "");
    manifest.push({
      department: dept.label,
      path: dept.path,
      title,
      brand: (brand || "").trim(),
      files: {
        desktop: path.basename(desktop),
        tablet: path.basename(tablet),
        mobile: path.basename(mobile),
      },
    });
    console.log("captured", dept.id, title);
  }

  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log("Wrote", OUT);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
