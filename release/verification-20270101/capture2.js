/* Interactive verification captures: nav menus, registration, booking flow,
 * phone-verification waiver demo. Local dev (:3000) + local backend (:8000).
 * Env: APP=rider|driver|delivery  EMAIL=...  PASSWORD=...
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const WEB = process.env.WEB_BASE || "http://127.0.0.1:3000";
const API = process.env.API_BASE || "http://127.0.0.1:8000";
const APP = process.env.APP || "rider";
const EMAIL = process.env.EMAIL;
const PASSWORD = process.env.PASSWORD;
const OUT = path.join(__dirname, "screenshots");

const DASH = { rider: "/rider", driver: "/driver", delivery: "/delivery/courier" };
const MENU_BTN = {
  rider: ".rider-home__menu-btn",
  driver: ".driver-dashboard-content__menu-btn",
  delivery: ".cce-menu-btn",
};
const LANGS = ["fr", "ar", "en"];

async function newCtxPage(browser, login, userJson, lang) {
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
  return { ctx, page: await ctx.newPage() };
}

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
  const findings = [];

  for (const lang of LANGS) {
    // 1) nav menu open on the dashboard
    {
      const { ctx, page } = await newCtxPage(browser, login, userJson, lang);
      await page.goto(`${WEB}${DASH[APP]}`, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3500);
      try {
        await page.click(MENU_BTN[APP], { timeout: 8000 });
        await page.waitForTimeout(900);
      } catch (e) {
        findings.push(`${APP} menu ${lang}: ${e.message.split("\n")[0]}`);
      }
      await page.screenshot({ path: path.join(OUT, `${APP}-menu-${lang}.png`), fullPage: false });
      console.log(`${APP}-menu-${lang}.png`);
      await ctx.close();
    }
    // 2) registration page
    {
      const { ctx, page } = await newCtxPage(browser, login, userJson, lang);
      await page.goto(`${WEB}/register`, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: path.join(OUT, `${APP}-register-${lang}.png`), fullPage: true });
      console.log(`${APP}-register-${lang}.png`);
      await ctx.close();
    }
  }

  // 3) rider-only: booking flow + phone-verification waiver demo
  if (APP === "rider") {
    for (const lang of LANGS) {
      const { ctx, page } = await newCtxPage(browser, login, userJson, lang);
      // booking flow: open destination search
      await page.goto(`${WEB}/rider`, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3500);
      try {
        await page.click(".rider-home__floating-search", { timeout: 8000 });
        await page.waitForTimeout(1200);
      } catch (e) {
        findings.push(`rider booking ${lang}: ${e.message.split("\n")[0]}`);
      }
      await page.screenshot({ path: path.join(OUT, `rider-booking-${lang}.png`), fullPage: false });
      console.log(`rider-booking-${lang}.png`);
      // waiver demo: delivery order form must NOT show phone verification UI
      await page.goto(`${WEB}/delivery`, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3000);
      try {
        await page.click(".delivery-home__card", { timeout: 8000 });
        await page.waitForTimeout(2500);
      } catch (e) {
        findings.push(`rider waiver ${lang}: ${e.message.split("\n")[0]}`);
      }
      await page.screenshot({ path: path.join(OUT, `rider-waiver-orderform-${lang}.png`), fullPage: true });
      console.log(`rider-waiver-orderform-${lang}.png`);
      const bodyText = await page.evaluate(() => document.body.innerText);
      const markers = [
        /verify (your )?phone/i, /send (the )?(sms )?code/i, /verification code/i,
        /vérifier (le|votre) (numéro|téléphone)/i, /envoyer le code/i, /code de vérification/i,
        /تحقق من (رقم )?الهاتف/, /إرسال (ال)?رمز/, /رمز التحقق/,
      ];
      const hits = markers.filter((m) => m.test(bodyText)).map((m) => m.source);
      findings.push(`rider waiver ${lang}: phone-verification markers found = ${JSON.stringify(hits)}`);
      await ctx.close();
    }
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, `${APP}-interactive-report.json`), JSON.stringify(findings, null, 2));
  console.log("findings:", JSON.stringify(findings, null, 1));
})();
