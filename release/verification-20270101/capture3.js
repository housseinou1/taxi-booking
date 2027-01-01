/* Waiver demo: rider reaches the delivery order form with NO phone-verification UI. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const WEB = process.env.WEB_BASE || "http://127.0.0.1:3000";
const API = process.env.API_BASE || "http://127.0.0.1:8000";
const EMAIL = process.env.EMAIL;
const PASSWORD = process.env.PASSWORD;
const OUT = path.join(__dirname, "screenshots");
const LANGS = ["fr", "ar", "en"];

(async () => {
  const login = await fetch(`${API}/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  }).then((r) => r.json());
  if (!login.access) { console.error("login failed"); process.exit(1); }
  const userJson = JSON.stringify(login);
  const browser = await chromium.launch();
  const findings = [];
  for (const lang of LANGS) {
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
    await page.goto(`${WEB}/delivery`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(3500);
    const cardCount = await page.locator(".delivery-home__card").count();
    try {
      await page.locator(".delivery-home__card").first().dispatchEvent("click");
      await page.waitForTimeout(2500);
    } catch (e) {
      findings.push(`waiver ${lang}: click failed ${e.message.split("\n")[0]}`);
    }
    await page.screenshot({ path: path.join(OUT, `rider-waiver-orderform-${lang}.png`), fullPage: true });
    console.log(`rider-waiver-orderform-${lang}.png (cards=${cardCount})`);
    const bodyText = await page.evaluate(() => document.body.innerText);
    const markers = [
      /verify (your )?phone/i, /send (the )?(sms )?code/i, /verification code/i,
      /vérifier (le|votre) (numéro|téléphone)/i, /envoyer le code/i, /code de vérification/i,
      /تحقق من (رقم )?الهاتف/, /إرسال (ال)?رمز/, /رمز التحقق/,
    ];
    const hits = markers.filter((m) => m.test(bodyText)).map((m) => m.source);
    findings.push(`waiver ${lang}: markers=${JSON.stringify(hits)}`);
    await ctx.close();
  }
  await browser.close();
  console.log("findings:", JSON.stringify(findings, null, 1));
})();
