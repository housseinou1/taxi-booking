/* Renders: (1) driver home top today — no earnings; (2) the real delivery
 * CourierTopSummary strip; (3) proposed driver strip using the same design. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const OUT = __dirname;
const DELIVERY_CSS = fs.readFileSync(
  path.join(__dirname, "../../frontend/src/delivery/delivery-courier-eats.css"),
  "utf8"
);

const MAP_BG = `body{margin:0;background:
  linear-gradient(rgba(15,35,25,.30),rgba(15,35,25,.30)),
  repeating-linear-gradient(0deg,transparent,transparent 39px,rgba(255,255,255,.08) 40px),
  repeating-linear-gradient(90deg,transparent,transparent 39px,rgba(255,255,255,.08) 40px),
  linear-gradient(160deg,#3d5a45 0%,#2f4a3a 45%,#264032 100%);height:100vh;position:relative;overflow:hidden}`;

// Driver topbar today (menu | ONLINE pill | notifications) — no earnings.
const CURRENT_TOP = `
<div style="position:absolute;top:14px;left:14px;right:14px;display:flex;align-items:center;justify-content:space-between;z-index:10">
  <div style="width:44px;height:44px;border-radius:14px;background:rgba(8,18,24,.78);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center">
    <span style="display:inline-block;width:18px;height:2px;background:#fff;box-shadow:0 -6px 0 #fff,0 6px 0 #fff"></span>
  </div>
  <span style="display:inline-flex;align-items:center;gap:7px;padding:8px 18px;border-radius:999px;background:rgba(8,18,24,.78);border:1px solid rgba(255,255,255,.12);color:#4ade80;font:800 13px/1 system-ui;letter-spacing:.06em">
    <span style="width:8px;height:8px;border-radius:50%;background:#4ade80"></span>ONLINE
  </span>
  <div style="width:44px;height:44px;border-radius:14px;background:rgba(8,18,24,.78);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;color:#fff;font-size:18px">&#128276;</div>
</div>
<div style="position:absolute;top:72px;left:0;right:0;text-align:center;color:rgba(255,255,255,.45);font:600 13px/1.5 system-ui">
  (no earnings summary on this screen — it lives inside the collapsed bottom sheet)
</div>`;

const PROPOSED_STRIP = `
<div style="position:absolute;top:14px;left:14px;right:14px;display:flex;align-items:center;justify-content:space-between;z-index:10">
  <div style="width:44px;height:44px;border-radius:14px;background:rgba(8,18,24,.78);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center">
    <span style="display:inline-block;width:18px;height:2px;background:#fff;box-shadow:0 -6px 0 #fff,0 6px 0 #fff"></span>
  </div>
  <span style="display:inline-flex;align-items:center;gap:7px;padding:8px 18px;border-radius:999px;background:rgba(8,18,24,.78);border:1px solid rgba(255,255,255,.12);color:#4ade80;font:800 13px/1 system-ui;letter-spacing:.06em">
    <span style="width:8px;height:8px;border-radius:50%;background:#4ade80"></span>ONLINE
  </span>
  <div style="width:44px;height:44px;border-radius:14px;background:rgba(8,18,24,.78);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;color:#fff;font-size:18px">&#128276;</div>
</div>
<section class="cce-top-summary is-online" aria-label="Today's driver earnings" style="top:70px">
  <div class="cce-top-summary__item cce-top-summary__item--accent">
    <span class="cce-top-summary__value">1,240<small> MRU</small></span>
    <span class="cce-top-summary__label">Today</span>
  </div>
  <div class="cce-top-summary__item">
    <span class="cce-top-summary__value">8</span>
    <span class="cce-top-summary__label">Trips</span>
  </div>
  <div class="cce-top-summary__item cce-top-summary__item--rating">
    <span class="cce-top-summary__value">★ 4.9</span>
    <span class="cce-top-summary__label">Rating</span>
  </div>
  <div class="cce-top-summary__item cce-top-summary__item--ar">
    <span class="cce-top-summary__value">92%</span>
    <span class="cce-top-summary__label">Accept</span>
  </div>
</section>`;

(async () => {
  const browser = await chromium.launch();
  const shots = [
    { name: "01-driver-current", body: CURRENT_TOP },
    { name: "02-delivery-reference", body: fs.readFileSync(path.join(OUT, "delivery-strip.html"), "utf8") },
    { name: "03-driver-proposed", body: PROPOSED_STRIP },
  ];
  for (const s of shots) {
    const page = await browser.newPage({ viewport: { width: 390, height: 300 } });
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${DELIVERY_CSS}${MAP_BG}</style></head><body>${s.body}</body></html>`);
    await page.screenshot({ path: path.join(OUT, `${s.name}.png`) });
    await page.close();
    console.log("saved", s.name);
  }
  await browser.close();
})();
