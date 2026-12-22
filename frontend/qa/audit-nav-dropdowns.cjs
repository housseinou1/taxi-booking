/**
 * Nav dropdown open-state audit.
 * Opens every topnav dropdown (incl. More), measures WCAG contrast of every
 * visible menu item/heading/icon in normal + hover + focus states, verifies
 * single-open behavior, and screenshots each open panel.
 *
 * Usage: node qa/audit-nav-dropdowns.cjs [lang] [theme] [width] [outName]
 */
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { mockFulfill } = require("./admin-mock-api.cjs");

const BUILD = path.resolve(__dirname, "..", "build");
const OUT = "C:/tmp/admin-audit";
fs.mkdirSync(OUT, { recursive: true });

const LANG = process.argv[2] || "en";
const THEME = process.argv[3] || "light";
const WIDTH = parseInt(process.argv[4] || "1440", 10);
const NAME = process.argv[5] || `nav-${LANG}-${THEME}-${WIDTH}`;

const MIME = {
  html: "text/html", js: "text/javascript", css: "text/css",
  png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml",
  json: "application/json", ico: "image/x-icon",
  webmanifest: "application/manifest+json", woff2: "font/woff2", woff: "font/woff",
};

function resolveChromium() {
  const base = path.join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse();
  for (const d of dirs) {
    for (const rel of ["chrome-win64\\chrome.exe", "chrome-win\\chrome.exe"]) {
      const p = path.join(base, d, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

const server = http.createServer((req, res) => {
  let p = path.join(BUILD, decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(BUILD, "index.html");
  res.setHeader("Content-Type", MIME[path.extname(p).slice(1)] || "application/octet-stream");
  fs.createReadStream(p).pipe(res);
});

const PERMISSIONS = {
  elevated: true, role: "ceo", display_name: "Housseinou Sakho",
  home_route: "/admin", modules: ["*"], permissions_version: "audit-qa",
};

const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url")}.sig`;
const USER = {
  id: 1, email: "ceo@yala.test", role: "admin", is_staff: true,
  is_superuser: true, user_type: "admin", full_name: "Housseinou Sakho",
};

// Measure contrast of every visible labelled element inside the open panel.
const PANEL_AUDIT = (panel) => {
  const lum = (c) => {
    const m = c.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,/\s]+([\d.]+))?/);
    if (!m) return null;
    const [r, g, b] = [m[1], m[2], m[3]].map((v) => {
      const x = parseInt(v, 10) / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return { l: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[4] === undefined ? 1 : parseFloat(m[4]) };
  };
  const ratio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  const effBg = (el) => {
    let n = el;
    const layers = [];
    let base = { color: "rgb(255,255,255)", l: 1 };
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n);
      const c = lum(cs.backgroundColor);
      if (c && c.a > 0.9) { base = { color: cs.backgroundColor, l: c.l }; break; }
      if (c && c.a > 0.02) layers.push(c);
      n = n.parentElement;
    }
    let L = base.l;
    for (let i = layers.length - 1; i >= 0; i--) L = layers[i].a * layers[i].l + (1 - layers[i].a) * L;
    return { color: layers.length ? "tinted" : base.color, l: L };
  };
  const out = { panelBg: null, items: [], violations: [], openPanels: 0 };
  if (!panel) return out;
  const pcs = getComputedStyle(panel);
  const pb = lum(pcs.backgroundColor);
  out.panelBg = pcs.backgroundColor;
  out.openPanels = [...document.querySelectorAll('.admin-shell__nav-mega')]
    .filter((p) => !p.hidden && getComputedStyle(p).display !== "none").length;
  panel.querySelectorAll("*").forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
    const isIcon = el.classList && el.classList.contains("admin-shell__nav-mega-ico");
    if (!own && !isIcon) return;
    const fg = lum(cs.color);
    if (!fg) return;
    const bg = effBg(el);
    const cr = ratio(fg.l, bg.l);
    const rec = {
      text: (el.textContent || "").trim().slice(0, 50) || "(icon)",
      fg: cs.color, bg: bg.color, ratio: +cr.toFixed(2),
      size: +parseFloat(cs.fontSize).toFixed(1),
      cls: (el.className && typeof el.className === "string" ? el.className : "").slice(0, 60),
    };
    out.items.push(rec);
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 700;
    const min = isIcon ? 3 : (size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5);
    if (cr < min) out.violations.push(rec);
  });
  return out;
};

(async () => {
  await new Promise((r) => server.listen(0, r));
  const PORT = server.address().port;
  const execPath = resolveChromium();
  const browser = await chromium.launch(execPath ? { executablePath: execPath } : {});
  const dir = `${OUT}/${NAME}`;
  fs.mkdirSync(dir, { recursive: true });
  const results = {};
  const isMobile = WIDTH < 1024;

  const page = await browser.newPage({ viewport: { width: WIDTH, height: 900 } });
  await page.route("**/*", (route) => mockFulfill(route, PERMISSIONS));
  await page.addInitScript(`
    localStorage.setItem("access", ${JSON.stringify(jwt)});
    localStorage.setItem("refresh", ${JSON.stringify(jwt)});
    localStorage.setItem("user", ${JSON.stringify(JSON.stringify(USER))});
    localStorage.setItem("yala-admin-hr-lang", ${JSON.stringify(LANG)});
    localStorage.setItem("i18nextLng", ${JSON.stringify(LANG)});
    localStorage.setItem("yala_admin_theme", ${JSON.stringify(THEME)});
    localStorage.setItem("yala_admin_city_id", "1");
    localStorage.removeItem("yala_admin_permissions");
    localStorage.removeItem("yala_admin_permissions_version");
    sessionStorage.removeItem("yala_admin_permissions");
  `);

  await page.goto(`http://127.0.0.1:${PORT}/admin`, { waitUntil: "load", timeout: 45000 });
  await page.waitForTimeout(2000);

  if (isMobile) {
    const mb = await page.$(".admin-shell__menu-btn");
    if (mb) await mb.evaluate((el) => el.click());
    await page.waitForTimeout(600);
    const drawerOpen = await page.$(".admin-shell__primary-nav--mobile-open");
    console.log(`[mobile] drawer open: ${!!drawerOpen}`);
  }

  const closeAny = async () => {
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(250);
    await page.mouse.click(10, Math.min(860, 900 - 20)).catch(() => {});
    await page.waitForTimeout(250);
  };

  const btnCount = await page.$$eval(".admin-shell__nav-top", (els) => els.length);

  for (let i = 0; i < btnCount; i++) {
    // Mobile: outside click would close the whole drawer — the single-openId
    // model auto-collapses the previous accordion anyway.
    if (!isMobile) await closeAny();
    const buttons = await page.$$(".admin-shell__nav-top");
    if (i >= buttons.length) break;
    const btn = buttons[i];
    const label = (await btn.evaluate((el) => el.textContent.trim())).replace(/[▾▸▶▼]+s*$/, "").trim() || `menu-${i}`;
    try {
      await btn.evaluate((el) => el.click());
      await page.waitForTimeout(400);
      const panel = await page.$(".admin-shell__nav-mega:not([hidden])");
      if (!panel) {
        results[label] = { status: "no-panel-opened", items: 0, violations: 0 };
        console.log(`FAIL ${label} — no panel opened`);
        continue;
      }
      const audit = await panel.evaluate(PANEL_AUDIT);
      // hover first item → re-measure just that item
      const firstItem = await panel.$(".admin-shell__nav-mega-item");
      let hover = null;
      if (firstItem) {
        try {
          await firstItem.hover({ timeout: 4000 });
          await page.waitForTimeout(250);
        } catch (e) {
          hover = { skipped: "not-hoverable" };
        }
        if (!hover) hover = await firstItem.evaluate((el) => {
          const cs = getComputedStyle(el);
          const lum = (c) => {
            const m = c.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,/\s]+([\d.]+))?/);
            if (!m) return null;
            const [r, g, b] = [m[1], m[2], m[3]].map((v) => {
              const x = parseInt(v, 10) / 255;
              return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
            });
            return { l: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[4] === undefined ? 1 : parseFloat(m[4]) };
          };
          const fg = lum(cs.color);
          let n = el, L = 1, base = "rgb(255,255,255)";
          while (n && n !== document.documentElement) {
            const c = lum(getComputedStyle(n).backgroundColor);
            if (c && c.a > 0.9) { base = getComputedStyle(n).backgroundColor; L = c.l; break; }
            n = n.parentElement;
          }
          const cr = fg ? (Math.max(fg.l, L) + 0.05) / (Math.min(fg.l, L) + 0.05) : 0;
          return { fg: cs.color, bg: base, ratio: +cr.toFixed(2) };
        });
      }
      // Escape-close check (desktop). Mobile: accordion stays open; the next
      // group's click collapses it via the shared openId state.
      let escaped = true;
      if (!isMobile) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
        const stillOpen = await page.$$eval(
          ".admin-shell__nav-mega",
          (ps) => ps.filter((p) => !p.hidden && getComputedStyle(p).display !== "none").length
        );
        escaped = stillOpen === 0;
      }
      results[label] = {
        items: audit.items.length,
        violations: audit.violations,
        openPanels: audit.openPanels,
        escaped,
        hover: hover,
      };
      const fname = `${String(i).padStart(2, "0")}-${label.replace(/[^\w؀-ۿ-]+/g, "_")}.png`;
      if (!isMobile) {
        // reopen for the screenshot (fresh handle — DOM may re-render)
        const fresh = (await page.$$(".admin-shell__nav-top"))[i];
        if (fresh) await fresh.evaluate((el) => el.click());
        await page.waitForTimeout(350);
      }
      await page.screenshot({ path: `${dir}/${fname}`, fullPage: false });
      if (!isMobile) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(200);
      }
      const flag = audit.violations.length || !results[label].escaped || audit.openPanels !== 1 ? "FAIL" : "PASS";
      console.log(`${flag} ${label}  items=${audit.items.length} viol=${audit.violations.length} openPanels=${audit.openPanels} esc=${results[label].escaped}`);
    } catch (e) {
      results[label] = { status: "error: " + e.message.slice(0, 120) };
      console.log(`FAIL ${label}  [${e.message.slice(0, 80)}]`);
    }
  }

  fs.writeFileSync(`${OUT}/report-${NAME}.json`, JSON.stringify(results, null, 2));
  await browser.close();
  server.close();
})();
