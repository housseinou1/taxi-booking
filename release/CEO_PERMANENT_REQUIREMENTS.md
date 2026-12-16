# YALA — Permanent CEO-Approved Requirements

**Authority:** Housseinou Sakho, Founder and CEO — YALA TECHNOLOGIES – MAURITANIA SUARL
**Status:** Permanent. These requirements apply to every release without needing re-approval.
**Established:** 2026-12-15 · consolidated from the full history of CEO-approved corrections.

This file is the canonical record of CEO-approved requirements. Every agent, developer,
and automated check working on this repository MUST treat the items below as binding.
Removing or weakening any of them requires an explicit new CEO instruction.

---

## 1. Corporate identity (permanent, website-wide)

- Corporate name must read exactly: **YALA TECHNOLOGIES – MAURITANIA SUARL**
- Corporate tagline must read exactly:
  **Professionalism • Innovation • Organization • Security • Reliability • Excellence**
- The footer of the website must permanently carry the CEO signature block:
  - **Housseinou Sakho**
  - Founder and CEO
  - Computer Engineer and Full Stack Developer
- "Created by" text is permanently removed (all locales — EN / FR / AR).
- The unwanted "MR" / 🇲🇷 marker is permanently removed from the corporate banner's
  closing name (commit `b98c23bc`, test `WebsiteApp.test.js` guards it).
- The official Mauritanian national theme is permanent across all profile-related
  pages and navigation menus of YALA Rider, YALA Driver and YALA Delivery:
  green dominant, gold headings/highlights/achievements, red accents/warnings/logout,
  white information cards, professional SVG icons, EN/FR/AR preserved.

## 2. Protected application surfaces

The following surfaces are CEO-approved and must not regress:

- **YALA Driver** — split profile structure: My Profile, Account Information,
  Vehicle Information (`/driver/vehicle`), My Documents (real Document Center at
  `/driver/documents`); driver ID, rating, verified badges; document uploads only
  inside My Documents; edit page scoped by `?section=`.
- **YALA Rider** — sectioned hamburger menu, account view, MauritaniaFlag component.
- **YALA Delivery** — courier profile/menu theming, onboarding gates intact.
- **Admin Dashboard** — executive/admin shell, ambassador management (Cursor),
  HR management, city management, YALA Academy.
- **App update system** — version-check endpoint + `AppUpdatePrompt`; announcements
  only updated after each app is publicly live (env-overridable, never pre-announced).

## 3. Financial controls (permanent)

- `PAYMENTS_LIVE_MODE` stays `False`. Live payments and withdrawals remain disabled
  until corporate banking arrangements are finalized. Enabling requires an explicit
  CEO instruction plus `MOOSYL_ENVIRONMENT=production`.
- HR/payroll records hiring, contracts, documents, payroll metadata — without
  sending payments.

## 4. Release discipline (permanent)

- Never overwrite approved functionality with outdated source or previous
  production builds. Approved corrections must live in **committed source**, never
  as uncommitted edits on the production server (see incident note §5).
- Isolate new development so existing functionality is not damaged.
- Run regression tests before every production deployment; verify the live site
  and apps immediately after deployment.
- Approval is requested only for work outside the already-authorized scope —
  do not re-request approval for items listed here.
- Prefer permanent fixes for root causes over repeated temporary patches.
- Store build numbers are monotonic per app; store submissions require explicit
  CEO authorization; no repeat of completed closed-testing periods.

## 5. Incident record — why this file exists

- **Homepage identity revert:** the corporate heading/signature existed only as
  uncommitted server-side edits; a later production build restored the old
  committed strings. Resolved by committing the approved source (`b98c23bc`) —
  corrections must always reach Git before they reach production.
- **iOS TestFlight condition:** boolean workflow input compared to string `'true'`
  silently skipped uploads (fixed `e7cc210e`); `build_number` inputs + literal
  `Info.plist` patching added for driver/delivery (`3e8e4467`, `9234b513`).

## 6. Automated regression coverage

- `frontend/src/website/approvedCorporateIdentity.js` — the single source for the
  legal name, values line, browser titles, and footer signature. The website
  copy reads this module.
- `frontend/src/website/__tests__/approvedIdentity.regression.test.js` — fails if
  the public website, the old landing page, the static shell, or the locale
  files restore "Created by" / "Créé par" / "أنشأها", prefix the company name
  with MR, or let a website route set the tab title to "Yala Delivery".
- `scripts/deploy-production-frontend.sh` runs that test before a production
  website build. Do not skip it, and do not build that deploy from a working
  tree that also contains unfinished work.
- `frontend/src/website/__tests__/WebsiteApp.test.js` — asserts corporate heading,
  tagline (EN/FR/AR), CEO signature in footer, absence of "Created by" variants
  and the "MR" banner marker.
- `frontend/src/website/__tests__/websiteSeo.test.js` — SEO/meta consistency.
- `frontend/src/driver/__tests__/DriverProfilePage.test.js` — per-view profile
  scoping, document-upload isolation, eligibility routing.
- `frontend/src/rider/__tests__/RiderHamburgerMenu.test.js` — rider menu a11y/flag.
- Any new approved correction must land with (or update) an automated check.

## 7. Release evidence

Verification evidence (screenshots, build fingerprints, workflow run IDs) lives in
`release/` and `release/store-builds/`. The signed-store-package directory
(`release/store-builds/`) is intentionally excluded from git history.
