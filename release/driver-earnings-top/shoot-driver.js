/* Screenshots the real DriverDashboardContent dumps with the real CSS:
   online / offline / active-trip / Arabic-RTL states. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const OUT = __dirname;
const FRONTEND = path.join(__dirname, "../../frontend/src");
const CSS = [
  "design-system/components.css",
  "driver/design-system/tokens/tokens.css",
  "driver/dashboard/DriverDashboardContent.css",
  "driver/components/DriverTopSummary.css",
  "driver/components/GoOnlineButton.css",
].map((f) => {
  try {
    return fs.readFileSync(path.join(FRONTEND, f), "utf8");
  } catch {
    return `/* missing: ${f} */`;
  }
}).join("\n");

// Real Nouakchott OSM tiles (zoom 14, city centre) — stitched png.
// Falls back to the synthetic grid if the file is missing.
let mapUri = "";
try {
  mapUri = "data:image/png;base64," + fs.readFileSync(
    path.join(__dirname, "../map-tiles/nouakchott.png")).toString("base64");
} catch {}
const MAP_BG = `body{margin:0;background:${mapUri
  ? `linear-gradient(rgba(10,20,15,.12),rgba(10,20,15,.12)),url('${mapUri}') center/cover no-repeat`
  : `linear-gradient(rgba(15,35,25,.30),rgba(15,35,25,.30)),
     repeating-linear-gradient(0deg,transparent,transparent 39px,rgba(255,255,255,.08) 40px),
     repeating-linear-gradient(90deg,transparent,transparent 39px,rgba(255,255,255,.08) 40px),
     linear-gradient(160deg,#3d5a45 0%,#2f4a3a 45%,#264032 100%)`};height:100vh;position:relative}`;

const SHOTS = [
  { html: "driver-home-online.html", name: "04-driver-online", dir: "ltr", vp: [390, 380] },
  { html: "driver-home-offline.html", name: "05-driver-offline", dir: "ltr", vp: [390, 380] },
  { html: "driver-home-trip.html", name: "06-driver-active-trip", dir: "ltr", vp: [390, 380] },
  { html: "driver-home-ar.html", name: "07-driver-arabic-rtl", dir: "rtl", vp: [390, 380] },
];

(async () => {
  const browser = await chromium.launch();
  for (const s of SHOTS) {
    const fragment = fs.readFileSync(path.join(OUT, s.html), "utf8");
    const page = await browser.newPage({ viewport: { width: s.vp[0], height: s.vp[1] } });
    await page.setContent(
      `<!doctype html><html dir="${s.dir}"><head><meta charset="utf-8"><style>${CSS}\n${MAP_BG}</style></head><body>${fragment}</body></html>`
    );
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${s.name}.png`) });
    await page.close();
    console.log("saved", s.name);
  }
  await browser.close();
})();
