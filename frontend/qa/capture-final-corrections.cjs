/**
 * Captures screenshots for the final-corrections workstream:
 *  - multi-city page (light + dark), incl. the section dropdown
 *  - driver/rider/courier tables with the account Actions menu open
 * Usage: node qa/capture-final-corrections.cjs [outDir]
 */
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { mockFulfill, CLEAR_PERMISSION_CACHE } = require("./admin-mock-api.cjs");

const BUILD = path.resolve(__dirname, "..", "build");
const OUT = process.argv[2] || "C:/tmp/admin-audit/final-corrections";
const PORT = 4897;

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".map": "application/json" };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let fp = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (fp === "/") fp = "/index.html";
      let file = path.join(BUILD, fp);
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(BUILD, "index.html");
      res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(PORT, () => resolve(srv));
  });
}

const PERMISSIONS = {
  role: "ceo",
  permissions_version: "mock",
  modules: {},
  actions: { "drivers.edit": true, "users.delete": true },
  national_city_access: true,
};

const JSON_OK = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

const DRIVER_ROWS = [
  {
    id: 1, user_id: 101, driver_code: "D001", driver_name: "Amadou Ba",
    email: "amadou@mail.com", phone_number: "+221700000001",
    vehicle_plate: "RIM-111", driver_category_label: "Sedan", is_courier: false,
    status: "approved", is_active: true, is_available: true,
    city_name: "Nouakchott", total_rides_completed: 40, average_rating: "4.75",
    license_status: "valid", vehicle_registration_status: "valid",
    insurance_status: "valid", date_joined: "2024-01-10T10:00:00Z",
  },
  {
    id: 2, user_id: 102, driver_code: "D002", driver_name: "Fatou Sow",
    email: "fatou@mail.com", phone_number: "+221700000002",
    vehicle_plate: "RIM-222", driver_category_label: "Van", is_courier: false,
    status: "pending", is_active: true, is_available: false,
    city_name: "Nouadhibou", average_rating: null,
    license_status: "expiring_soon",
    legal_signature: { signature_complete: true },
    date_joined: "2024-03-05T10:00:00Z",
  },
];

const RIDER_ROWS = [
  {
    id: 1, full_name: "Amina Diallo", email: "amina@mail.com",
    phone_number: "+221700000001", rider_status: "approved",
    rider_status_label: "Approved", is_active: true, phone_verified: true,
    has_national_id_document: true, rider_rating_count: 3,
    rider_average_rating: 4.5, date_joined: "2026-01-10T10:00:00Z",
  },
  {
    id: 2, full_name: "Mamadou Sy", email: "mamadou@mail.com",
    phone_number: "+221700000003", rider_status: "pending",
    rider_status_label: "Pending", is_active: true, phone_verified: false,
    has_national_id_document: false, date_joined: "2026-02-01T10:00:00Z",
  },
];

const COURIER_ROWS = [
  {
    id: 11, user_id: 101, name: "Moussa Coura", email: "moussa@yala.test",
    phone_number: "+22245000101", phone_verified: true, is_active: true,
    status: "approved", status_label: "Approved", courier_status: "approved",
    courier_status_label: "Approved", is_suspended: false, suspension_reason: "",
    delivery_mode_enabled: true, courier_online: true,
    vehicle_type: "motorcycle", city_name: "Nouakchott", plate_number: "AB-123",
    total_deliveries_completed: 12, delivery_rating: "4.8",
    signature_complete: true, documents_total: 4, documents_pending: 1,
    documents_approved: 3, date_joined: "2026-02-01T10:00:00Z",
  },
  {
    id: 12, user_id: 102, name: "Aicha Mint", email: "aicha@yala.test",
    phone_number: "+22245000102", phone_verified: false, is_active: true,
    status: "pending", status_label: "Pending", courier_status: "pending",
    courier_status_label: "Pending", is_suspended: false, suspension_reason: "",
    delivery_mode_enabled: false, courier_online: false,
    vehicle_type: "bicycle", city_name: "Atar", plate_number: "",
    total_deliveries_completed: 0, delivery_rating: null,
    signature_complete: false, documents_total: 2, documents_pending: 2,
    documents_approved: 0, date_joined: "2026-04-01T10:00:00Z",
  },
];

function captureMockFulfill(route, permissions) {
  const req = route.request();
  const rt = req.resourceType();
  if (rt !== "xhr" && rt !== "fetch") return route.continue();
  const p = new URL(req.url()).pathname;
  if (p.endsWith("/drivers/list/")) return route.fulfill(JSON_OK(DRIVER_ROWS));
  if (p.endsWith("/auth/admin/riders/")) return route.fulfill(JSON_OK({ count: 2, results: RIDER_ROWS }));
  if (p.endsWith("/deliveries/admin/couriers/")) return route.fulfill(JSON_OK({ count: 2, results: COURIER_ROWS }));
  return mockFulfill(route, permissions);
}

async function gotoAdmin(page, route, theme) {
  await page.addInitScript(
    ([theme, perms]) => {
      localStorage.setItem("yala_token", "mock-access");
      localStorage.setItem("theme", theme);
      localStorage.setItem("yala_admin_theme", theme);
      localStorage.setItem("i18nextLng", "en");
      localStorage.setItem("yala_admin_permissions", JSON.stringify(perms));
      document.documentElement.setAttribute("data-admin-theme", theme);
    },
    [theme, PERMISSIONS]
  );
  await page.route("**/*", (route) => captureMockFulfill(route, PERMISSIONS));
  await page.goto(`http://localhost:${PORT}${route}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1200);
}

function resolveChromium() {
  const base = path.join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse();
  for (const d of dirs) {
    for (const rel of ["chrome-win64\\chrome.exe", "chrome-win\\chrome.exe"]) {
      const p = path.join(base, d, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serve();
  const execPath = resolveChromium();
  const browser = await chromium.launch(execPath ? { executablePath: execPath } : {});
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();

  // Multi-city — light + dark
  for (const theme of ["light", "dark"]) {
    await gotoAdmin(page, "/admin/multi-city", theme);
    await page.screenshot({ path: `${OUT}/multicity-${theme}.png` });
  }

  // Account actions menu open — drivers, riders, couriers (light)
  for (const [route, name] of [["/admin/drivers", "drivers"], ["/admin/riders", "riders"], ["/admin/delivery/couriers", "couriers"]]) {
    await gotoAdmin(page, route, "light");
    const trigger = page.locator(".account-actions__trigger").first();
    if (await trigger.count()) {
      await trigger.click();
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: `${OUT}/${name}-actions-open.png` });
  }

  await browser.close();
  srv.close();
  console.log("done ->", OUT);
}

main().catch((e) => { console.error(e); process.exit(1); });
