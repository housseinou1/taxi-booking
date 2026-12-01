# YALA Website — Three-App Download Sections (Rider / Driver / Delivery)

**Date:** 2026-12-01
**Branch:** `release/website-three-apps`
**Status:** Implemented and verified **locally only** — **not deployed**. Production deploy requires CEO approval.
**Scope:** Public website (React `frontend/src/website`) + `frontend/public` assets + one verification script.
**Not touched:** Admin Dashboard, Rider app, Driver app, Delivery app code, backend, nginx, deployment configs.

---

## 1. What was delivered

| Requirement | Result |
|---|---|
| Professional App Store + Google Play badges per app | Official Apple `Download_on_the_App_Store` SVG + official Google Play PNG badge, one pair per app panel |
| Two QR codes per app (Apple + Google Play) | Google Play QR is live and scannable; Apple QR panel is prepared and shows **Coming Soon** until the listing is public (see §4) |
| QR opens the correct listing | Verified by decoding every PNG — payloads match the button URLs byte-for-byte (§3) |
| Three clearly identified sections | **YALA Rider — Passengers**, **YALA Driver — Drivers**, **YALA Delivery — Couriers** (hero CTA `#download-apps` scrolls to them) |
| Existing official YALA icons + Mauritanian branding | Reuses the official app icons — `/yala-rider-logo.png`, `/yala-driver-logo.png`, `/icon-delivery-512.png` (all 512×512, square, equal size in the panel tiles) — plus the green/gold/red Mauritanian flag bar and tricolour accents; **no logo redesign or new artwork** |
| Responsive on mobile / tablet / desktop | Verified in headless Chrome at 1440 / 820 / 390 CSS px, zero horizontal overflow (§5) |
| FR / AR / EN | All new strings translated in the three dictionaries; AR renders RTL (§5) |
| Any country + Mauritania clarification | New line under the section heading: "Downloads are open to visitors in every country. YALA's ride-hailing and delivery services currently operate in Mauritania." (FR/AR equivalents) |
| Apple release status handled honestly | All three Apple controls are inert, `aria-disabled="true"`, non-links, labelled **"Coming soon on the App Store" / "Bientôt sur l'App Store" / "قريباً على App Store"** |
| HTTPS only, no broken/placeholder destinations | Only `https://play.google.com/...` anchors are rendered (6); a test asserts every anchor is HTTPS and on `play.google.com` |
| Existing features and navigation unchanged | Only the download component, its CSS block, the i18n dictionaries and tests were touched |

### Files changed

| File | Change |
|---|---|
| `frontend/src/website/AppDownloadSections.js` | Rewritten: role-labelled sections, release-gated Apple controls, worldwide/Mauritania note, exported URL/QR maps + `isApprovedAppStoreUrl()` guard |
| `frontend/src/website/websiteI18n.js` | 6 new keys × 3 languages (section titles, App Store coming-soon badge, worldwide note) |
| `frontend/src/website/website.css` | `__note` styling for the new line + mobile typography |
| `frontend/src/website/__tests__/AppDownloadSections.test.js` | **New** suite (11 tests) |
| `scripts/verify-website-store-qr.py` | **New** reproducible QR/link verifier (`--live` also fetches the listings) |
| `.qa-evidence/yala-download-section/*.png` | 7 browser screenshots (§5) |

---

## 2. Verified production store URLs (Android — live)

| App | Package id | Public URL | Verified |
|---|---|---|---|
| YALA Rider | `com.yala.rider.mr` | `https://play.google.com/store/apps/details?id=com.yala.rider.mr` | HTTP 200, listing "Yala Rider" by **Yala Technologies** |
| YALA Driver | `com.yala.driver.mr` | `https://play.google.com/store/apps/details?id=com.yala.driver.mr` | HTTP 200, listing "Yala Driver" by **Yala Technologies** |
| YALA Delivery | `com.yala.delivery.mr` | `https://play.google.com/store/apps/details?id=com.yala.delivery.mr` | HTTP 200, listing "Yala Delivery" by **Yala Technologies** |

These are the only Android destinations on the page. No TestFlight, no `http://`, no temporary or placeholder URLs.

---

## 3. QR code verification (Apple-free, reproducible)

`python scripts/verify-website-store-qr.py --live` decodes each PNG and compares it with the URL rendered in the button:

```
Google Play link + QR verification
--------------------------------------------------------------
[OK] rider    com.yala.rider.mr      QR=/qr/google-play-rider.png live=200 OK
         https://play.google.com/store/apps/details?id=com.yala.rider.mr
[OK] driver   com.yala.driver.mr     QR=/qr/google-play-driver.png live=200 OK
         https://play.google.com/store/apps/details?id=com.yala.driver.mr
[OK] delivery com.yala.delivery.mr   QR=/qr/google-play-delivery.png live=200 OK
         https://play.google.com/store/apps/details?id=com.yala.delivery.mr
--------------------------------------------------------------
Apple App Store release gate
[HOLD] rider    no public listing yet -> site shows 'Coming soon on the App Store'
[HOLD] driver   no public listing yet -> site shows 'Coming soon on the App Store'
[HOLD] delivery no public listing yet -> site shows 'Coming soon on the App Store'
--------------------------------------------------------------
RESULT: PASS - every published link matches its QR code and is HTTPS-only
```

Decoded payloads (pyzbar, 636×636 PNGs):

* `google-play-rider.png` → `https://play.google.com/store/apps/details?id=com.yala.rider.mr`
* `google-play-driver.png` → `https://play.google.com/store/apps/details?id=com.yala.driver.mr`
* `google-play-delivery.png` → `https://play.google.com/store/apps/details?id=com.yala.delivery.mr`

---

## 4. Apple App Store release gate (why no Apple link is published)

All three iOS builds are submitted and awaiting Apple review, so **no public `apps.apple.com` listing exists yet**. The website therefore publishes no Apple destination at all:

* `APP_STORE_URLS = { rider: null, driver: null, delivery: null }` in `AppDownloadSections.js`.
* The App Store badge renders as a `<span aria-disabled="true">` (greyed, not focusable as a link) with the visible note **"Coming soon on the App Store"**.
* The Apple QR card renders a dashed placeholder with **"Coming soon"** + "App Store QR code will be available when the public listing is approved."
* `isApprovedAppStoreUrl()` rejects anything that is not an `https://apps.apple.com/<path>` listing (rejects `http://`, bare host, TestFlight, Google Play, and `apps.apple.com.evil.example`).
* Automated tests assert: zero anchors containing `apps.apple.com` or `testflight`, badge has no `href`, Apple QR card has no `<img>`.

**Look-alike apps deliberately NOT linked.** Searching the App Store for "Yala" returns third-party apps that are **not** YALA Technologies – Mauritania and must never be used:

| App Store listing | Developer / seller | Why excluded |
|---|---|---|
| "Yala Delivery: Food and more" (`id1602229380`) | Alfa-pro / Shadi Massalha, © Yala Delivery Ltd. | Unrelated food-delivery brand, not our Mauritania taxi platform |
| "Yala Courier" (`id1601889535`) | Alfa-pro / Shadi Massalha, © Yala Delivery Ltd. | Same unrelated developer |

---

## 5. Browser verification (local dev server, headless Chrome)

Environment: `http://localhost:3000/` (local CRA dev server, `REACT_APP_TYPE=web`). No production site was contacted; no sign-in, no form submissions. All seven screenshots were re-captured after the final icon revision.

| # | Check | Result | Screenshot |
|---|---|---|---|
| 1 | Desktop 1440×900 — three panels with the required headings, three equal square official app icons (512×512), coloured Play badge + greyed App Store badge, one live Android QR + one iOS placeholder | PASS | `.qa-evidence/yala-download-section/01-desktop-1440x900-download-section.png` |
| 2 | QR images load (`naturalWidth` 636×636) and all six anchors carry the correct listing | PASS | `…/02-qr-and-play-links-desktop.png` |
| 3 | App Store: 0 Apple/TestFlight anchors, `span[aria-disabled="true"]` with no `href`, "Coming soon on the App Store" ×3 | PASS | `…/03-appstore-badges-coming-soon-desktop.png` |
| 4 | Tablet 820×1180 — single column, QR cards side by side, no horizontal scroll | PASS | `…/04-tablet-820x1180-download-section.png` |
| 5 | Mobile 390×844 — no cut-off badges/QRs, no horizontal scroll | PASS | `…/05-mobile-390x844-download-section.png` |
| 6 | French — "Applications YALA", "YALA Rider — Passagers", "Bientôt sur l'App Store", French Mauritania note, no English residue | PASS | `…/06-french-1440-download-section.png` |
| 7 | Arabic — `dir="rtl"`, "YALA Rider — الركاب", "قريباً على App Store", no raw i18n keys | PASS | `…/07-arabic-1440-download-section.png` |

Measured evidence: at 1440/820/390 px `document.body.scrollWidth <= window.innerWidth + 1` in every case; the six rendered anchors are 2 per app, all `target="_blank"` with `rel="noopener noreferrer"`.

---

## 6. Automated tests

```
Test Suites: 7 passed, 7 total
Tests:       63 passed, 63 total
Ran all test suites matching /src\\website/i
```

New suite `frontend/src/website/__tests__/AppDownloadSections.test.js` (11 tests) covers:

1. one clearly labelled panel per app (Rider/Driver/Delivery headings);
2. official app icons + store badge assets exist and are used;
3. Google Play buttons are HTTPS, exact listing, `_blank`, `noopener`;
4. Google Play QR links equal the button URL and use the per-app asset (file asserted on disk);
5. Apple controls inert: exported maps `null`, no `href`, no `<img>` in the Apple QR card, 3× coming-soon note, no Apple/TestFlight anchor;
6. every rendered anchor is an absolute HTTPS `play.google.com` URL (no localhost/placeholder);
7. `isApprovedAppStoreUrl()` accepts only official HTTPS App Store listings;
8–11. EN/FR/AR key parity, French/Arabic rendering, worldwide + Mauritania wording in all three languages.

Existing website tests (52) still pass unchanged, including the earlier assertions that the download cards stay concise.

---

## 7. Activating the Apple App Store links after approval (single-app recipe)

Repeat per app, **only after** the listing is publicly reachable in a private browser window:

1. **Confirm the public URL** — open it signed-out, or run
   `python scripts/verify-website-store-qr.py --live` after step 2 and require `200 OK`.
2. **Wire the URL** in `frontend/src/website/AppDownloadSections.js`:
   ```js
   export const APP_STORE_URLS = {
     rider: "https://apps.apple.com/mr/app/yala-rider/idXXXXXXXXXX", // verified listing
     driver: null,
     delivery: null,
   };
   ```
3. **Generate the matching QR** from the same URL (same size as the Play assets, 636 px):
   ```powershell
   python -m pip install "qrcode[pil]"
   python -c "import qrcode; qrcode.make('https://apps.apple.com/mr/app/yala-rider/idXXXXXXXXXX').save('frontend/public/qr/app-store-rider.png')"
   ```
   then set `APP_STORE_QR.rider = "/qr/app-store-rider.png"`.
4. **Flip the release-gate test** — `AppDownloadSections.test.js` currently asserts all Apple values are `null`; change that app's entry to assert the live anchor (`href` = the verified URL, `target="_blank"`) and that the QR decodes to it.
5. Run `npx react-scripts test --watchAll=false --testPathPattern src/website` and
   `python scripts/verify-website-store-qr.py --live` until both are green.
6. Re-capture screenshots for the app that went live, then request CEO deploy approval.

Until that recipe is executed for an app, it keeps rendering "Coming soon on the App Store" — the site can never expose a dead Apple control.

---

## 8. Deployment control

* **Nothing was deployed.** No nginx config, container, `deploy/`, `deployment/` or backend file was modified; no push to production, no DNS/TLS change, no store console change.
* Verified locally: dev server (`react-scripts start`, `REACT_APP_TYPE=web`) for browser evidence and a local `npm run build:web` production compile.
* Build artifacts stay local: `frontend/build/` and `frontend/.env.production.local` are git-ignored (checked with `git check-ignore`).
* The working tree is intentionally **left uncommitted** for your review before any commit/push.
* When approved, deployment is the existing website runbook (publish `frontend/build` behind nginx for `www.yalataxi.live`) — unchanged by this work.

### Suggested deploy sequence (after approval)

1. `cd frontend; npm run build:web`
2. Smoke-check the built bundle locally (`npx serve -s build` or the nginx local-staging config).
3. Publish the build with the existing release procedure and verify on production: `#download-apps` renders 3 panels, 3 Play QR codes decode, 3 App Store "Coming soon on the App Store" notices, FR/AR switching intact.

---

## 9. Notes and limitations

* Apple QR codes are **intentionally not generated** yet: a QR must encode a verified public listing, and inventing one would create a broken destination. The panel is reserved and clearly labelled.
* The App Store badge SVG is Apple's official `Download_on_the_App_Store_Badge_US-UK_RGB_blk` artwork (already in the repo at `frontend/public/badges/app-store-badge.svg`); the Google Play badge PNG is the official asset (`frontend/public/badges/google-play-badge.png`). Badge artwork and the three app icons were reused, not redesigned.
* `scripts/verify-website-store-qr.py` needs `pillow` + `pyzbar` (both present in the local Python 3.15 environment). It exits non-zero on any mismatch, so it can be wired into release checks.
* Play listing names read "Yala Rider" / "Yala Driver" / "Yala Delivery" under developer **Yala Technologies**; website section titles use the requested "YALA Rider — Passengers / YALA Driver — Drivers / YALA Delivery — Couriers" wording, translated for FR and AR.
* Pre-existing, unrelated working-tree edits (corporate branding section, SEO files) were left untouched.

---

## 10. Commit record and post-commit verification

**Branch:** `release/website-three-apps`

**Feature commit:** `31ff621750e1558334a0618006b220ebba85331e` — `feat(website): role-labelled three-app downloads with Apple release gate`

* 13 files changed, +738 / −28:
  * `frontend/src/website/AppDownloadSections.js` (+169 / −28)
  * `frontend/src/website/__tests__/AppDownloadSections.test.js` (new, 222 lines)
  * `frontend/src/website/websiteI18n.js` (+15 — the six keys × EN/FR/AR only)
  * `frontend/src/website/website.css` (+10 — note styling + mobile typography only)
  * `scripts/verify-website-store-qr.py` (new, 157 lines)
  * `release/YALA_WEBSITE_THREE_APP_DOWNLOADS_2026-12-01.md` (this report)
  * `.qa-evidence/yala-download-section/` (7 screenshots)
* Scope check on the committed blobs: **0** corporate-branding i18n keys and **0** `.ys-corp` CSS rules are present — the pre-existing, unrelated WIP that lived in the same two files was deliberately left unstaged and remains uncommitted.
* No Admin Dashboard, backend, Rider, Driver or Delivery application file is part of this commit.

**Post-commit verification on a clean checkout of `31ff6217`** (temporary `git worktree` at the commit, nothing copied from the working tree):

| Check | Result |
|---|---|
| `npx react-scripts test --watchAll=false --testPathPattern src/website` | **6 suites / 42 tests passed** — includes the new 11-test `AppDownloadSections` suite |
| `python scripts/verify-website-store-qr.py --live` | **PASS** — QR payloads match the buttons; all three listings `200 OK` |

> Note on counts: the local working tree reports 7 suites / 63 tests because it also contains an unrelated, still-untracked `staticHtmlSeo.test.js` (21 tests). That file is not part of this commit, hence 6 / 42 on the committed state.

**Deployment status: NOT DEPLOYED.** No production publish was performed; publishing `www.yalataxi.live` still requires the CEO's explicit authorization.

