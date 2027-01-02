/* More-menu reorganization evidence: EN/FR/AR, collapsed + expanded. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.BASE || "http://localhost:3000";
const OUT = path.join(__dirname, "..", "more-menu-20270102");
fs.mkdirSync(OUT, { recursive: true });

async function run() {
  const browser = await chromium.launch();
  for (const lang of ["en", "fr", "ar"]) {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 } });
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
    await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });

    // Force the last three groups into the More overflow by shrinking nav width.
    await page.evaluate(() => {
      const nav = document.querySelector(".admin-shell__primary-nav");
      if (nav) nav.style.setProperty("max-width", "700px", "important");
    });
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.waitForTimeout(400);

    const moreBtn = page.locator("#admin-nav-label-more");
    if (!(await moreBtn.count())) {
      console.log(lang, "NO MORE BUTTON");
      await page.screenshot({ path: path.join(OUT, `${lang}-nomore.png`) });
      await ctx.close();
      continue;
    }
    await moreBtn.click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `more-${lang}-collapsed.png`) });

    // Expand each department in turn.
    const panel = page.locator("#admin-nav-panel-more");
    const heads = panel.locator(":scope > .admin-shell__nav-mega-section > button");
    const n = await heads.count();
    console.log(lang, "departments:", n);
    for (let i = 0; i < n; i++) {
      await heads.nth(i).click();
      await page.waitForTimeout(250);
    }
    await page.screenshot({ path: path.join(OUT, `more-${lang}-expanded.png`), fullPage: false });

    // Expand the two sub-sections inside System Administration too.
    const subHeads = panel.locator(".admin-shell__nav-mega-subsection > button");
    const m = await subHeads.count();
    console.log(lang, "subsections:", m);
    for (let i = 0; i < m; i++) {
      await subHeads.nth(i).click();
      await page.waitForTimeout(200);
    }
    await page.screenshot({ path: path.join(OUT, `more-${lang}-all.png`), fullPage: true });
    console.log(lang, "pageerrors:", errors);
    await ctx.close();
  }
  await browser.close();
}
run().catch((e) => { console.error(e); process.exit(1); });
