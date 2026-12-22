/**
 * Top-nav professional redesign verification shots.
 * Serves frontend/build statically, mocks all API calls, captures
 * desktop/tablet/mobile x en/fr/ar x light/dark x dropdown/active states.
 */
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { mockFulfill } = require("./admin-mock-api.cjs");

const BUILD = path.resolve(__dirname, "..", "build");
const OUT = "C:/tmp/topnav";
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  html: "text/html", js: "text/javascript", css: "text/css",
  png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml",
  json: "application/json", ico: "image/x-icon",
  webmanifest: "application/manifest+json", woff2: "font/woff2", woff: "font/woff",
};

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

const server = http.createServer((req, res) => {
  let p = path.join(BUILD, decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(BUILD, "index.html");
  res.setHeader("Content-Type", MIME[path.extname(p).slice(1)] || "application/octet-stream");
  fs.createReadStream(p).pipe(res);
});

const PERMISSIONS = {
  elevated: true, role: "ceo", display_name: "Housseinou Sakho",
  home_route: "/admin", modules: ["*"], permissions_version: "topnav-qa",
};

const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url")}.sig`;
const USER = {
  id: 1, email: "ceo@yala.test", role: "admin", is_staff: true,
  is_superuser: true, user_type: "admin", full_name: "Housseinou Sakho",
};

function initScript(lang, theme) {
  return `
    localStorage.setItem("access", ${JSON.stringify(jwt)});
    localStorage.setItem("refresh", ${JSON.stringify(jwt)});
    localStorage.setItem("user", ${JSON.stringify(JSON.stringify(USER))});
    localStorage.setItem("yala-admin-hr-lang", ${JSON.stringify(lang)});
    localStorage.setItem("yala_admin_theme", ${JSON.stringify(theme)});
    localStorage.setItem("yala_admin_city_id", "1");
    localStorage.removeItem("yala_admin_permissions");
    localStorage.removeItem("yala_admin_permissions_version");
    sessionStorage.removeItem("yala_admin_permissions");
  `;
}

async function newPage(browser, { w, h, lang, theme }) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.route("**/*", (route) => mockFulfill(route, PERMISSIONS));
  await page.addInitScript(initScript(lang, theme));
  return page;
}

async function go(page, route) {
  await page.goto(`http://127.0.0.1:PORT${route}`.replace("PORT", PORT), { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector(".admin-shell__primary-nav", { state: "attached", timeout: 30000 });
  await page.waitForTimeout(900);
}

async function openGroup(page, name) {
  const wrap = page.locator(`.admin-shell__nav-mega-wrap:not(.admin-shell__nav-mega-wrap--overflowed):not(.admin-shell__nav-mega-wrap--more):has(.admin-shell__nav-top-label:text-is("${name}"))`);
  if (await wrap.count()) {
    const btn = wrap.first().locator("> .admin-shell__nav-top");
    await btn.hover();
    await btn.click();
    await page.waitForTimeout(350);
    return;
  }
  // Group lives in the More dropdown — open More, then its section is visible.
  await page.click(".admin-shell__nav-top--more");
  await page.waitForTimeout(350);
}

let PORT = 0;

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  PORT = server.address().port;
  const launchOpts = { headless: true };
  const exe = resolveChromium();
  if (exe) launchOpts.executablePath = exe; else launchOpts.channel = "chrome";
  const browser = await chromium.launch(launchOpts);
  const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` }).then(() => console.log("wrote", name));

  // ---- Desktop 1920: full single row, all languages, both themes ----
  for (const [lang, theme] of [["en", "light"], ["fr", "light"], ["ar", "light"], ["en", "dark"]]) {
    const page = await newPage(browser, { w: 1920, h: 1000, lang, theme });
    await go(page, "/admin");
    await shot(page, `desktop-1920-${lang}-${theme}`);
    await page.close();
  }

  // ---- Open dropdown (System Administration — largest menu) ----
  {
    const page = await newPage(browser, { w: 1920, h: 1000, lang: "en", theme: "light" });
    await go(page, "/admin");
    await openGroup(page, "System Administration");
    await shot(page, "desktop-1920-en-dropdown-admin");
    await page.close();
  }
  {
    const page = await newPage(browser, { w: 1920, h: 1000, lang: "ar", theme: "light" });
    await go(page, "/admin");
    await openGroup(page, "إدارة النظام");
    await shot(page, "desktop-1920-ar-dropdown-rtl");
    await page.close();
  }
  {
    const page = await newPage(browser, { w: 1920, h: 1000, lang: "fr", theme: "light" });
    await go(page, "/admin");
    await openGroup(page, "Gestion RH");
    await shot(page, "desktop-1920-fr-dropdown-hr");
    await page.close();
  }

  // ---- Active section (gold underline on current module) ----
  {
    const page = await newPage(browser, { w: 1920, h: 1000, lang: "en", theme: "dark" });
    await go(page, "/admin/correspondence");
    await shot(page, "desktop-1920-en-dark-active-admin");
    await page.close();
  }

  // ---- Laptop 1366 ----
  {
    const page = await newPage(browser, { w: 1366, h: 850, lang: "fr", theme: "light" });
    await go(page, "/admin");
    await shot(page, "laptop-1366-fr-light");
    await page.close();
  }

  // ---- Narrow desktop / tablet → More overflow ----
  {
    const page = await newPage(browser, { w: 1120, h: 800, lang: "en", theme: "light" });
    await go(page, "/admin");
    await shot(page, "narrow-1120-en-light");
    const more = page.locator(".admin-shell__nav-top--more");
    if (await more.count()) {
      await more.click();
      await page.waitForTimeout(350);
      await shot(page, "narrow-1120-en-more-open");
    }
    await page.close();
  }

  // ---- Tablet 1024 (nav row boundary) ----
  {
    const page = await newPage(browser, { w: 1024, h: 800, lang: "en", theme: "light" });
    await go(page, "/admin");
    await shot(page, "tablet-1024-en-light");
    const more = page.locator(".admin-shell__nav-top--more");
    if (await more.count()) {
      await more.click();
      await page.waitForTimeout(350);
      await shot(page, "tablet-1024-en-more-open");
    }
    await page.close();
  }

  // ---- Mobile 390: hamburger drawer + accordion ----
  for (const lang of ["en", "ar"]) {
    const page = await newPage(browser, { w: 390, h: 844, lang, theme: "light" });
    await go(page, "/admin");
    await shot(page, `mobile-390-${lang}-closed`);
    await page.click(".admin-shell__menu-btn");
    await page.waitForTimeout(400);
    await shot(page, `mobile-390-${lang}-drawer`);
    await openGroup(page, lang === "ar" ? "إدارة النظام" : "System Administration");
    await shot(page, `mobile-390-${lang}-accordion`);
    await page.close();
  }

  // ---- Tablet 834 drawer ----
  {
    const page = await newPage(browser, { w: 834, h: 1112, lang: "fr", theme: "dark" });
    await go(page, "/admin");
    await page.click(".admin-shell__menu-btn");
    await page.waitForTimeout(400);
    await shot(page, "tablet-834-fr-dark-drawer");
    await page.close();
  }

  await browser.close();
  server.close();
  console.log("done");
})().catch((e) => { console.error(e); process.exit(1); });
