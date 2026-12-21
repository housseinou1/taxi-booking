# YALA TECHNOLOGIES – MAURITANIA SUARL
## Production deployment report
### Administrative Correspondence & Documents and Driver Documents Management

**Date:** 20 December 2026 UTC  
**Approved by:** Housseinou Sakho, Founder and CEO  
**Environment:** Production — `https://www.yalataxi.live`  
**Result:** Both modules are live. Preflight, deployment, and post-deployment verification completed. No remaining critical failure.

---

## 1. Decision

Administrative Correspondence & Documents and Driver Documents Management are deployed to production.

NIF and company registration remain pending. The fields stay configurable in **System Administration → Company Information**. They stay hidden on the letterhead until stored. Official issuance of documents that require those numbers is blocked until both values are provided. The Founder & CEO can store the official numbers later without a new deployment. No numbers were invented.

Pricing, commissions, payment configuration, and unrelated departments were not modified. Mobile applications were not rebuilt or released.

---

## 2. Preflight

| Check | Result |
|---|---|
| Complete production backup | Created and restore-tested |
| PostgreSQL dump | `/var/backups/yala/postgres/yala_pre_corr_docs_20261220T050048Z.sql.gz` |
| Dump size | 623,121 bytes |
| Dump SHA-256 | `13b2bb18c90ee8a59c644c2b9f5226e44f21f8e38060b317b7ad7746e36b09d6` |
| Restore test | Side database matched 25 drivers and 122 payments, then dropped |
| Frontend backup | `/var/backups/yala/frontend/frontend_build_pre_corr_docs_20261220T050048Z.tgz` |
| Nginx backup | `/var/backups/yala/nginx/nginx_pre_corr_docs_20261220T050048Z.tgz` |
| Rollback image | `yala-django:pre-corr-docs-20261220T050048Z` |
| Migrations | `correspondence.0001_initial` and `correspondence.0002_company_identity_and_issued_on` applied |
| Excluded migration | Local `employees.0012` remains absent. Production employees migrations end at `0011`. |
| Existing records before deploy | 25 driver profiles, 81 driver documents, 122 payments |
| Security | Anonymous correspondence and register requests return 401. Non-staff access returns 403. |

Rollback steps are in `release/production-deployment-20261220/ROLLBACK_PROCEDURE.md`.

---

## 3. Deployment

Both modules were deployed after the verified backup.

Two production defects appeared during live issuance checks and were corrected before this report:

1. Document creation wrote an audit `entity_type` longer than the production column. Audit logging now uses the existing `document` / `system` values.
2. PDF generation failed because the logo path and container fonts were incomplete. The logo and Arabic font are bundled, and the image includes DejaVu fonts.

After those corrections, create, PDF, Word, print preview, and the issuance gate all succeeded.

Live frontend bundle: `main.b89ea804.js`.

---

## 4. Post-deployment verification

### Health and existing Admin

| Check | Result |
|---|---|
| `https://www.yalataxi.live/health/` | 200, database / redis / celery ok, 2 workers |
| `https://api.yalataxi.live/health/` | 200, same health payload |
| Operations Console `/admin/` | Loaded |
| Drivers Management `/admin/drivers` | Loaded |
| Payments `/admin/payments` | Loaded |
| City Management `/admin/cities` | Loaded, Toulel present |
| Smart engine, command, finance overview, cities, drivers list, approvals | 200 JSON |
| Records after deploy | 25 drivers, 81 documents, 122 payments |
| Commission rows | Unchanged: 1 ride commission row, 1 payments commission row |

### Administrative Correspondence & Documents

| Check | Result |
|---|---|
| Dashboard `/admin/correspondence` | Loaded |
| Company Information | NIF and registration fields empty and editable by the CEO |
| Letterhead | Official name, Arabic name, Sebkha address, email and website. NIF and registration omitted. |
| Create letter | Draft `YALA-ADM-2026-000008` created, then cancelled after verification |
| PDF | HTTP 200, `%PDF` payload |
| Word | HTTP 200 |
| Print | Print preview control present. Print CSS isolates the A4 letter preview. |
| Issuance gate | Issue remains disabled. Official issue stays blocked until NIF and registration are stored. |
| English / French / Arabic | Module labels switch. Arabic layout is RTL. Arabic letter preview is `dir=rtl`. |
| Arabic Word | `dir="rtl"`, Arabic text present, NIF line omitted |
| French PDF / Word | HTTP 200, NIF line omitted |
| Public verification | Metadata only. Letter body is not returned. |
| Verification drafts | All 8 verification letters are cancelled |

### Driver Documents Management

Live production register, not local test data:

| Statistic | Count |
|---|---:|
| Registered drivers | 25 |
| Documents verified | 6 |
| Awaiting verification | 5 |
| Rejected documents | 0 |
| Expired documents | 0 |
| Expiring within 30 days | 0 |
| Missing required documents | 16 |
| Register rows | 25 of 25 |

All 14 approved cities are offered, including Toulel: Aïoun, Akjoujt, Aleg, Atar, Kaédi, Kiffa, Néma, Nouadhibou, Nouakchott, Rosso, Sélibaby, Tidjikja, Zouérat, Toulel.

Toulel is listed and currently has 0 registered drivers. City Management shows Toulel as a live approved town in Gorgol.

The same 25 / 6 / 5 / 16 figures appear in English, French, and Arabic.

### Visibility

Letterhead, dashboard, Company Information, Driver Documents statistics, and letter preview text are readable in the production screenshots. Form fields use dark text on a white background.

---

## 5. Screenshots

Stored in `release/production-deployment-20261220/screenshots/`:

- `01-correspondence-dashboard-desktop-en.png`
- `02b-company-information-viewport-en.png`
- `03-driver-documents-stats-desktop-en.png`
- `06-driver-documents-toulel-search-desktop-en.png`
- `08-letter-detail-issuance-blocked-desktop-en.png`
- `09-letter-preview-letterhead-desktop-en.png`
- `10-letter-detail-desktop-fr.png`
- `12-arabic-letter-preview-rtl.png`
- `13-driver-documents-desktop-ar-rtl.png`
- `14b-company-information-desktop-ar-rtl.png`
- `15-driver-documents-desktop-fr.png`
- `16-admin-operations-console-desktop.png`
- `17-admin-drivers-management-desktop.png`
- `18-admin-payments-desktop.png`
- `19-city-management-toulel-desktop.png`

Driver Documents screenshots include live production register rows. They are operational evidence and should be handled as internal records.

---

## 6. Remaining CEO action

When the official documents are available, store the NIF and company registration number in **System Administration → Company Information**. That update does not require a new deployment. Until then, official letters that require those numbers can be prepared and signed, and they cannot be issued.

## 7. Non-blocking observations

These items did not stop the deployment:

- Some correspondence category labels and the backend registration notice remain in English when the interface is French or Arabic.
- After a full page reload, the correspondence language selector returns to English until Arabic or French is selected again.
- Existing Driver Management and Payments city filters were left unchanged, as instructed. Toulel remains available in City Management, Driver Documents, and Correspondence.

---

**Production deployment completed and verified.**
