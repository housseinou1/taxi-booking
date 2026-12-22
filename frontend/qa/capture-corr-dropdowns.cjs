/**
 * Correspondence dropdown menus verification shots.
 * Serves frontend/build, mocks the correspondence API, captures the three
 * dropdowns (sections / document actions / preview+export) in FR + AR.
 */
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { mockFulfill } = require("./admin-mock-api.cjs");

const BUILD = path.resolve(__dirname, "..", "build");
const OUT = "C:/tmp/corr-dropdowns";
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  html: "text/html", js: "text/javascript", css: "text/css",
  png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml",
  json: "application/json", ico: "image/x-icon",
  webmanifest: "application/manifest+json", woff2: "font/woff2", woff: "font/woff",
};

const server = http.createServer((req, res) => {
  let p = path.join(BUILD, decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(BUILD, "index.html");
  res.setHeader("Content-Type", MIME[path.extname(p).slice(1)] || "application/octet-stream");
  fs.createReadStream(p).pipe(res);
});

const DOC = {
  id: 5, reference: "YALA-ADM-2026-000005", direction: "outgoing",
  category: "administration", template_key: "official_administrative_letter",
  department: "Administration", language: "fr", status: "signed", locked: false,
  subject: "Demande de partenariat", recipient_name: "Ministère du Transport",
  recipient_address: "Nouakchott", recipient_email: "", city_name: "Nouakchott",
  place_of_issuance: "Nouakchott", issued_on: "2026-12-22",
  greeting: "Excellence,", body: "Nous avons l'honneur de vous adresser…",
  closing: "Cordialement,", signatory_name: "Housseinou Sakho",
  signature_applied: true, stamp_applied: true, versions: [],
};

const CATALOG = {
  categories: [{ key: "administration", label: "Administration" }],
  templates: [{
    key: "official_administrative_letter", category: "administration",
    name: "Lettre administrative officielle",
    subject: "Demande de partenariat", greeting: "Excellence,",
    body: "Nous avons l'honneur…", closing: "Cordialement,",
  }],
  custom_templates: [],
};

const LOOKUPS = {
  departments: ["Administration"], cities: ["Nouakchott"],
  employees: [], drivers: [], couriers: [], ambassadors: [], signatories: [],
};

const IDENTITY = {
  legal_name: "YALA TECHNOLOGIES – MAURITANIA SUARL",
  arabic_name: "يالا تكنولوجيز – موريتانيا",
  signatory_name: "Housseinou Sakho",
};

function corrRoute(route) {
  const req = route.request();
  if (req.resourceType() !== "xhr" && req.resourceType() !== "fetch") {
    return mockFulfill(route, PERMISSIONS);
  }
  const p = new URL(req.url()).pathname;
  const json = (data) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
  if (p.includes("/correspondence/catalog")) return json(CATALOG);
  if (p.includes("/correspondence/lookups")) return json(LOOKUPS);
  if (p.includes("/correspondence/identity")) return json(IDENTITY);
  if (p.includes("/correspondence/dashboard")) return json({ incoming: 2, outgoing: 5, counts: { draft: 1, signed: 2, issued: 2 }, pending_actions: [], recent: [] });
  if (p.match(/\/correspondence\/documents\/\d+/)) return json(DOC);
  if (p.includes("/correspondence/documents")) return json([DOC]);
  if (p.includes("/correspondence/stamp-usage")) return json({ can_apply: true, rows: [] });
  if (p.includes("/correspondence/") && (p.includes("stamp") || p.includes("signature"))) {
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  }
  return mockFulfill(route, PERMISSIONS);
}

const PERMISSIONS = {
  elevated: true, role: "ceo", display_name: "Housseinou Sakho",
  home_route: "/admin", modules: ["*"], permissions_version: "corr-qa",
};

const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url")}.sig`;
const USER = {
  id: 1, email: "ceo@yala.test", role: "admin", is_staff: true,
  is_superuser: true, user_type: "admin", full_name: "Housseinou Sakho",
};

let PORT = 0;

async function newPage(browser, { w = 1440, h = 900 } = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.route("**/*", corrRoute);
  await page.addInitScript(`
    localStorage.setItem("access", ${JSON.stringify(jwt)});
    localStorage.setItem("refresh", ${JSON.stringify(jwt)});
    localStorage.setItem("user", ${JSON.stringify(JSON.stringify(USER))});
    localStorage.setItem("yala_admin_theme", "light");
    localStorage.removeItem("yala_admin_permissions");
    localStorage.removeItem("yala_admin_permissions_version");
  `);
  return page;
}

async function go(page, route, lang) {
  await page.goto(`http://127.0.0.1:${PORT}${route}`, { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector(".corr-dropdown__trigger", { timeout: 30000 });
  if (lang) {
    const sel = page.locator(".corr-header select");
    if (await sel.count()) {
      await sel.selectOption(lang);
      await page.waitForTimeout(500);
    }
  }
  await page.waitForTimeout(700);
}

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  PORT = server.address().port;
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` }).then(() => console.log("wrote", name));

  // Dashboard FR — sections dropdown open
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence", "fr");
    await shot(page, "corr-dashboard-fr-closed");
    await page.click("#corr-nav-btn");
    await page.waitForTimeout(300);
    await shot(page, "corr-nav-dropdown-fr");
    await page.close();
  }
  // Same in AR (RTL)
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence", "ar");
    await page.click("#corr-nav-btn");
    await page.waitForTimeout(300);
    await shot(page, "corr-nav-dropdown-ar");
    await page.close();
  }
  // Document detail FR — actions + export dropdowns
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence/5", "fr");
    await shot(page, "corr-doc-fr-closed");
    await page.click("#corr-actions-btn");
    await page.waitForTimeout(300);
    await shot(page, "corr-actions-dropdown-fr");
    await page.keyboard.press("Escape");
    await page.click("#corr-export-btn");
    await page.waitForTimeout(300);
    await shot(page, "corr-export-dropdown-fr");
    await page.close();
  }
  // Document detail AR — actions dropdown RTL
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence/5", "ar");
    await page.click("#corr-actions-btn");
    await page.waitForTimeout(300);
    await shot(page, "corr-actions-dropdown-ar");
    await page.close();
  }
  // Mobile — sections dropdown
  {
    const page = await newPage(browser, { w: 390, h: 844 });
    await go(page, "/admin/correspondence", "fr");
    await page.click("#corr-nav-btn");
    await page.waitForTimeout(300);
    await shot(page, "corr-mobile-nav-fr");
    await page.close();
  }

  await browser.close();
  server.close();
  console.log("done");
})().catch((e) => { console.error(e); process.exit(1); });
