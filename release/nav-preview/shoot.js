// Screenshot harness: wraps the serialized AdminTopNav markup in an
// admin-shell context with the real production CSS, then screenshots.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const DIR = __dirname;
const BUILD = path.resolve(DIR, "..", "..", "frontend", "build");
const cssFile = fs.readdirSync(path.join(BUILD, "static", "css")).find((f) => /^main\..*\.css$/.test(f));
const CSS = "file:///" + path.join(BUILD, "static", "css", cssFile).replace(/\\/g, "/");

const CASES = [
  { src: "fr-collapsed.html", out: "01-fr-collapsed-dark.png", theme: "dark", width: 1440 },
  { src: "fr-corr.html", out: "02-fr-corr-dark.png", theme: "dark", width: 1440 },
  { src: "fr-bc-create.html", out: "03-fr-broadcast-dark.png", theme: "dark", width: 1440 },
  { src: "en-security.html", out: "04-en-security-light.png", theme: "light", width: 1440 },
  { src: "fr-bc-create.html", out: "05-fr-broadcast-light.png", theme: "light", width: 1440 },
  { src: "ar-bc.html", out: "06-ar-broadcast-rtl-dark.png", theme: "dark", width: 1440, edge: true },
  { src: "fr-mobile-corr.html", out: "07-fr-tablet-dark.png", theme: "dark", width: 768, mobile: true },
  { src: "fr-mobile-corr.html", out: "08-fr-mobile-dark.png", theme: "dark", width: 390, mobile: true },
  // The "Plus" (More) overflow dropdown — the production-reported defect.
  { src: "more-fr-collapsed.html", out: "09-more-collapsed-dark.png", theme: "dark", width: 1440, more: true, scrollTo: /Administration système|إدارة النظام/ },
  { src: "more-fr-bc.html", out: "10-more-broadcast-dark.png", theme: "dark", width: 1440, more: true, scrollTo: /Diffusion et notifications/ },
  { src: "more-fr-bc-active.html", out: "11-more-broadcast-active-dark.png", theme: "dark", width: 1440, more: true, scrollTo: /Diffusion et notifications/ },
  { src: "more-en.html", out: "12-more-broadcast-light.png", theme: "light", width: 1440, more: true, scrollTo: /Broadcast & Notifications/ },
  { src: "more-ar.html", out: "13-more-broadcast-rtl.png", theme: "dark", width: 1440, more: true, scrollTo: /البث والإشعارات/ },
];

(async () => {
  const browser = await chromium.launch();
  for (const c of CASES) {
    const navHtml = fs.readFileSync(path.join(DIR, c.src), "utf8");
    const page = `<!doctype html><html data-admin-theme="${c.theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="${CSS}"></head><body><div class="admin-shell admin-shell--topnav admin-shell--flag"><div class="admin-shell__chrome" style="position:relative;padding:0;background:var(--admin-panel)">${navHtml}</div></div></body></html>`;
    const tmp = path.join(DIR, `_tmp-${c.src}`);
    fs.writeFileSync(tmp, page);
    const pg = await browser.newPage({ viewport: { width: c.width, height: 900 } });
    await pg.goto("file:///" + tmp.replace(/\\/g, "/"));
    await pg.waitForTimeout(300);
    if (!c.mobile && !c.more) {
      // Serialized markup has no live overflow JS: keep only the administration
      // group wrap visible so its dropdown lands inside the viewport.
      await pg.evaluate(() => {
        const wraps = document.querySelectorAll(".admin-shell__nav-mega-wrap");
        wraps.forEach((w) => {
          if (!/Administration|إدارة النظام/.test(w.textContent)) w.style.display = "none";
        });
        const nav = document.querySelector("nav");
        if (nav) nav.style.overflow = "visible";
      });
    }
    if (c.scrollTo) {
      await pg.evaluate((pattern) => {
        const re = new RegExp(pattern);
        const panel = document.querySelector("#admin-nav-panel-more") || document;
        const el = [...panel.querySelectorAll(".admin-shell__nav-mega-heading")].find((h) => re.test(h.textContent));
        if (el) el.scrollIntoView({ block: "start" });
      }, c.scrollTo.source);
      await pg.waitForTimeout(150);
    }
    if (c.edge) {
      // Mirror the live app's edge-flip: keep the open panel inside the viewport.
      await pg.evaluate(() => {
        const wrap = [...document.querySelectorAll(".admin-shell__nav-mega-wrap")].find(
          (w) => w.style.display !== "none" && w.querySelector(".admin-shell__nav-mega:not([hidden])")
        );
        const panel = wrap && wrap.querySelector(".admin-shell__nav-mega");
        if (!panel) return;
        const r = wrap.getBoundingClientRect();
        panel.style.insetInlineStart = "auto";
        panel.style.insetInlineEnd = "auto";
        panel.style.right = "auto";
        panel.style.left = Math.min(0, window.innerWidth - r.left - 400) + "px";
      });
    }
    await pg.waitForTimeout(200);
    const height = c.mobile
      ? await pg.evaluate(() => document.body.scrollHeight + 20)
      : await pg.evaluate(() => {
          const nav = document.querySelector("nav");
          const panel = document.querySelector(".admin-shell__nav-mega:not([hidden])");
          const bottom = panel ? panel.getBoundingClientRect().bottom : nav.getBoundingClientRect().bottom;
          return Math.ceil(bottom) + 24;
        });
    await pg.screenshot({ path: path.join(DIR, c.out), clip: { x: 0, y: 0, width: c.width, height: Math.min(height, 1000) } });
    await pg.close();
    fs.unlinkSync(tmp);
    console.log("saved", c.out, height);
  }
  await browser.close();
})();
