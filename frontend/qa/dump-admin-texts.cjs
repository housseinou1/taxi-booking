/**
 * Dumps all visible own-text elements per admin page for content triage.
 * Usage: node qa/dump-admin-texts.cjs [outFile]
 */
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { mockFulfill } = require("./admin-mock-api.cjs");

const BUILD = path.resolve(__dirname, "..", "build");
const OUT = process.argv[2] || "C:/tmp/admin-audit/page-texts.txt";

const ROUTES = [
  ["/admin", "national-overview/dashboard"],
  ["/admin/ops-center/live", "national-overview/live-operations"],
  ["/admin/rides", "national-overview/ride-management"],
  ["/admin/business-intelligence", "national-overview/reports-analytics"],
  ["/admin/cities", "city-management/cities"],
  ["/admin/multi-city", "city-management/multi-city"],
  ["/admin/drivers", "driver-management/drivers"],
  ["/admin/drivers/archives", "driver-management/archives"],
  ["/admin/approvals", "driver-management/applications"],
  ["/admin/driver-documents", "driver-management/documents"],
  ["/admin/riders", "rider-management/riders"],
  ["/admin/riders/archives", "rider-management/archives"],
  ["/admin/customer-profiles", "rider-management/customer-profiles"],
  ["/admin/support", "rider-management/support"],
  ["/admin/delivery/couriers", "delivery-management/couriers"],
  ["/admin/delivery/archives", "delivery-management/archives"],
  ["/admin/delivery/directory", "delivery-management/orders"],
  ["/admin/delivery", "delivery-management/tracking"],
  ["/admin/ambassadors", "ambassador-management/ambassadors"],
  ["/admin/ops-center/finance", "financial-management/revenue"],
  ["/admin/finance-ops", "financial-management/transactions"],
  ["/admin/payments", "financial-management/payments"],
  ["/admin/trust-safety", "trust-safety/overview"],
  ["/admin/safety", "trust-safety/incidents"],
  ["/admin/security/audit", "trust-safety/audit-logs"],
  ["/admin/hr", "hr-management/dashboard"],
  ["/admin/employees", "hr-management/employees"],
  ["/admin/hr/recruitment", "hr-management/recruitment"],
  ["/admin/hr/records", "hr-management/records"],
  ["/admin/attendance", "hr-management/attendance"],
  ["/admin/hr/payroll", "hr-management/payroll"],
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

const MIME = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", json: "application/json", ico: "image/x-icon", webmanifest: "application/manifest+json", woff2: "font/woff2", woff: "font/woff" };
function resolveChromium() {
  const base = path.join(process.env.USERPROFILE || "", "AppData", "Local", "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse();
  for (const d of dirs) for (const rel of ["chrome-win64\\chrome.exe", "chrome-win\\chrome.exe"]) { const p = path.join(base, d, rel); if (fs.existsSync(p)) return p; }
  return undefined;
}
const server = http.createServer((req, res) => {
  let p = path.join(BUILD, decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(BUILD, "index.html");
  res.setHeader("Content-Type", MIME[path.extname(p).slice(1)] || "application/octet-stream");
  fs.createReadStream(p).pipe(res);
});
const PERMISSIONS = { elevated: true, role: "ceo", display_name: "Housseinou Sakho", home_route: "/admin", modules: ["*"], permissions_version: "audit-qa" };
const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url")}.sig`;
const USER = { id: 1, email: "ceo@yala.test", role: "admin", is_staff: true, is_superuser: true, user_type: "admin", full_name: "Housseinou Sakho" };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const PORT = server.address().port;
  const execPath = resolveChromium();
  const browser = await chromium.launch(execPath ? { executablePath: execPath } : {});
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route("**/*", (route) => mockFulfill(route, PERMISSIONS));
  await page.addInitScript(`
    localStorage.setItem("access", ${JSON.stringify(jwt)});
    localStorage.setItem("refresh", ${JSON.stringify(jwt)});
    localStorage.setItem("user", ${JSON.stringify(JSON.stringify(USER))});
    localStorage.setItem("i18nextLng", "en");
    localStorage.setItem("yala_admin_theme", "light");
    localStorage.setItem("yala_admin_city_id", "1");
    localStorage.removeItem("yala_admin_permissions");
    localStorage.removeItem("yala_admin_permissions_version");
    sessionStorage.removeItem("yala_admin_permissions");
  `);
  const lines = [];
  for (const [route, name] of ROUTES) {
    try {
      await page.goto(`http://127.0.0.1:${PORT}${route}`, { waitUntil: "load", timeout: 45000 });
      await page.waitForTimeout(1600);
      const texts = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll(".admin-shell__main *, .admin-shell__enterprise-module *").forEach((el) => {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") return;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return;
          const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
          if (!own) return;
          const cls = (typeof el.className === "string" ? el.className : "").split(" ").slice(0, 3).join(".");
          out.push(`${el.tagName.toLowerCase()}.${cls} | ${own.slice(0, 140)}`);
        });
        return out;
      });
      lines.push(`\n===== ${name} (${route}) =====`);
      texts.forEach((t) => lines.push("  " + t));
      console.log(`${name}: ${texts.length} texts`);
    } catch (e) {
      lines.push(`\n===== ${name} ERROR ${e.message.slice(0, 80)}`);
    }
  }
  fs.writeFileSync(OUT, lines.join("\n"));
  await browser.close();
  server.close();
})();
