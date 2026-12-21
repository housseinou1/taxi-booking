# Driver Documents — CEO Verification Report

**Organisation:** YALA TECHNOLOGIES – MAURITANIA SUARL  
**Page:** `/admin/driver-documents`  
**Date:** 19 December 2026  
**Environment:** Local only. Production was not deployed.  
**Prepared for:** Founder / CEO approval before any production release.

---

## 1. Executive summary

The Driver Documents page was redesigned as a national register of every eligible driver, including drivers who have not uploaded required documents. Statistics and table rows now come from the same backend source: `GET /admin/documents/register/`.

The previously reported mismatch — 25 registered drivers, 9 verified, 2 awaiting approval, 16 missing required documents, and 0 register rows — was caused by two different data sources. KPI cards were counted from the driver directory, while the table was built only from approval queues. The current local database contains **9** registered drivers, not 25. After the correction, the local CEO register shows **9 rows and matching statistics**. No records were fabricated and no duplicate driver rows were created.

This pack is ready for CEO review. It is **not** a production deployment.

---

## 2. Root cause of the data inconsistency

| Surface | Previous source | Result |
|---|---|---|
| KPI cards | `/drivers/list/` directory totals | Could show registered / verified / missing counts |
| Document register | Approval queues only | Omitted drivers who had never entered a review queue, including drivers with no uploads |
| Visible symptom | Mixed sources | Dashboard figures did not match an empty or incomplete table |

**Correction:** one city-scoped queryset over `DriverProfile`, including drivers with zero uploads. KPI flags and register rows are computed from those same records.

---

## 3. Live local statistics (CEO national scope)

Source: local Django database, authenticated CEO request, 19 December 2026.

| Card | Count | Counting rule |
|---|---:|---|
| Registered Drivers | 9 | Exclusive — each driver once |
| Documents Verified | 4 | Complete approved required set |
| Awaiting Verification | 2 | Overlapping |
| Rejected Documents | 2 | Overlapping |
| Expired Documents | 0 | Overlapping |
| Expiring Within 30 Days | 0 | Overlapping |
| Missing Required Documents | 4 | Overlapping |
| Register rows | 9 | Same population as Registered Drivers |
| Drivers with 0 uploads | 2 | Included |

A driver may appear in more than one document-status card. Example from live data: **Testdriver Onboard** is awaiting verification and rejected; **Sy Aboubacri** is missing required documents and rejected. The page states this overlap in English, French and Arabic.

The earlier “25 drivers” figure was not present in the local database and was not recreated.

---

## 4. What was delivered

### Design
- Corporate layout in Mauritanian green, gold and red.
- White / light content surfaces, dark-green headings, readable dark text.
- One Refresh control, plus Reset Filters and Export.
- Seven clickable statistics cards that filter the register.

### Search and filters
- Search by driver name, phone number or identification number.
- Searchable City list covering all 14 approved operating locations, including **Toulel**.
- Driver category, document type, verification status, expiration status, registration date.
- Responsive toolbar for desktop, tablet and mobile.

### Register
Columns: identification number, full name, phone, working city, vehicle category, required documents, uploaded documents, verification status, expiration status, last updated, Actions.

Drivers without uploads remain visible. Identification values use the national ID when present, otherwise the driver code or profile identifier already stored in the database.

### Document profile
Selecting a driver opens the required-document slots from the existing registration policy, including missing items. Each slot shows type, upload date, expiration where recorded, verification status, reviewer, rejection reason where applicable, and audited history.

### Actions
View profile, preview, verify, reject, request replacement, view history, download when authorized. Sensitive actions require confirmation and a recorded reason. Incomplete or unverified documents are never approved automatically.

---

## 5. Security and privacy

| Control | Local result |
|---|---|
| Anonymous register access | `401` |
| CEO register access | `200` |
| City manager isolation | Covered by automated tests; managers see only authorized cities |
| CEO national access | Preserved (`scope: national`, 14 cities) |
| Unsigned identity-document URL | `401` |
| Signed document access | `200`, expiry metadata `3600` seconds |
| Export | CEO `200` CSV; restricted without verify permission |
| Audit | Profile views, document access, approvals, rejections and exports write audit records |
| Upload policy | Existing JPEG / PNG / PDF validation retained |
| Auto-approval | Refused when the file is missing; driver account status is not auto-approved |

City managers remain limited to assigned operating cities. Confidential files are not given public URLs.

---

## 6. Languages and layout

Complete Driver Documents copy is present in English, French and Arabic. Arabic uses RTL. Screenshots confirm readable contrast on white surfaces, translated titles, and RTL alignment of cards, filters and the register.

---

## 7. Tests executed locally

**Backend:** `taxi.drivers.tests.test_document_register` — 8 tests, all passed.  
Covered: drivers without uploads, overlapping statistics, 14 cities including Toulel, city-manager isolation, anonymous / non-staff denial, missing required slots, audited access and export, refusal to approve a missing file, recorded approval reason without auto-approving the driver account.

**Frontend:** `DriverDocumentsPage` tests — 8 tests, all passed.  
Covered: full register including empty uploads, one Refresh button, KPI filtering, confirmation before verify, rejection reason required, backend error instead of a false empty register.

**Live API checks:** register 9/9, export CSV, profile payloads, unsigned media denied, signed access granted.

---

## 8. Screenshots for CEO review

All files are in `release/driver-documents-20261219/screenshots/`.

The capture session used a local mock CEO browser session together with live local register payloads. Live authorization, statistics, export and signed media were verified separately against the local API.

| File | View |
|---|---|
| `01-register-desktop-en.png` | Desktop English register and KPI cards |
| `01b-city-dropdown-desktop-en.png` | Searchable city list filtered to Toulel |
| `01c-register-scrolled-desktop-en.png` | Desktop register scrolled to expiration, last updated and Actions |
| `02-missing-filter-desktop-en.png` | Missing Required Documents card filtering 4 of 9 drivers |
| `03-profile-desktop-en.png` | Driver document profile with review actions |
| `03b-actions-desktop-en.png` | Secure Actions menu |
| `04-register-tablet-en.png` | Tablet English |
| `05-register-mobile-en.png` | Mobile English |
| `06-register-desktop-fr.png` | Desktop French |
| `07-register-desktop-ar.png` | Desktop Arabic RTL |
| `08-register-mobile-fr.png` | Mobile French |
| `09-register-mobile-ar.png` | Mobile Arabic RTL |

---

## 9. Items for CEO awareness

1. Local registered-driver count is **9**. Production totals must be read from production data after an authorized deployment; they must not be assumed from the earlier 25-driver report.
2. Several local driver records have no assigned working city. They appear as **Unassigned city** and remain visible to the CEO.
3. On a 1440-pixel desktop, the register uses horizontal scrolling so every required column remains available. Actions stays reachable.
4. Unrelated Admin departments, pricing, commissions, payments and independent YALA platforms were not changed.
5. **No production deployment has been made.**

---

## 10. Approval request

Please review the statistics, register, filters, document profile, Actions menu, language screenshots and security results in this pack.

Production deployment should proceed only after CEO approval.
