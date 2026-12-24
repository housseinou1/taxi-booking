// Screenshot harness: renders the serialized HR correspondence markup with the
// real production CSS inside the real .admin-shell__main context (so theme
// catch-all rules apply exactly as on prod), then screenshots all locales,
// themes and viewports.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const DIR = __dirname;
const BUILD = path.resolve(DIR, "..", "..", "frontend", "build");
const cssFile = fs.readdirSync(path.join(BUILD, "static", "css")).find((f) => /^main\..*\.css$/.test(f));
const CSS = "file:///" + path.join(BUILD, "static", "css", cssFile).replace(/\\/g, "/");

const CASES = [
  { src: "reg-fr.html", out: "01-reg-fr-dark.png", theme: "dark", width: 1500, height: 1250 },
  { src: "reg-fr.html", out: "02-reg-fr-light.png", theme: "light", width: 1500, height: 1250 },
  { src: "reg-en.html", out: "03-reg-en-light.png", theme: "light", width: 1500, height: 1250 },
  { src: "reg-ar.html", out: "04-reg-ar-light.png", theme: "light", width: 1500, height: 1250 },
  { src: "reg-ar.html", out: "05-reg-ar-rtl-dark.png", theme: "dark", width: 1500, height: 1250 },
  { src: "reg-fr.html", out: "06-reg-tablet.png", theme: "light", width: 820, height: 1500 },
  { src: "reg-fr.html", out: "07-reg-mobile.png", theme: "dark", width: 420, height: 1750 },
  { src: "emp-docs-fr.html", out: "08-emp-docs-fr.png", theme: "dark", width: 1100, height: 620 },
  { src: "reg-menu.html", out: "09-reg-menu-light.png", theme: "light", width: 1500, height: 1250 },
  { src: "reg-delete.html", out: "10-reg-delete-light.png", theme: "light", width: 1500, height: 1250 },
  { src: "reg-void.html", out: "11-reg-void-light.png", theme: "light", width: 1500, height: 1250 },
];

(async () => {
  const browser = await chromium.launch();
  for (const c of CASES) {
    const body = fs.readFileSync(path.join(DIR, c.src), "utf8");
    const page = `<!doctype html><html data-admin-theme="${c.theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="${CSS}"><style>body{margin:0;background:#0d1512;padding:16px}html[data-admin-theme="light"] body{background:#f2f4f3}</style></head><body><div class="admin-shell"><div class="admin-shell__main"><div class="admin-shell__content" style="padding:0">${body}</div></div></div></body></html>`;
    const tmp = path.join(DIR, `_tmp-${c.src}`);
    fs.writeFileSync(tmp, page);
    const tab = await browser.newPage({ viewport: { width: c.width, height: c.height } });
    await tab.goto("file:///" + tmp.replace(/\\/g, "/"));
    await tab.waitForTimeout(300);
    await tab.screenshot({ path: path.join(DIR, c.out), fullPage: true });
    await tab.close();
    fs.unlinkSync(tmp);
    console.log("saved", c.out);
  }
  await browser.close();
})();
