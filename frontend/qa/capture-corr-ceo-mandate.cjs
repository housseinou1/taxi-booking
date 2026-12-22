/**
 * CEO mandate verification — correspondence workflow.
 * Serves frontend/build with mocked correspondence API; captures:
 *   - readable Preview & Export trigger (the reported white-on-white bug)
 *   - recipient free-text + optional authorized-record dropdown
 *   - approved doc → single "Issue" action (no separate signature step)
 *   - issued doc live preview with real stamp + real CEO signature artwork
 *   - draft preview with localized DRAFT watermark
 *   - localized validation-error display on a blocked approval
 *   - fullscreen preview
 *
 * Assets: real company stamp from backend package + the real CEO signature
 * copied to C:\tmp (never committed to the repo).
 */
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { mockFulfill } = require("./admin-mock-api.cjs");

const BUILD = path.resolve(__dirname, "..", "build");
const OUT = "C:/tmp/corr-mandate";
const STAMP = path.resolve(__dirname, "../../backend/taxi/correspondence/assets/company-stamp.png");
const SIGNATURE = "C:/tmp/ceo-sig.png";
fs.mkdirSync(OUT, { recursive: true });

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

const BASE_DOC = {
  direction: "outgoing", category: "administration",
  template_key: "official_administrative_letter", department: "Administration",
  language: "fr", subject: "Demande de partenariat officiel",
  recipient_name: "Ministère de l'Équipement et des Transports",
  recipient_address: "Nouakchott, Mauritanie", recipient_email: "contact@met.gov.mr",
  city_name: "Nouakchott", place_of_issuance: "Nouakchott", issued_on: "2026-12-22",
  greeting: "Excellence, Monsieur le Ministre,",
  body: "Nous avons l'honneur de solliciter de votre haute bienveillance l'examen du partenariat opérationnel décrit ci-après, conformément aux orientations de notre développement national.",
  closing: "Veuillez agréer, Excellence, l'expression de notre très haute considération.",
  signatory_name: "Housseinou Sakho", versions: [], confidential: false,
};

const DOCS = {
  7: { ...BASE_DOC, id: 7, reference: "YALA-ADM-2026-000007", status: "draft",
       locked: false, stamp_applied: false, signature_applied: false, missing_letter_field_keys: [] },
  8: { ...BASE_DOC, id: 8, reference: "YALA-ADM-2026-000008", status: "approved",
       locked: false, stamp_applied: true, signature_applied: false },
  9: { ...BASE_DOC, id: 9, reference: "YALA-ADM-2026-000009", status: "issued",
       locked: true, stamp_applied: true, signature_applied: true,
       verification_token: "verify-token-9" },
  10: { ...BASE_DOC, id: 10, reference: "YALA-ADM-2026-000010", status: "pending_approval",
        locked: false, stamp_applied: false, signature_applied: false,
        body: "Nous vous adressons la présente [préciser l'objet et les détails de la correspondance].",
        recipient_name: "" },
};

const CATALOG = {
  categories: [{ key: "administration", label: "Administration" }],
  templates: [{
    key: "official_administrative_letter", category: "administration",
    name: "Lettre administrative officielle", subject: "Correspondance administrative officielle",
    greeting: "Excellence,", body: "Nous vous adressons la présente…", closing: "Cordialement,",
  }],
  custom_templates: [],
};

const LOOKUPS = {
  departments: ["Administration", "Direction Générale"],
  cities: ["Nouakchott", "Nouadhibou"],
  employees: [{ kind: "employee", id: 3, name: "Mariam Ba", detail: "DRH — Ressources Humaines", email: "m.ba@yala.mr", phone: "+222 22 11 43 73", city: "Nouakchott" }],
  drivers: [{ kind: "driver", id: 11, name: "Ahmed Ould Mohamed", detail: "DRV-011", email: "ahmed.drv@yala.mr", city: "Nouadhibou" }],
  couriers: [], ambassadors: [], signatories: [],
};

const IDENTITY = {
  legal_name: "YALA TECHNOLOGIES – MAURITANIA SUARL",
  arabic_name: "يالا تكنولوجيز – موريتانيا",
  signatory_name: "Housseinou Sakho",
  signatory_role: "Fondateur et Directeur Général",
  signatory_profession: "Ingénieur en Informatique et Développeur Full Stack",
  place_of_issuance_display: "Nouakchott",
};

const PERMISSIONS = {
  elevated: true, role: "ceo", display_name: "Housseinou Sakho",
  home_route: "/admin", modules: ["*"], permissions_version: "corr-qa",
};

const jwt = `h.${Buffer.from(JSON.stringify({ exp: 9999999999, user_id: 1 })).toString("base64url")}.sig`;
const USER = {
  id: 1, email: "ceo@yala.test", role: "admin", is_staff: true,
  is_superuser: true, user_type: "admin", full_name: "Housseinou Sakho",
};

function png(file) {
  return { status: 200, contentType: "image/png", body: fs.readFileSync(file) };
}

function corrRoute(route) {
  const req = route.request();
  if (req.resourceType() !== "xhr" && req.resourceType() !== "fetch") {
    return mockFulfill(route, PERMISSIONS);
  }
  const p = new URL(req.url()).pathname;
  const json = (data, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });

  if (p.includes("/correspondence/stamp/preview")) return route.fulfill(png(STAMP));
  if (p.includes("/correspondence/signature/preview")) return route.fulfill(png(SIGNATURE));
  if (p.includes("/correspondence/catalog")) return json(CATALOG);
  if (p.includes("/correspondence/lookups")) return json(LOOKUPS);
  if (p.includes("/correspondence/identity")) return json(IDENTITY);
  if (p.includes("/correspondence/dashboard"))
    return json({ incoming: 1, outgoing: 3, counts: { draft: 1, approved: 1, issued: 1 }, pending_actions: [], recent: [] });
  if (p.includes("/correspondence/stamp-usage")) return json({ can_apply: true, rows: [] });

  const transition = p.match(/\/correspondence\/documents\/(\d+)\/transition/);
  if (transition && req.method() === "POST") {
    const doc = { ...DOCS[transition[1]] };
    const target = req.postDataJSON()?.status;
    if (doc.id === 10 && target === "approved") {
      return json(
        { detail: "Cannot approve an incomplete document. Missing: recipient_name, body (unresolved template instructions).",
          missing_fields: ["recipient_name", "body_placeholders"] },
        409
      );
    }
    if (target === "issued" && doc.status === "approved") {
      doc.status = "issued"; doc.locked = true; doc.signature_applied = true;
      doc.verification_token = `verify-${doc.id}`;
      return json(doc);
    }
    if (target === "approved" && doc.status === "pending_approval") {
      doc.status = "approved"; doc.stamp_applied = true;
      return json(doc);
    }
    doc.status = target || doc.status;
    return json(doc);
  }
  const one = p.match(/\/correspondence\/documents\/(\d+)/);
  if (one) {
    const doc = DOCS[one[1]];
    return doc ? json(doc) : json({ detail: "not found" }, 404);
  }
  if (p.includes("/correspondence/documents")) return json(Object.values(DOCS));
  return mockFulfill(route, PERMISSIONS);
}

let PORT = 0;

async function newPage(browser, { w = 1440, h = 900, lang = "fr", theme = "light" } = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.route("**/*", corrRoute);
  await page.addInitScript(`
    localStorage.setItem("access", ${JSON.stringify(jwt)});
    localStorage.setItem("refresh", ${JSON.stringify(jwt)});
    localStorage.setItem("user", ${JSON.stringify(JSON.stringify(USER))});
    localStorage.setItem("yala_admin_theme", ${JSON.stringify(theme)});
    localStorage.setItem("i18nextLng", ${JSON.stringify(lang)});
    localStorage.removeItem("yala_admin_permissions");
    localStorage.removeItem("yala_admin_permissions_version");
  `);
  return page;
}

async function go(page, route) {
  await page.goto(`http://127.0.0.1:${PORT}${route}`, { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector(".corr-root", { timeout: 30000 });
  await page.waitForTimeout(1200);
}

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  PORT = server.address().port;
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const shot = (page, name) =>
    page.screenshot({ path: `${OUT}/${name}.png` }).then(() => console.log("wrote", name));

  // 1) Create page FR — recipient free text + optional record dropdown + readable buttons
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence/create");
    await shot(page, "01-create-fr");
    const rec = page.locator(".corr-fieldset").filter({ hasText: "Destinataire" }).first();
    if (await rec.count()) await shot(rec, "02-recipient-section");
    else {
      const recs = page.locator("fieldset", { hasText: /Destinataire|Recipient/i });
      if (await recs.count()) await recs.first().screenshot({ path: `${OUT}/02-recipient-section.png` });
    }
    await page.close();
  }

  // 2) Approved doc — actions dropdown shows single "Issue" (no separate sign step)
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence/8");
    await shot(page, "03-approved-doc");
    await page.click("#corr-actions-btn");
    await page.waitForTimeout(400);
    await shot(page, "04-actions-menu-approved");
    await page.keyboard.press("Escape");
    await page.close();
  }

  // 3) Export dropdown — closed (readable) then open
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence/9");
    await shot(page, "05-issued-doc-export-closed");
    await page.click("#corr-export-btn");
    await page.waitForTimeout(400);
    await shot(page, "06-export-menu-open");
    await page.close();
  }

  // 4) Issued doc preview — stamp + signature over stamp lower portion
  {
    const page = await newPage(browser, { h: 1400 });
    await go(page, "/admin/correspondence/9");
    const preview = page.locator(".corr-preview").first();
    if (await preview.count()) {
      await preview.screenshot({ path: `${OUT}/07-issued-preview.png` });
      console.log("wrote 07-issued-preview");
    }
    const sign = page.locator(".corr-preview__stamps").first();
    if (await sign.count()) {
      await sign.screenshot({ path: `${OUT}/08-stamp-signature.png` });
      console.log("wrote 08-stamp-signature");
    }
    await page.close();
  }

  // 5) Draft doc — preliminary watermark
  {
    const page = await newPage(browser, { h: 1400 });
    await go(page, "/admin/correspondence/7");
    const preview = page.locator(".corr-preview").first();
    if (await preview.count()) {
      await preview.screenshot({ path: `${OUT}/09-draft-preview.png` });
      console.log("wrote 09-draft-preview");
    }
    await page.close();
  }

  // 6) Blocked approval — localized validation error
  {
    const page = await newPage(browser);
    await go(page, "/admin/correspondence/10");
    await page.click("#corr-actions-btn");
    await page.waitForTimeout(300);
    const approve = page.locator(".corr-dropdown__item", { hasText: /Approuver|Approve/ }).first();
    page.on("dialog", (d) => d.accept());
    if (await approve.count()) await approve.click();
    await page.waitForTimeout(900);
    await shot(page, "10-blocked-approval-fr");
    await page.close();
  }

  // 7) Same blocked approval in Arabic (RTL)
  {
    const page = await newPage(browser, { lang: "ar" });
    await go(page, "/admin/correspondence/10");
    page.on("dialog", (d) => d.accept());
    await page.click("#corr-actions-btn");
    await page.waitForTimeout(300);
    const approve = page.locator(".corr-dropdown__item").filter({ hasText: /اعتماد|Approve/ }).first();
    if (await approve.count()) await approve.click();
    await page.waitForTimeout(900);
    await shot(page, "11-blocked-approval-ar");
    await page.close();
  }

  // 8) Fullscreen preview
  {
    const page = await newPage(browser, { h: 1100 });
    await go(page, "/admin/correspondence/9");
    const fsBtn = page.locator("button", { hasText: /Plein écran|Full screen|ملء الشاشة/ }).first();
    if (await fsBtn.count()) {
      await fsBtn.click();
      await page.waitForTimeout(700);
      await shot(page, "12-fullscreen-preview");
    }
    await page.close();
  }

  // 9) Dark theme — export trigger readability
  {
    const page = await newPage(browser, { theme: "dark" });
    await go(page, "/admin/correspondence/9");
    await shot(page, "13-issued-doc-dark");
    await page.close();
  }

  await browser.close();
  server.close();
  console.log("DONE ->", OUT);
})();
