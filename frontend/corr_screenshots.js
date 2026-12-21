const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const BUILD = path.resolve(__dirname, "build");
const MOCK = JSON.parse(fs.readFileSync("C:/tmp/corr_mock.json", "utf8"));
const OUT = "C:/tmp";

const MIME = {
  html: "text/html", js: "text/javascript", css: "text/css",
  png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml",
  json: "application/json", ico: "image/x-icon",
  webmanifest: "application/manifest+json", woff2: "font/woff2", woff: "font/woff",
};

const server = http.createServer((req, res) => {
  let p = path.join(BUILD, decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(BUILD, "index.html");
  res.setHeader("Content-Type", MIME[path.extname(p).slice(1)] || "application/octet-stream");
  fs.createReadStream(p).pipe(res);
});

const PERMISSIONS = {
  elevated: true, role: "ceo", display_name: "Housseinou Sakho",
  home_route: "/admin", modules: ["system", "hr", "finance", "operations", "ceo"],
  permissions_version: "shot1",
};

const LOOKUPS = {
  cities: ["Nouakchott", "Nouadhibou", "Rosso"],
  employees: [
    { id: 1, kind: "employee", name: "Mamadou Ba", detail: "Accountant — Finance", email: "m.ba@yalataxi.live", phone: "+222 44 55 66 77", city: "Nouakchott" },
    { id: 2, kind: "employee", name: "Fatima Mint Salem", detail: "HR Officer — Human Resources", email: "f.salem@yalataxi.live", phone: "", city: "Nouakchott" },
  ],
  drivers: [
    { id: 11, kind: "driver", name: "Ahmed Ould Mohamed", detail: "DRV-0142", email: "a.mohamed@yalataxi.live", phone: "+222 22 33 44 55", city: "Nouakchott" },
  ],
  couriers: [
    { id: 11, kind: "courier", name: "Ahmed Ould Mohamed", detail: "DRV-0142", email: "a.mohamed@yalataxi.live", phone: "+222 22 33 44 55", city: "Nouakchott" },
  ],
  riders: [
    { id: 31, kind: "rider", name: "Mariem Diallo", detail: "", email: "m.diallo@example.com", phone: "+222 33 44 55 66", city: "Nouakchott" },
  ],
  ambassadors: [
    { id: 7, kind: "ambassador", name: "Cheikh Ndiaye", detail: "AMB-0042", email: "c.ndiaye@yalataxi.live", phone: "", city: "Nouakchott" },
  ],
  departments: ["Administration", "Human Resources", "Finance", "Operations", "City Management", "System Administration"],
  signatories: [{ name: "Housseinou Sakho", title: "Founder and CEO", profession: "Computer Engineer and Full Stack Developer" }],
};

const AR_DOC = {
  id: 42, reference: "ADM-2026-0007", direction: "outgoing", category: "government",
  template_key: "letter_to_ministries", department: "Administration", language: "ar",
  status: "issued", locked: true,
  subject: "طلب ترخيص تشغيل خدمة النقل", recipient_name: "وزارة التجهيز والنقل",
  recipient_address: "نواكشوط، موريتانيا", recipient_kind: "", recipient_record_id: "",
  recipient_email: "", city_name: "نواكشوط", place_of_issuance: "نواكشوط",
  issued_on: "2026-12-21",
  greeting: "معالي الوزير المحترم،",
  body: "يشرفنا مخاطبة وزارتكم الموقرة، باسم شركة يالا تكنولوجيز – موريتانيا، بشأن طلب ترخيص تشغيل خدمة النقل عبر التطبيقات في مدينة نواكشوط.\n\nترفق بهذا الطلب المستندات الداعمة المطلوبة، ونبقى رهن إشارة مصالحكم لأي معلومات إضافية.",
  closing: "وتفضلوا، معالي الوزير، بقبول أسمى عبارات التقدير والاحترام.",
  attachments_note: "", signatory_name: "Housseinou Sakho",
  signatory_title: "Founder and CEO",
  share_token: null, ceo_required: true, confidential: false,
  verification_token: "00000000-0000-4000-8000-000000000042",
  signature_applied: true, stamp_applied: true,
  signed_at: "2026-12-21T10:00:00Z", approved_at: "2026-12-21T09:30:00Z",
  issued_at: "2026-12-21T10:05:00Z", decision_reason: "",
  sent_to: "", sent_at: null, sent_by_name: "",
  created_at: "2026-12-20T15:00:00Z", updated_at: "2026-12-21T10:05:00Z",
  created_by_name: "Housseinou Sakho", approved_by_name: "Housseinou Sakho",
  signed_by_name: "Housseinou Sakho",
  versions: [
    { version_number: 2, created_at: "2026-12-21T10:05:00Z", snapshot: { status: "issued", decision_reason: "" } },
    { version_number: 1, created_at: "2026-12-20T15:00:00Z", snapshot: { status: "draft", decision_reason: "" } },
  ],
  requires_company_identifiers: true, issuance_blocked: false,
  missing_issuance_fields: [], missing_letter_fields: [],
};

const DOCS = [
  { id: 41, reference: "ADM-2026-0006", direction: "outgoing", category: "hr", template_key: "employment_certificate", department: "Human Resources", language: "fr", status: "pending_approval", subject: "Certificat de travail", recipient_name: "Mamadou Ba", city_name: "Nouakchott", created_at: "2026-12-20T14:00:00Z", approved_at: null, issued_at: null, created_by_name: "Fatima Mint Salem", signatory_name: "Housseinou Sakho", confidential: false, signature_applied: false, stamp_applied: false, decision_reason: "", versions: [], missing_letter_fields: [], requires_company_identifiers: true, issuance_blocked: false, missing_issuance_fields: [], locked: false, recipient_address: "", recipient_kind: "", recipient_record_id: "", recipient_email: "", place_of_issuance: "Nouakchott", issued_on: "2026-12-20", greeting: "", body: "", closing: "", attachments_note: "", signatory_title: "", share_token: null, ceo_required: false, verification_token: "00000000-0000-4000-8000-000000000041", signed_at: null, sent_to: "", sent_at: null, sent_by_name: "", approved_by_name: "", signed_by_name: "", updated_at: "2026-12-20T14:00:00Z" },
  AR_DOC,
  { id: 40, reference: "FIN-2026-0003", direction: "outgoing", category: "finance", template_key: "bank_transfer_request", department: "Finance", language: "en", status: "draft", subject: "Bank transfer request", recipient_name: "BIM Bank", city_name: "Nouakchott", created_at: "2026-12-19T11:00:00Z", approved_at: null, issued_at: null, created_by_name: "Mamadou Ba", signatory_name: "Housseinou Sakho", confidential: false, signature_applied: false, stamp_applied: false, decision_reason: "", versions: [], missing_letter_fields: ["recipient_email"], requires_company_identifiers: true, issuance_blocked: false, missing_issuance_fields: [], locked: false, recipient_address: "", recipient_kind: "", recipient_record_id: "", recipient_email: "", place_of_issuance: "Nouakchott", issued_on: "2026-12-19", greeting: "", body: "", closing: "", attachments_note: "", signatory_title: "", share_token: null, ceo_required: true, verification_token: "00000000-0000-4000-8000-000000000040", signed_at: null, sent_to: "", sent_at: null, sent_by_name: "", approved_by_name: "", signed_by_name: "", updated_at: "2026-12-19T11:00:00Z" },
  { id: 39, reference: "ADM-2026-0004", direction: "incoming", category: "administration", template_key: "", department: "Administration", language: "fr", status: "archived", subject: "Courrier entrant — Préfecture", recipient_name: "Préfecture de Nouakchott", city_name: "Nouakchott", created_at: "2026-12-15T09:00:00Z", approved_at: "2026-12-15T10:00:00Z", issued_at: "2026-12-15T11:00:00Z", created_by_name: "Housseinou Sakho", signatory_name: "Housseinou Sakho", confidential: false, signature_applied: true, stamp_applied: true, decision_reason: "", versions: [], missing_letter_fields: [], requires_company_identifiers: true, issuance_blocked: false, missing_issuance_fields: [], locked: true, recipient_address: "", recipient_kind: "", recipient_record_id: "", recipient_email: "", place_of_issuance: "Nouakchott", issued_on: "2026-12-15", greeting: "", body: "", closing: "", attachments_note: "", signatory_title: "", share_token: null, ceo_required: false, verification_token: "00000000-0000-4000-8000-000000000039", signed_at: "2026-12-15T10:30:00Z", sent_to: "", sent_at: null, sent_by_name: "", approved_by_name: "Housseinou Sakho", signed_by_name: "Housseinou Sakho", updated_at: "2026-12-15T11:00:00Z" },
];

const DASHBOARD = {
  counts: { draft: 3, pending_approval: 1, approved: 2, signed: 1, issued: 12, archived: 8, cancelled: 0 },
  incoming: 9, outgoing: 18,
  recent: DOCS,
  pending_actions: [DOCS[0]],
};

function routeReply(url) {
  const u = new URL(url);
  const p = u.pathname;
  const lang = u.searchParams.get("language") || "en";
  if (p.includes("me/permissions")) return PERMISSIONS;
  if (p.endsWith("/correspondence/catalog/")) return { ...MOCK[lang === "ar" ? "catalog_ar" : "catalog_en"], custom_templates: [], capabilities: { can_edit: true, can_sign_ceo: true, can_configure_identity: true, can_view_confidential: true } };
  if (p.endsWith("/correspondence/lookups/")) return LOOKUPS;
  if (p.endsWith("/correspondence/identity/")) return { ...MOCK[lang === "ar" ? "identity_ar" : "identity_en"], can_configure: true };
  if (p.endsWith("/correspondence/dashboard/")) return DASHBOARD;
  if (p.endsWith("/correspondence/stamp/usage/")) return { can_apply: true, rows: [{ id: 42, reference: "ADM-2026-0007", subject: "طلب ترخيص تشغيل خدمة النقل", status: "issued", signed_at: "2026-12-21T10:00:00Z", signed_by: "Housseinou Sakho", created_by: "Housseinou Sakho" }] };
  if (p.endsWith("/correspondence/stamp/preview/")) return { __status: 404 };
  if (p.endsWith("/correspondence/documents/42/")) return AR_DOC;
  if (p.endsWith("/correspondence/documents/")) return DOCS;
  return {};
}

(async () => {
  await new Promise((r) => server.listen(4173, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith("http://localhost:4173") || url.startsWith("http://127.0.0.1:4173")) return route.continue();
    const reply = routeReply(url);
    if (reply.__status === 404) return route.fulfill({ status: 404, body: "not found" });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reply) });
  });
  await page.addInitScript(() => {
    localStorage.setItem("access", "screenshot-token");
    localStorage.setItem("i18nextLng", "fr");
  });

  // 1 — Create a Letter (form + A4 preview)
  await page.goto("http://localhost:4173/admin/correspondence/create", { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/shot-create.png`, fullPage: false });

  // Pick a template with a full letter via the searchable select if easy — set state via UI:
  // click the "Generate Letter" button so the draft letter content appears in preview
  const genBtn = page.locator("button", { hasText: /Générer|Generate/ }).first();
  if (await genBtn.count()) { await genBtn.click(); await page.waitForTimeout(600); }
  await page.screenshot({ path: `${OUT}/shot-create-letter.png`, fullPage: false });

  // 2 — Dashboard
  await page.goto("http://localhost:4173/admin/correspondence", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/shot-dashboard.png`, fullPage: false });

  // 3 — Letterhead & Stamp page
  await page.goto("http://localhost:4173/admin/correspondence/letterhead", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/shot-letterhead.png`, fullPage: false });

  // 4 — Issued Arabic document detail (read-only + RTL preview)
  await page.goto("http://localhost:4173/admin/correspondence/42", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/shot-issued-ar.png`, fullPage: false });

  // 5 — Dark mode on create
  await page.goto("http://localhost:4173/admin/correspondence/create", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.documentElement.setAttribute("data-admin-theme", "dark"));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/shot-dark.png`, fullPage: false });

  await browser.close();
  server.close();
  console.log("screenshots done");
})().catch((e) => { console.error(e); process.exit(1); });
