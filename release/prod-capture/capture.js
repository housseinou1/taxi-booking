/* Authenticated production screenshot harness.
 * Tokens are supplied via env vars (never committed):
 *   PROD_ACCESS, PROD_REFRESH, PROD_USER (JSON), PROD_PREFIX (e.g. prod-before)
 * Usage:
 *   $env:PROD_ACCESS='...'; node release/prod-capture/capture.js
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.PROD_BASE || "https://yalataxi.live";
const PAGE = process.env.PROD_PAGE || "/admin/hr/correspondence";
const PREFIX = process.env.PROD_PREFIX || "prod";
const OUT = path.join(__dirname);

const SHOTS = [
  { name: `${PREFIX}-fr-light`, theme: "light", lang: "fr", width: 1440, height: 950 },
  { name: `${PREFIX}-fr-dark`, theme: "dark", lang: "fr", width: 1440, height: 950 },
  { name: `${PREFIX}-ar-light`, theme: "light", lang: "ar", width: 1440, height: 950 },
  { name: `${PREFIX}-en-light`, theme: "light", lang: "en", width: 1440, height: 950 },
  { name: `${PREFIX}-tablet`, theme: "light", lang: "fr", width: 820, height: 1100 },
  { name: `${PREFIX}-mobile`, theme: "dark", lang: "fr", width: 390, height: 844 },
];

(async () => {
  const access = process.env.PROD_ACCESS;
  const refresh = process.env.PROD_REFRESH;
  const user = process.env.PROD_USER;
  if (!access || !refresh || !user) {
    console.error("PROD_ACCESS / PROD_REFRESH / PROD_USER env vars required");
    process.exit(1);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const report = [];
  for (const shot of SHOTS) {
    const ctx = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      deviceScaleFactor: 1,
    });
    await ctx.addInitScript(
      ({ access: a, refresh: r, user: u, theme, lang }) => {
        localStorage.setItem("access", a);
        localStorage.setItem("refresh", r);
        localStorage.setItem("user", u);
        localStorage.setItem("userType", "admin");
        localStorage.setItem("yala_admin_theme", theme);
        localStorage.setItem("sx_language_code", lang);
        localStorage.setItem("yala-admin-hr-lang", lang);
      },
      { access, refresh, user, theme: shot.theme, lang: shot.lang },
    );
    const page = await ctx.newPage();
    page.on("pageerror", (err) => report.push({ shot: shot.name, pageerror: String(err) }));
    try {
      await page.goto(`${BASE}${PAGE}`, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page
        .waitForSelector(".hr-reg__folder", { timeout: 45000 })
        .catch(() => report.push({ shot: shot.name, warn: "no .hr-reg__folder within 45s" }));
      await page.waitForTimeout(3500);
      const info = await page.evaluate(() => ({
        url: location.href,
        theme: document.documentElement.getAttribute("data-admin-theme"),
        hasReg: !!document.querySelector(".hr-reg"),
        folders: document.querySelectorAll(".hr-reg__folder").length,
        rows: document.querySelectorAll(".hr-reg .yala-hr__table tbody tr").length,
        selectDefaults: [...document.querySelectorAll(".hr-reg__filters select")].map(
          (s) => s.options[0] && s.options[0].textContent,
        ),
        emptyVisible: !!document.querySelector(".hr-reg__empty, .yala-hr__empty"),
        firstText: (document.querySelector(".hr-reg") || {}).innerText?.slice(0, 240),
      }));
      report.push({ shot: shot.name, ...info });
      await page.screenshot({ path: path.join(OUT, `${shot.name}.png`), fullPage: true });
    } catch (err) {
      report.push({ shot: shot.name, error: String(err) });
      try {
        await page.screenshot({ path: path.join(OUT, `${shot.name}-err.png`) });
      } catch {}
    }
    await ctx.close();
  }
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
