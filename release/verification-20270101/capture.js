/* Authenticated verification capture for the 3-app x 3-language matrix.
 * Local dev build (npm start on :3000) + local backend (:8000).
 * Env: APP=rider|driver|delivery  EMAIL=...  PASSWORD=...
 * Usage: node release/verification-20270101/capture.js
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const WEB = process.env.WEB_BASE || "http://localhost:3000";
const API = process.env.API_BASE || "http://127.0.0.1:8000";
const APP = process.env.APP || "rider";
const EMAIL = process.env.EMAIL;
const PASSWORD = process.env.PASSWORD;
const OUT = path.join(__dirname, "screenshots");

const PAGES = {
  rider: [
    { path: "/rider", name: "dashboard" },
    { path: "/delivery", name: "delivery-menu" },
    { path: "/rider-history", name: "history" },
    { path: "/wallet", name: "wallet" },
    { path: "/rider-profile", name: "profile" },
    { path: "/settings", name: "settings" },
  ],
  driver: [
    { path: "/driver", name: "dashboard" },
    { path: "/driver/earnings", name: "earnings" },
    { path: "/driver/wallet", name: "wallet" },
    { path: "/driver/profile", name: "profile" },
    { path: "/driver/history", name: "history" },
    { path: "/driver/documents", name: "documents" },
    { path: "/settings", name: "settings" },
  ],
  delivery: [
    { path: "/delivery/courier", name: "courier-setup" },
    { path: "/delivery/earnings", name: "earnings" },
    { path: "/delivery/wallet", name: "wallet" },
    { path: "/delivery/account", name: "account" },
    { path: "/delivery/settings", name: "settings" },
    { path: "/delivery/documents", name: "documents" },
    { path: "/delivery/history", name: "history" },
  ],
};

const LANGS = ["fr", "ar", "en"];

(async () => {
  const login = await fetch(`${API}/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  }).then((r) => r.json());
  if (!login.access) {
    console.error("login failed:", JSON.stringify(login).slice(0, 300));
    process.exit(1);
  }
  const userJson = JSON.stringify(login);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const report = [];
  for (const lang of LANGS) {
    for (const p of PAGES[APP]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
      await ctx.addInitScript(
        ({ access, refresh, user, lang }) => {
          localStorage.setItem("access", access);
          localStorage.setItem("refresh", refresh);
          localStorage.setItem("user", user);
          localStorage.setItem("sx_language_code", lang);
          localStorage.setItem("sx_language", lang);
        },
        { access: login.access, refresh: login.refresh, user: userJson, lang },
      );
      const page = await ctx.newPage();
      page.on("pageerror", (err) => report.push({ page: `${lang}${p.path}`, pageerror: String(err) }));
      try {
        await page.goto(`${WEB}${p.path}`, { waitUntil: "domcontentloaded", timeout: 45000 });
        await page.waitForTimeout(3500);
        await page.screenshot({ path: path.join(OUT, `${APP}-${p.name}-${lang}.png`), fullPage: true });
        console.log(`${APP}-${p.name}-${lang}.png`);
      } catch (err) {
        report.push({ page: `${lang}${p.path}`, error: String(err) });
        console.log(`FAIL ${APP}-${p.name}-${lang}: ${err}`);
      }
      await ctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, `${APP}-report.json`), JSON.stringify(report, null, 2));
  console.log("report:", JSON.stringify(report));
})();
