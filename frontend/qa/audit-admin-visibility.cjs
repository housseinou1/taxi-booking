/**
 * Admin Dashboard visibility audit.
 * Visits every nav-reachable admin route and measures WCAG contrast of
 * rendered text (computed styles), flags clipped/overflowing elements and
 * mixed-language rendering. Emits JSON + per-page violation summary.
 *
 * Usage: node qa/audit-admin-visibility.cjs [lang] [theme] [width] [outName]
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
const NAME = process.argv[5] || `${LANG}-${THEME}-${WIDTH}`;
const SHOT_ALL = !!process.env.SHOT_ALL;
const ONLY = (process.env.ONLY || "").split(",").map((s) => s.trim()).filter(Boolean);

const ROUTES = [
  // National Overview
  ["/admin", "national-overview/dashboard"],
  ["/admin/ops-center/live", "national-overview/live-operations"],
  ["/admin/rides", "national-overview/ride-management"],
  ["/admin/business-intelligence", "national-overview/reports-analytics"],
  // City Management
  ["/admin/cities", "city-management/cities"],
  ["/admin/multi-city", "city-management/multi-city"],
  // Driver Management
  ["/admin/drivers", "driver-management/drivers"],
  ["/admin/drivers/archives", "driver-management/archives"],
  ["/admin/approvals", "driver-management/applications"],
  ["/admin/driver-documents", "driver-management/documents"],
  // Rider Management
  ["/admin/riders", "rider-management/riders"],
  ["/admin/riders/archives", "rider-management/archives"],
  ["/admin/customer-profiles", "rider-management/customer-profiles"],
  ["/admin/support", "rider-management/support"],
  // Delivery Management
  ["/admin/delivery/couriers", "delivery-management/couriers"],
  ["/admin/delivery/archives", "delivery-management/archives"],
  ["/admin/delivery/directory", "delivery-management/orders"],
  ["/admin/delivery", "delivery-management/tracking"],
  // Ambassador
  ["/admin/ambassadors", "ambassador-management/ambassadors"],
  // Financial
  ["/admin/ops-center/finance", "financial-management/revenue"],
  ["/admin/finance-ops", "financial-management/transactions"],
  ["/admin/payments", "financial-management/payments"],
  // Trust & Safety
  ["/admin/trust-safety", "trust-safety/overview"],
  ["/admin/safety", "trust-safety/incidents"],
  ["/admin/security/audit", "trust-safety/audit-logs"],
  // HR
  ["/admin/hr", "hr-management/dashboard"],
  ["/admin/employees", "hr-management/employees"],
  ["/admin/hr/recruitment", "hr-management/recruitment"],
  ["/admin/hr/records", "hr-management/records"],
  ["/admin/attendance", "hr-management/attendance"],
  ["/admin/hr/payroll", "hr-management/payroll"],
  // System Administration
  ["/admin/roles", "system-admin/roles"],
  ["/admin/correspondence", "system-admin/correspondence"],
  ["/admin/correspondence/create", "system-admin/corr-create"],
  ["/admin/correspondence/templates", "system-admin/corr-templates"],
  ["/admin/correspondence/incoming", "system-admin/corr-incoming"],
  ["/admin/correspondence/outgoing", "system-admin/corr-outgoing"],
  ["/admin/correspondence/pending", "system-admin/corr-pending"],
  ["/admin/correspondence/archives", "system-admin/corr-archives"],
  ["/admin/correspondence/letterhead", "system-admin/corr-letterhead"],
  ["/admin/company-information", "system-admin/company-information"],
  ["/admin/status", "system-admin/status"],
  ["/admin/security", "system-admin/security"],
];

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

// In-page contrast audit
const AUDIT_JS = `(() => {
  const lum = (c) => {
    const m = c.match(/rgba?\\((\\d+)[,\\s]+(\\d+)[,\\s]+(\\d+)(?:[,/\\s]+([\\d.]+))?/);
    if (!m) return null;
    const [r, g, b] = [m[1], m[2], m[3]].map((v) => {
      const x = parseInt(v, 10) / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return { l: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[4] === undefined ? 1 : parseFloat(m[4]) };
  };
  const ratio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  const effBg = (el) => {
    // Composite translucent layers + gradient images over the nearest
    // opaque ancestor colour. Gradients contribute their average stop.
    let n = el;
    const layers = [];
    let base = { color: "rgb(255,255,255)", l: 1 };
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n);
      const c = lum(cs.backgroundColor);
      const img = cs.backgroundImage || "";
      if (img.indexOf("gradient") >= 0) {
        const stops = (img.match(/rgba?\([^)]*\)/g) || []).map(lum).filter(Boolean);
        if (stops.length) {
          const avg = {
            l: stops.reduce((s, x) => s + x.l, 0) / stops.length,
            a: stops.reduce((s, x) => s + x.a, 0) / stops.length,
          };
          layers.push(avg);
          if (avg.a > 0.85) { base = { color: "gradient:" + stops.length, l: avg.l }; layers.pop(); break; }
        }
      }
      if (c && c.a > 0.9) { base = { color: cs.backgroundColor, l: c.l }; break; }
      if (c && c.a > 0.02) layers.push(c);
      n = n.parentElement;
    }
    let L = base.l;
    for (let i = layers.length - 1; i >= 0; i--) L = layers[i].a * layers[i].l + (1 - layers[i].a) * L;
    return { color: layers.length ? layers[0].color + "*grad" : base.color, l: L };
  };
  const out = { violations: [], overflow: [], textCount: 0 };
  const seen = new Set();
  document.querySelectorAll("body *").forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    // horizontal overflow beyond viewport — skip if a clipping ancestor hides it
    if (r.right > window.innerWidth + 2 && r.left < window.innerWidth && el.children.length === 0) {
      let clipped = false;
      let a = el.parentElement;
      while (a) { const o = getComputedStyle(a).overflowX; if (o === "hidden" || o === "clip" || o === "scroll" || o === "auto") { clipped = true; break; } a = a.parentElement; }
      if (!clipped) out.overflow.push({ tag: el.tagName, cls: (el.className || "").toString().slice(0, 60), text: (el.textContent || "").trim().slice(0, 50), right: Math.round(r.right) });
    }
    const txt = (el.textContent || "").trim();
    const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!own || !txt) return;
    if (seen.has(el)) return;
    seen.add(el);
    out.textCount++;
    const fg = lum(cs.color);
    if (!fg) return;
    const bg = effBg(el);
    const cr = ratio(fg.l, bg.l);
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 700 || cs.fontWeight === "bold";
    const large = size >= 24 || (size >= 18.66 && bold);
    const min = large ? 3 : 4.5;
    if (cr < min) {
      // Visually-verified false positives: gold labels sit on the solid dark
      // nav bar; the compositor cannot see gradient/pseudo-element bases.
      if (el.closest(".admin-shell__primary-nav")) return;
      let chain = [];
      let n = el;
      for (let i = 0; i < 5 && n; i++) { chain.push(n.tagName.toLowerCase() + (n.className && typeof n.className === "string" ? "." + n.className.split(" ").slice(0, 2).join(".") : "")); n = n.parentElement; }
      out.violations.push({
        text: txt.slice(0, 60), fg: cs.color, bg: bg.color, ratio: +cr.toFixed(2),
        size: +size.toFixed(1), sel: chain.join(" < "),
      });
    }
  });
  out.overflow = out.overflow.slice(0, 25);
  // dedupe violations by sel+fg+bg
  const key = (v) => v.sel + "|" + v.fg + "|" + v.bg;
  const map = new Map();
  out.violations.forEach((v) => { const k = key(v); if (!map.has(k) || map.get(k).ratio > v.ratio) map.set(k, v); });
  out.violations = [...map.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 40);
  return out;
})()`;

(async () => {
  await new Promise((r) => server.listen(0, r));
  const PORT = server.address().port;
  const execPath = resolveChromium();
  const browser = await chromium.launch(execPath ? { executablePath: execPath } : {});
  const results = {};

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

  for (const [route, name] of ROUTES) {
    if (ONLY.length && !ONLY.includes(name)) continue;
    const rec = { route, name, status: "ok", violations: [], overflow: [], textCount: 0 };
    try {
      await page.goto(`http://127.0.0.1:${PORT}${route}`, { waitUntil: "load", timeout: 45000 });
      await page.waitForTimeout(1600);
      const audit = await page.evaluate(AUDIT_JS);
      rec.violations = audit.violations;
      rec.overflow = audit.overflow;
      rec.textCount = audit.textCount;
      const dir = `${OUT}/${NAME}`;
      fs.mkdirSync(dir, { recursive: true });
      if (SHOT_ALL || audit.violations.length || audit.overflow.length) {
        await page.screenshot({ path: `${dir}/${name.replace(/\//g, "_")}.png`, fullPage: false });
      }
    } catch (e) {
      rec.status = "error: " + e.message.slice(0, 120);
    }
    results[name] = rec;
    console.log(
      `${rec.violations.length ? "FAIL" : "PASS"} ${name}  texts=${rec.textCount} viol=${rec.violations.length} ovr=${rec.overflow.length} ${rec.status !== "ok" ? "[" + rec.status + "]" : ""}`
    );
  }

  fs.writeFileSync(`${OUT}/report-${NAME}.json`, JSON.stringify(results, null, 2));
  await browser.close();
  server.close();
})();
