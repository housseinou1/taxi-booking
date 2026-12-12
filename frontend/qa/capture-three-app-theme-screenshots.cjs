const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const http = require("http");

function resolveChromium() {
  const base = path.join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse();
  for (const d of dirs) {
    const p = path.join(base, d, "chrome-win64", "chrome.exe");
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

const BUILD = path.join(__dirname, "..", "build");
const OUT = path.join(__dirname, "..", "..", "release", "screenshots", "mauritania-theme");
const PORT = 5611;
const BASE = `http://127.0.0.1:${PORT}`;

const MIME = {
  ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".map": "application/json",
  ".txt": "text/plain",
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(new URL(req.url, BASE).pathname);
      let filePath = path.join(BUILD, urlPath);
      if (!filePath.startsWith(BUILD)) { res.writeHead(403).end(); return; }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(BUILD, "index.html");
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(PORT, "127.0.0.1", () => resolve(server));
  });
}

const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 42 })).toString("base64url")}.sig`;

const USERS = {
  driver: { id: 42, email: "ahmed@example.com", role: "driver", user_type: "driver", first_name: "Ahmed", last_name: "Driver", full_name: "Ahmed Driver" },
  rider: { id: 43, email: "fatou@example.com", role: "rider", user_type: "rider", first_name: "Fatou", last_name: "Rider", full_name: "Fatou Rider" },
};

const BASE_DRIVER = {
  id: 42, driver_id: "DRV-0042", first_name: "Ahmed", last_name: "Driver",
  email: "ahmed@example.com", phone_number: "+222 45 67 89 01",
  is_available: true, driver_level: "gold", status: "approved",
  city_name: "Nouakchott", date_joined: "2023-03-14T10:00:00Z",
  preferred_language: "fr", average_rating: 4.8,
};

const PROFILE = {
  first_name: "Ahmed", last_name: "Driver", status: "approved",
  level: { current_level: "gold", points: 4200, next_level_points: 6000, next_level: "platinum" },
  vehicle: {
    make: "Toyota", model: "Corolla", color: "White", plate_number: "NKC-1234",
    car_type: "economy", year: 2019, category: "Sedan", is_verified: true,
  },
};

const STATS = { average_rating: 4.8, total_rides_completed: 120, level_points: 4200, next_level_points: 6000 };

const COURIER_ACCOUNT = {
  id: 42, first_name: "Ahmed", last_name: "Driver", email: "ahmed@example.com",
  phone_number: "+222 45 67 89 01", courier_code: "YALA-DLV-042",
  delivery_type: "motorcycle", status: "approved", city_name: "Nouakchott",
};

const doc = (type, extra = {}) => ({
  document_type: type, file: "https://example.com/media/doc.pdf", status: "approved",
  uploaded_at: "2025-11-02T09:00:00Z", ...extra,
});
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

const DOCUMENTS = {
  documents: [
    doc("license", { expires_at: inDays(540), days_until_expiry: 540 }),
    doc("national_id", {}),
    doc("profile_photo", {}),
    doc("insurance", { status: "pending_review", expires_at: inDays(277), days_until_expiry: 277 }),
    doc("carte_grise", { status: "rejected", rejection_reason: "Document is not readable — please upload a clearer photo." }),
    doc("vignette", { expires_at: inDays(12), days_until_expiry: 12 }),
  ],
};

const LEGAL_OK = { signature_complete: true, agreement_current: true, compliance_current: true, blocked: false, requires_resign: false };
const LEGAL_STATUS = { driver: LEGAL_OK, ride: LEGAL_OK, rider: LEGAL_OK, courier: LEGAL_OK };

let currentRole = "driver";

(async () => {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const launchOpts = { headless: true };
  const exe = resolveChromium();
  if (exe) launchOpts.executablePath = exe;
  const browser = await chromium.launch(launchOpts);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

  await page.route("**/*", (route) => {
    const r = route.request();
    const t = r.resourceType();
    if (t !== "xhr" && t !== "fetch") return route.continue();
    const p = new URL(r.url()).pathname;
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (p.includes("/drivers/me/documents/")) return json(DOCUMENTS);
    if (p.includes("/drivers/me/profile/")) return json(PROFILE);
    if (p.includes("/drivers/me/stats/")) return json(STATS);
    if (p.includes("/drivers/me/feedback/reviews/")) return json({ results: [] });
    if (p.includes("/drivers/me/achievements/")) return json({ achievements: [] });
    if (p.includes("/drivers/me/")) return json(BASE_DRIVER);
    if (p.includes("/legal/status/")) return json(LEGAL_STATUS);
    if (p.includes("/legal/versions/")) return json({});
    if (p.includes("/deliveries/courier/onboarding/")) return json({ ready: true, driver_status: "approved", steps: [] });
    if (p.includes("/deliveries/courier/earnings/")) return json({ today: 0, week: 0, month: 0 });
    if (p.includes("/deliveries/driver/mode/")) return json({ enabled: true });
    if (p.includes("/deliveries/courier/account/")) return json(COURIER_ACCOUNT);
    if (p.includes("/deliveries/")) return json({});
    if (p.includes("/payments/withdrawals/")) return json({ available_balance: "0", withdrawals: [] });
    if (p.includes("/payments/payout-methods/")) return json([]);
    if (p.includes("/payments/methods/")) return json([]);
    if (p.includes("/rides/history/")) return json([]);
    if (p.includes("/riders/me/")) return json(USERS.rider);
    if (p.includes("/auth/me") || p.includes("/auth/session")) return json(USERS[currentRole]);
    return json({});
  });

  const setRole = async (role) => {
    currentRole = role;
    await page.goto(`${BASE}/login`);
    await page.evaluate(({ jwt: access, user }) => {
      localStorage.clear();
      localStorage.setItem("access", access);
      localStorage.setItem("refresh", access);
      localStorage.setItem("user", JSON.stringify(user));
    }, { jwt, user: USERS[role] });
  };

  const shot = async (route, file, { menuBtn } = {}) => {
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2500);
    if (menuBtn) {
      const btn = page.locator(menuBtn).first();
      if (await btn.count()) {
        await btn.click();
        await page.waitForTimeout(900);
      } else {
        console.warn("menu button not found:", menuBtn, "on", route);
      }
    }
    await page.screenshot({ path: path.join(OUT, file), fullPage: false });
    console.log("wrote", file);
  };

  // --- Driver app ---
  await setRole("driver");
  await shot("/driver", "driver-01-menu.png", { menuBtn: ".driver-dashboard-content__menu-btn" });
  await shot("/driver/profile", "driver-02-my-profile.png");
  await shot("/driver/account", "driver-03-account.png");
  await shot("/driver/vehicle", "driver-04-vehicle.png");
  await shot("/driver/documents", "driver-05-documents.png");

  // --- Rider app ---
  await setRole("rider");
  await shot("/rider-dashboard", "rider-01-menu.png", { menuBtn: ".rider-home__menu-btn" });
  await shot("/rider-profile", "rider-02-profile.png");

  // --- Delivery app (courier = driver role) ---
  await setRole("driver");
  await shot("/delivery/courier", "delivery-01-menu.png", { menuBtn: ".cce-menu-btn" });
  await shot("/delivery/account", "delivery-02-account.png");

  await browser.close();
  server.close();
})().catch((err) => { console.error(err); process.exit(1); });
