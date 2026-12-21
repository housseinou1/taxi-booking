/**
 * Capture Administrative Correspondence screens for local CEO review.
 * Mock CEO session + stubbed APIs. Does not deploy or call production writes.
 *
 * Usage: node qa/capture-correspondence-admin.cjs [baseUrl]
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

const BASE = (process.argv[2] || "http://127.0.0.1:3010").replace(/\/$/, "");
const OUT = path.join(__dirname, "..", "..", "release", "correspondence-20261219", "screenshots");

const PAGES = [
  { id: "01-dashboard", path: "/admin/correspondence" },
  { id: "02-create-letter", path: "/admin/correspondence/create" },
  { id: "03-templates", path: "/admin/correspondence/templates" },
  { id: "04-incoming", path: "/admin/correspondence/incoming" },
  { id: "05-outgoing", path: "/admin/correspondence/outgoing" },
  { id: "06-pending", path: "/admin/correspondence/pending" },
  { id: "07-archives", path: "/admin/correspondence/archives" },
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
  modules: ["home", "ceo", "ops", "system", "employees", "finance", "security"],
  features: {},
};

const IDENTITY = {
  legal_name: "YALA TECHNOLOGIES – MAURITANIA SUARL",
  arabic_name: "يالا تكنولوجيز – موريتانيا",
  address_display: "Lot N° 0301 K EXT P5 A, Sebkha, Nouakchott, Mauritania",
  email: "support@yalataxi.live",
  website: "www.yalataxi.live",
  nif_display: "—",
  registration_display: "—",
  place_of_issuance_display: "Nouakchott",
  signatory: { name: "Housseinou Sakho" },
  signatory_role: "Founder and CEO",
  signatory_profession: "Computer Engineer and Full Stack Developer",
};

const CATALOG = {
  categories: [
    { key: "administration", label: "General Administration" },
    { key: "hr", label: "Human Resources" },
    { key: "finance", label: "Banking and Financial Administration" },
    { key: "government", label: "Government and Institutional Correspondence" },
    { key: "operations", label: "Operations Management" },
    { key: "custom", label: "Custom Documents" },
  ],
  templates: [
    {
      key: "official_administrative_letter",
      category: "administration",
      name: "Official administrative letter",
      subject: "Official administrative correspondence",
      body: "We hereby address this official administrative letter regarding the matter indicated above.",
    },
    {
      key: "employment_certificate",
      category: "hr",
      name: "Employment certificate",
      subject: "Employment certificate",
      body: "This certifies the employment status of the person named herein.",
    },
  ],
  custom_templates: [],
};

const LOOKUPS = {
  cities: ["Nouakchott", "Nouadhibou", "Toulel"],
  departments: ["Administration", "Human Resources", "Finance", "Operations", "City Management"],
  employees: [{ id: 1, kind: "employee", name: "Amina Mint Ely" }],
  drivers: [],
  couriers: [],
  ambassadors: [],
};

const DOC = {
  id: 1,
  reference: "YALA-ADM-2026-000001",
  subject: "Official administrative correspondence",
  recipient_name: "Administrative Affairs Office",
  department: "Administration",
  city_name: "Nouakchott",
  status: "draft",
  language: "en",
  issued_on: "2026-12-19",
  place_of_issuance: "Nouakchott",
  greeting: "Dear Sir or Madam,",
  body: "We hereby address this official administrative letter regarding the matter indicated above.",
  closing: "Yours faithfully,",
  signature_applied: false,
  stamp_applied: false,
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
    if (p.includes("permissions") || p.endsWith("/admin/me/permissions/")) return route.fulfill(json(PERM));
    if (p.includes("/correspondence/identity")) return route.fulfill(json(IDENTITY));
    if (p.includes("/correspondence/catalog")) return route.fulfill(json(CATALOG));
    if (p.includes("/correspondence/lookups")) return route.fulfill(json(LOOKUPS));
    if (p.includes("/correspondence/dashboard")) {
      return route.fulfill(
        json({
          counts: { draft: 1, pending_approval: 1, approved: 0, signed: 0, issued: 2, archived: 1, cancelled: 0 },
          incoming: 1,
          outgoing: 4,
          recent: [DOC],
        })
      );
    }
    if (p.includes("/correspondence/documents")) {
      const status = url.searchParams.get("status");
      const direction = url.searchParams.get("direction");
      const row = {
        ...DOC,
        status: status || (direction === "incoming" ? "draft" : DOC.status),
        recipient_name: direction === "incoming" ? "Ministry Secretariat" : DOC.recipient_name,
        subject: direction === "incoming" ? "Incoming official letter" : DOC.subject,
      };
      return route.fulfill(json([row]));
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

  const manifest = [];
  for (const item of PAGES) {
    await page.goto(`${BASE}${item.path}`, { waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(2200);
    if (item.id === "02-create-letter") {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(400);
    }
    const shot = async (filePath) => {
      const client = await context.newCDPSession(page);
      const { data } = await client.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
      });
      fs.writeFileSync(filePath, Buffer.from(data, "base64"));
      await client.detach().catch(() => {});
    };
    const desktop = path.join(OUT, `${item.id}-desktop.png`);
    await shot(desktop);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const mobile = path.join(OUT, `${item.id}-mobile.png`);
    await shot(mobile);
    await page.setViewportSize({ width: 1440, height: 960 });
    manifest.push({ page: item.path, desktop: path.basename(desktop), mobile: path.basename(mobile) });
    console.log("captured", item.id);
  }

  const samples = path.join(__dirname, "..", "..", "release", "correspondence-20261219", "samples");
  for (const file of ["YALA-ADM-2026-000001.doc", "YALA-HR-2026-000001.doc", "YALA-ADM-2026-000002.doc"]) {
    const htmlPath = path.join(samples, file.replace(".doc", ".html"));
    fs.copyFileSync(path.join(samples, file), htmlPath);
    await page.setViewportSize({ width: 900, height: 1200 });
    await page.goto(`file://${htmlPath.replace(/\\/g, "/")}`, { waitUntil: "domcontentloaded" });
    const shotPath = path.join(OUT, `${file.replace(".doc", "")}-letter.png`);
    const client = await context.newCDPSession(page);
    const { data } = await client.send("Page.captureScreenshot", { format: "png", fromSurface: true });
    fs.writeFileSync(shotPath, Buffer.from(data, "base64"));
    await client.detach().catch(() => {});
    manifest.push({ sample: file, screenshot: path.basename(shotPath) });
  }

  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log("Wrote", OUT);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
