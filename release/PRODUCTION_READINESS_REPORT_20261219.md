# YALA TECHNOLOGIES – MAURITANIA SUARL
## Production readiness report
### Administrative Correspondence & Documents and Driver Documents Management

**Date:** 19 December 2026  
**Prepared for:** Founder & CEO  
**Deployment status:** **Awaiting explicit CEO approval. Production has not been deployed.**

---

## 1. Decision

Both modules are prepared for final production deployment approval.

NIF and company registration numbers remain optional. Official letters hide those fields until the Founder & CEO stores the official documents in **System Administration → Company Information**. That update is stored in the database and does not require a new deployment.

Pending registration numbers do not delay the technical readiness of either module. Numbers have not been invented.

Security, authorization and audit controls remain in force.

---

## 2. Administrative Correspondence & Documents

| Requirement | Result |
|---|---|
| Official letterhead preserved | `YALA TECHNOLOGIES – MAURITANIA SUARL`, Arabic name, Sebkha address, `support@yalataxi.live`, `www.yalataxi.live` |
| NIF and company registration | Optional. Hidden from the letterhead, PDF and Word while empty. Shown only after the CEO stores the official values. |
| CEO configuration | **System Administration → Company Information** (`/admin/company-information`). Only CEO / Super Admin can save. Other correspondence viewers can view. Empty values can be saved. |
| Future update without redeploy | Values persist in `CompanyIdentitySettings`. After an approved deploy, the CEO can store the official numbers from Company Information. |
| Signature, stamp and issuance | Available under the existing authorization rules while NIF and registration remain empty. Signature and stamp still require an explicit authorized action. Issuance still requires signature and stamp. |
| 64 templates in EN / FR / AR | 64 templates × 3 languages = 192 renders, 0 language gaps |
| PDF, Word, A4, Arabic RTL | 192 PDFs are A4; 64 Arabic Word files use `dir="rtl"`; empty NIF/registration lines are omitted |
| QR verification | Public payload returns authenticity metadata only. Letter body is never returned. Confidential subjects are omitted. |
| References, workflow, archives, audit | References remain `YALA-ADM\|HR\|FIN\|OPS-YYYY-######`. Workflow remains Draft → Pending approval → Approved → Signed → Issued → Archived. Create, update, transition, share, template and identity changes write audit logs. |

Local automated checks:

- `correspondence.tests.test_correspondence` and `taxi.drivers.tests.test_document_register` — 18 tests, OK
- Template render verification — 192/192 OK, including omission of empty NIF/registration lines
- Frontend correspondence route tests and Driver Documents tests — PASS
- Local CEO save on Company Information with empty NIF and registration — HTTP 200, audit action `correspondence.identity`

HR Manager and Administrator identity writes remain 403. Signature authorization remains required.

---

## 3. Driver Documents Management

Production records were used. Local test data was not copied onto production.

Production source, read-only:

| Record | Count |
|---|---:|
| Registered driver profiles | 25 |
| Driver documents | 81 |
| Drivers with no uploaded documents | 11 |
| Approved operating cities present, including Toulel | 14 / 14 |
| Toulel drivers currently registered | 0 |

The new register was executed against a restored copy of the production backup, not against the live database:

| Check | Result |
|---|---|
| Register rows | 25 / 25 production profiles |
| Drivers with missing documents included | 11 / 11 |
| Statistics match register rows | Yes |
| Documents verified | 6 |
| Awaiting verification | 5 |
| Missing required documents | 16 |
| Rejected / expired | 0 / 0 |
| Cities offered | 14, including Toulel |
| Anonymous access | 401 |
| Non-staff access | 403 |
| CEO access | 200 |
| Unsigned media | 401 |
| Signed access TTL | 3600 seconds |
| City manager isolation | Nouakchott only, 17 drivers |

Live production counts after verification remained 25 drivers, 81 documents, 122 payments, 1 commission configuration.

The Driver Documents module is independent of NIF and company registration numbers.

Local automated checks:

- `taxi.drivers.tests.test_document_register` — included in the 18 tests above, OK
- Frontend Driver Documents tests — PASS

The local admin screenshots of `/admin/driver-documents` show the current local database (9 drivers). They demonstrate the interface. The production figures above come from the restored production copy.

---

## 4. Production readiness

### Backup

| Item | Value |
|---|---|
| File | `/var/backups/yala/postgres/yala_pre_prod_readiness_20261220T041329Z.sql.gz` |
| Copy | `/home/yala/backups/yala_pre_prod_readiness_20261220T041329Z.sql.gz` |
| Size | 622,289 bytes |
| Integrity | `gunzip -t` OK |
| SHA-256 | `c3668b84a20db6a31dab40a9d946a9d117a10b4a836ceecdb07693394b611e23` |
| CREATE TABLE statements | 244 |
| Restore test | Restored to side database `yala_readiness_verify`, then dropped |

### Pending migrations

| Environment | Status |
|---|---|
| Live production | No unapplied migrations for the currently deployed code |
| This release, if approved | Add `correspondence.0001_initial` and `correspondence.0002_company_identity_and_issued_on` |
| Driver Documents | Code-only. Production already has driver migrations through `0028`. |
| Excluded from this release | Local `employees.0012_hr_final_six_sections` is absent from production and must not be applied with these two modules |

`correspondence.0002_company_identity_and_issued_on` stores optional NIF and registration fields so the CEO can complete them later without a new deployment.

### Backward compatibility

- New correspondence tables and endpoints are additive.
- Existing Admin departments remain in place: National Overview, City Management, Driver Management, Rider Management, Delivery, Ambassadors, Finance, Trust & Safety, Human Resources, System Administration.
- Mobile applications are unchanged. Production currently does not contain the correspondence app or the new document-register views.
- Production health endpoint returned 200. Django, nginx and PostgreSQL containers remained healthy.
- Pricing, commissions, payment configuration and business-rule tables were not modified. Payment rows remained 122. Commission configuration rows remained 1.

### Rollback procedure

Do not deploy until the CEO gives explicit approval.

If a later approved deploy must be reversed:

1. Stop the release. Do not run further migrations.
2. Restore application containers to the current production image, which does not include correspondence or the new driver-document register.
3. If correspondence migrations were applied, restore PostgreSQL from `/var/backups/yala/postgres/yala_pre_prod_readiness_20261220T041329Z.sql.gz`.
4. Confirm driver profiles = 25, payments = 122, and `/health/` = 200.
5. Confirm existing Admin departments and mobile applications respond as before the release.

Driver Documents rollback is a code revert. It does not require a driver-schema change.

The full rollback note is stored in `release/production-readiness-20261219/ROLLBACK_PROCEDURE.md`.

---

## 5. Screenshots

Stored in `release/production-readiness-20261219/screenshots/`:

- `01-company-information-desktop-en.png`
- `02-company-information-desktop-ar.png`
- `03-letterhead-preview-desktop-en.png`
- `04-templates-desktop-en.png`
- `05-letter-detail-optional-nif-desktop-en.png`
- `06-pending-approvals-desktop-en.png`
- `07-archives-desktop-en.png`
- `08-driver-documents-local-ui-desktop-en.png`
- `09-driver-documents-cities-desktop-en.png`
- `10-company-information-mobile-en.png`
- `11-driver-documents-mobile-en.png`
- `12-production-register-evidence.png`

The letterhead preview shows the official company identity with NIF and registration omitted.

---

## 6. CEO action required before any deploy

1. Review this report and the screenshots.
2. Give explicit written approval before production deployment.
3. After any approved deploy, store the official NIF and company registration number in **System Administration → Company Information** when the documents are available. That update does not require a new deployment. Until then, official letters remain issuable under the existing signature and authorization rules, and the letterhead continues to hide the empty fields.

**No production deployment has been made.**
