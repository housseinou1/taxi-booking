/* Renders the AppUpdatePrompt DOM dumps with the real component CSS and
 * captures phone-sized screenshots for review. Usage: node shoot.js */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const OUT = __dirname;
const CSS = fs.readFileSync(
  path.join(__dirname, "../../frontend/src/components/AppUpdatePrompt.css"),
  "utf8"
);

const SHOTS = [
  { html: "prompt-normal-fr.html", name: "update-prompt-fr", dir: "ltr" },
  { html: "prompt-normal-en.html", name: "update-prompt-en", dir: "ltr" },
  { html: "prompt-normal-ar.html", name: "update-prompt-ar", dir: "rtl" },
  { html: "prompt-critical-en.html", name: "update-prompt-critical-en", dir: "ltr" },
];

(async () => {
  const browser = await chromium.launch();
  for (const shot of SHOTS) {
    const fragment = fs.readFileSync(path.join(OUT, shot.html), "utf8");
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(
      `<!doctype html><html dir="${shot.dir}"><head><meta charset="utf-8"><style>${CSS}</style></head><body style="margin:0;background:#0b1220">${fragment}</body></html>`
    );
    await page.screenshot({ path: path.join(OUT, `${shot.name}.png`), fullPage: false });
    await page.close();
    console.log("saved", shot.name);
  }
  await browser.close();
})();
