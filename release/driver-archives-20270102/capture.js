/* Driver Archives redesign evidence: EN/FR/AR page + pagination + menus. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = __dirname;

async function run() {
  const browser = await chromium.launch();
  for (const lang of ["en", "fr", "ar"]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addInitScript(
      ({ a, r, u, lang }) => {
        localStorage.setItem("access", a);
        localStorage.setItem("refresh", r);
        localStorage.setItem("user", u);
        localStorage.setItem("userType", "admin");
        localStorage.setItem("sx_language_code", lang);
        localStorage.setItem("yala-admin-hr-lang", lang);
        localStorage.setItem("i18nextLng", lang);
      },
      { a: process.env.ADMIN_ACCESS, r: process.env.ADMIN_REFRESH, u: process.env.ADMIN_USER, lang }
    );
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${BASE}/admin/drivers/archives`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, `${lang}-page.png`) });

    // Pagination at bottom.
    const pag = page.locator(".account-archives__pagination");
    console.log(lang, "pagination:", await pag.count(), "| errors:", errors.length);
    if (await pag.count()) {
      await pag.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `${lang}-pagination.png`) });
    }

    // Row action menu + delete dialog.
    const menu = page.locator(".account-actions__trigger").first();
    if (await menu.count()) {
      await menu.click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, `${lang}-menu.png`) });
      const del = page.locator(".account-actions__menu .is-danger").first();
      if (await del.count()) {
        await del.click();
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(OUT, `${lang}-delete-dialog.png`) });
      }
    }
    if (errors.length) console.log(lang, "ERRORS:", errors.slice(0, 3));
    await ctx.close();
  }
  await browser.close();
}
run().catch((e) => { console.error(e); process.exit(1); });
