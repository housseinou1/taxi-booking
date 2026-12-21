# YALA TECHNOLOGIES – MAURITANIA SUARL
## Administrative Correspondence & Documents
### Security verification report — local CEO review

**Date:** 19 December 2026  
**Environment:** Local only  
**Production deployment:** Withheld pending written CEO approval

---

## Scope

This report covers the Administrative Correspondence & Documents module added under **System Administration**. Existing pricing, commissions, payments, employee records, city records, YALA Zawaj, and other independent platforms were not changed.

## Identity controls

| Check | Result |
|-------|--------|
| Legal name | `YALA TECHNOLOGIES – MAURITANIA SUARL` |
| Arabic name | `يالا تكنولوجيز – موريتانيا` |
| Address | Lot N° 0301 K EXT P5 A, Sebkha, Nouakchott (verified public record) |
| Email / website | `support@yalataxi.live` / `www.yalataxi.live` |
| NIF | Optional. Hidden from official letters until the Founder & CEO stores the official document in System Administration → Company Information. No number was invented. |
| Company registration | Optional. Hidden from official letters until the Founder & CEO stores the official document in System Administration → Company Information. No number was invented. |

## Access control

| Control | Implementation |
|---------|----------------|
| Staff session required | Correspondence APIs require an authenticated staff user in an authorized group. |
| View | CEO, Super Admin, Administrator, HR Manager, HR Staff, Finance Manager, Operations Manager |
| Edit / submit | CEO, Super Admin, Administrator, HR Manager, Finance Manager, Operations Manager |
| Approve / issue | CEO, Super Admin, Administrator |
| CEO-designated documents | Finance, government, operations, power of attorney, delegation, termination, city manager appointment require CEO / Super Admin |
| Signature and stamp | Applied only on the explicit `signed` transition. Never applied on create. |
| Company Information | View allowed for correspondence viewers. NIF and registration writes are limited to CEO / Super Admin and write an audit log. |
| Confidential documents | Hidden from non-approval roles. Public verification omits subject and never returns letter body. |
| Issued documents | PATCH returns 409. Version history is retained. |
| Route guard | Unmapped correspondence paths resolve to module `system`. Unknown admin paths remain default-deny. |

## Authenticity and sharing

- Each document receives a UUID verification token.
- QR / public URL: `/verify/document/<token>/`
- Public payload returns authenticity metadata only: reference, status, date, company. Letter body is never included.
- Confidential issued documents omit the subject on the public verification page.
- Secure sharing is limited to issued or archived documents and requires an authenticated correspondence viewer. Share tokens are not a public anonymous download.

## Audit, versions, backup

- Create, update, workflow, share, and custom-template actions write `security` audit log entries.
- Each save and transition stores a version snapshot.
- Local backup command: `python manage.py backup_correspondence`
- Backup files contain letter content and must be stored on authorized administrative media only.

## Automated verification (local)

```
python manage.py test correspondence.tests.test_correspondence
Ran 10 tests — OK
```

Covered:

- Unique reference allocation (`YALA-HR-YYYY-######`, `YALA-ADM-…`, `YALA-FIN-…`)
- Required template catalog (64 built-in templates, EN/FR/AR)
- Outsider cannot list documents (403)
- Draft → pending → approve → sign → issue → lock
- Signature/stamp absent on create
- PDF and Word download
- Public verify omits body
- Confidential subject omitted from public verify
- Confidential documents hidden from HR list/detail

Frontend route tests:

```
correspondenceRoutes.test.js — PASS
sidebarNavConfig.test.js — PASS
```

## Residual items for CEO confirmation

1. Store official NIF and company registration numbers in System Administration → Company Information when the documents are available. Letters hide those fields until then. Signature, stamp and issuance keep their existing authorization rules.  
2. Confirm production deployment in writing. This module is **not** deployed.  
3. Wet-ink signature and physical stamp remain available in the reserved boxes; electronic marks appear only after authorized signing.

**Status:** Ready for CEO security review. Production remains closed.
