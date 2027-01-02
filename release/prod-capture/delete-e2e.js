/* Production E2E: permanent-delete flow via the real admin UI.
 * Env: PROD_ACCESS, PROD_REFRESH, PROD_USER (JSON), ADMIN_PASS
 * Runs: individual driver delete, bulk rider delete, individual courier delete,
 *       dialog screenshots in EN/FR/AR, RTL check.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.PROD_BASE || "https://www.yalataxi.live";
const PASS = process.env.ADMIN_PASS;
const OUT = path.join(__dirname, "..", "prod-verification-20270102", "del-fix");
fs.mkdirSync(OUT, { recursive: true });

const REASON = "E2E verified deletion — synthetic test account";
const CONFIRM = "PERMANENTLY DELETE";

async function ctxWith(browser, lang) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  await ctx.addInitScript(
    ({ access, refresh, user, lang }) => {
      localStorage.setItem("access", access);
      localStorage.setItem("refresh", refresh);
      localStorage.setItem("user", user);
      localStorage.setItem("userType", "admin");
      localStorage.setItem("sx_language_code", lang);
      localStorage.setItem("i18nextLng", lang);
    },
    { access: process.env.PROD_ACCESS, refresh: process.env.PROD_REFRESH, user: process.env.PROD_USER, lang }
  );
  return ctx;
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("shot:", name);
}

async function fillDialog(page) {
  const dlg = page.locator(".account-dialog, [role=dialog], dialog").first();
  await dlg.locator("textarea").fill(REASON);
  await dlg.locator('input[type="password"]').fill(PASS);
  await dlg.locator('input:not([type="password"]):not([type="checkbox"])').last().fill(CONFIRM);
}

(async () => {
  const browser = await chromium.launch();
  const report = [];

  // ---- 1. Dialog evidence in EN/FR/AR (driver archives page) ----
  for (const lang of ["en", "fr", "ar"]) {
    const ctx = await ctxWith(browser, lang);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/admin/drivers/archives`, { waitUntil: "networkidle" });
    const row = page.locator("tr", { hasText: "e2e-del-driver@yala.test" }).first();
    await row.locator("button", { hasText: /Permanently|définitivement|نهائي/i }).first().click();
    await page.waitForTimeout(800);
    const dir = await page.evaluate(() => document.documentElement.dir || document.body.dir);
    await shot(page, `dialog-${lang}.png`);
    report.push(`dialog ${lang}: dir=${dir}`);
    if (lang === "en") {
      // Prove Confirm is disabled until the form is valid
      const confirmBtn = page.locator("button", { hasText: /Confirm|Confirmer|تأكيد/ }).last();
      report.push(`en: confirm disabled while empty = ${await confirmBtn.isDisabled()}`);
    }
    await ctx.close();
  }

  // ---- 2. Individual delete: driver archive (EN) ----
  {
    const ctx = await ctxWith(browser, "en");
    const page = await ctx.newPage();
    await page.goto(`${BASE}/admin/drivers/archives`, { waitUntil: "networkidle" });
    const row = page.locator("tr", { hasText: "e2e-del-driver@yala.test" }).first();
    await row.locator("button", { hasText: /Permanently/i }).first().click();
    await fillDialog(page);
    await shot(page, "driver-delete-filled.png");
    await page.locator("button", { hasText: /^Confirm$/ }).last().click();
    await page.waitForTimeout(2500);
    const stillThere = await page.locator("tr", { hasText: "e2e-del-driver@yala.test" }).count();
    report.push(`driver individual delete: row remaining = ${stillThere}`);
    await shot(page, "driver-archives-after.png");
    await ctx.close();
  }

  // ---- 3. Bulk delete: two rider archives (FR UI) ----
  {
    const ctx = await ctxWith(browser, "fr");
    const page = await ctx.newPage();
    await page.goto(`${BASE}/admin/riders/archives`, { waitUntil: "networkidle" });
    for (const email of ["e2e-del-rider1@yala.test", "e2e-del-rider2@yala.test"]) {
      const row = page.locator("tr", { hasText: email }).first();
      await row.locator('input[type="checkbox"]').check();
    }
    await page.locator("button", { hasText: /Delete selected|Supprimer la sélection/i }).first().click();
    await page.waitForTimeout(600);
    await fillDialog(page);
    await shot(page, "riders-bulk-delete-fr.png");
    await page.locator("button", { hasText: /Confirmer|Confirm/ }).last().click();
    await page.waitForTimeout(3000);
    const remaining = await page.locator("tr", { hasText: "e2e-del-" }).count();
    report.push(`riders bulk delete: rows remaining = ${remaining}`);
    await shot(page, "riders-archives-after.png");
    await ctx.close();
  }

  // ---- 4. Individual delete: courier archive (AR UI, RTL) ----
  {
    const ctx = await ctxWith(browser, "ar");
    const page = await ctx.newPage();
    await page.goto(`${BASE}/admin/delivery/archives`, { waitUntil: "networkidle" });
    const row = page.locator("tr", { hasText: "e2e-del-courier@yala.test" }).first();
    await row.locator("button.admin-lib-btn--danger").first().click();
    await page.waitForTimeout(600);
    await shot(page, "courier-delete-dialog-ar.png");
    await fillDialog(page);
    await page.locator("button", { hasText: /تأكيد|Confirm/ }).last().click();
    await page.waitForTimeout(2500);
    const remaining = await page.locator("tr", { hasText: "e2e-del-courier@yala.test" }).count();
    report.push(`courier individual delete (AR): row remaining = ${remaining}`);
    await shot(page, "couriers-archives-after.png");
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, "e2e-report.txt"), report.join("\n"));
  console.log(report.join("\n"));
})().catch((e) => { console.error(e); process.exit(1); });
