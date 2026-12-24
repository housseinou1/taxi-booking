// Screenshot harness: renders the serialized correspondence-editor markup with
// the real production CSS inside the real .admin-shell__main context, then
// screenshots the translate dialog and the translated draft for CEO review.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const DIR = __dirname;
const BUILD = path.resolve(DIR, "..", "..", "frontend", "build");
const cssFile = fs.readdirSync(path.join(BUILD, "static", "css")).find((f) => /^main\..*\.css$/.test(f));
const CSS = "file:///" + path.join(BUILD, "static", "css", cssFile).replace(/\\/g, "/");

const CASES = [
  { src: "translate-dialog.html", out: "01-translate-dialog-light.png", theme: "light", width: 1500, height: 1400 },
  { src: "translate-dialog.html", out: "02-translate-dialog-dark.png", theme: "dark", width: 1500, height: 1400 },
  { src: "translated-draft.html", out: "03-translated-draft-light.png", theme: "light", width: 1500, height: 1700 },
  { src: "translated-draft.html", out: "04-translated-draft-ar-form.png", theme: "light", width: 1500, height: 1700 },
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
