# YALA Rider iOS — Apple App Store Rejection Response
## Guideline 2.1 — Information Needed

**Revision:** 2026-12-02 (verified-facts revision)
**Build under rejection:** **1.0.0 (32)**
**Status:** documentation corrected and builds prepared. **Not resubmitted** — awaiting CEO approval.

> **How to read this document.** Every technical statement below was verified against the repository,
> the shipped build or a live endpoint. Anything that could not be verified has been **removed** rather
> than restated; §10 lists what was corrected and §11 lists what is still missing before a submission.

---

## 1. Corrections made in this revision

| # | Previous statement | Corrected statement | Evidence |
|---|---|---|---|
| 1 | Rejected build was "Build 32 (version 1.0)" | Rejected build is **1.0.0 (32)** | Artifact `Yala-Rider-1.0.0-32.ipa` (run #32, tag `rider-v1.0.0-asc`) |
| 2 | Icon is "solid YALA brand blue (#1E40AF) with a white 'Y' monogram" | Rider icon = **purple gradient (#7B39EC → #25125F)** with the gold YALA location pin and a purple "RIDER" pill. Driver icon = **green gradient (#00A550 → #003D22)** with a green "DRIVER" pill. Both **1024×1024, opaque, no transparency** | `rider-app`/`driver-app` `AppIcon.appiconset/AppIcon-512@2x.png`, `.qa-evidence/yala-ios-icons/icon-audit.json` |
| 3 | Icon fix shipped in "iconfix … iconfix7" | Those builds **failed**. The first successful icon-correct build was `rider-v1.0-iconfix10` (**build 43, version 1.0** — wrong version). Corrected builds: **1.0.0 (44)** Rider, **1.0.0 (21)** Driver | GitHub Actions API run list + artifacts |
| 4 | Hosting "DigitalOcean (Nouakchott, MR data center)" | Hosting is DigitalOcean in region **fra1 — Frankfurt, Germany** (server hostname `marketplace-s-1vcpu-2gb-fra1`) | `hostname` on the production server |
| 5 | Authentication "Firebase Authentication, phone verification" | **No Firebase** is used. Authentication is the YALA backend: `POST /auth/login/` (account identifier + password) and, when 2FA is enabled, `POST /auth/2fa/verify/` with a 6-digit authenticator code | `frontend/src/auth/Login.js` (lines ~219, ~526) |
| 6 | Monitoring "Sentry, Datadog"; CDN "Cloudflare" | **Removed — not verified** in the application source | `git grep` across `frontend/src`, `rider-app/src` returns no references |
| 7 | "GDPR full compliance", "PCI DSS Level 1", "ISO 27001" | **Removed — cannot be substantiated in this document.** Replaced by factual statements in §6 | n/a |
| 8 | Demo credentials `+222 30 00 00 00 / yala2024test / OTP 123456 (simulated)` | **Removed — invalid.** Login is identifier + password (+ optional authenticator code); a "simulated" OTP cannot work in production. A real reviewer account must be created and tested before submission (§11) | Login flow above |
| 9 | Screen recording `YALA_RIDER_APP_STORE_DEMO.mp4` (~45 MB, 4:30) "in `c:\Users\Housseinou\Downloads\YALA_App_Store_Submission\`" | **The file does not exist.** That folder currently contains only `YALA_RIDER_APP_STORE_REJECTION_RESPONSE.md` and `YALA_DRIVER_APP_STORE_REJECTION_INVESTIGATION.md` | Directory listing, 2026-12-02 |
| 10 | Account deletion "Profile → Delete Account" | **In-app deletion was not found** in the production source. A public deletion page **is** live: `https://www.yalataxi.live/delete-account` (HTTP 200). The URL `https://api.yalataxi.live/yala-account-deletion/` returns **404** — do not cite it | Live HTTP checks, 2026-12-02 |
| 11 | Support e-mail `support@yalataxi.mr` | **`support@yalataxi.live`** (the `.mr` mailbox does not exist in our configuration) | Website i18n / store metadata |

---

## 2. App identification

| Field | Value |
|---|---|
| App name | YALA Rider |
| Bundle identifier | `com.yala.rider.mr` |
| Current App Store version | **1.0.0** |
| Rejected build | 32 |
| Corrected build prepared | **44** (see §7) |
| Platform | iPhone / iPad, iOS 15.0+ |
| Languages | French (default), Arabic (RTL), English |
| Category | Travel |
| Price | Free |
| Primary market | Mauritania |

---

## 3. What the app does (factual description)

YALA Rider is the passenger app of the YALA platform. A rider creates an account, enters a pickup and a
destination, sees the fare before confirming, requests a ride, follows the vehicle on the map and pays at the
end of the trip. A single YALA account also serves YALA Driver and YALA Delivery.

**Core flows present in the build:** phone/e-mail account creation, login with password, optional 2FA,
map-based pickup/destination selection, fare preview, ride request and driver matching, live trip tracking,
trip history, support contact, language switching (FR/AR/EN).

---

## 4. Service availability and geography

* The **transport service operates in Mauritania only** — Nouakchott and the other cities shown in the app.
* The App Store listing is **available worldwide** so Mauritanians abroad and visitors can install it.
* A ride can only be requested inside the service area and only when a driver is online.
* No regulatory approval or government certification is claimed anywhere in this document.

---

## 5. Reviewer test instructions (to be finalised with a tested account)

1. Install from TestFlight and launch the app.
2. Sign in with the reviewer credentials supplied in **App Review Information** (identifier + password).
   If the account has 2FA enabled, enter the current 6-digit authenticator code — a fixed demo code is not used.
3. Grant location permission when prompted (required to show the map and nearby drivers).
4. Enter a pickup ("Nouakchott") and a destination, review the fare, and confirm the request.
5. Follow the trip on the map; the trip can be cancelled from the trip screen if needed.
6. Language can be switched at any time (FR / AR / EN).

⚠️ **Step 2 requires an account that actually exists and works** — see §11. Until that is supplied, this
section is a procedure, not a tested script.

---

## 6. Technical facts (verified)

| Item | Statement |
|---|---|
| Maps | Google Maps Platform, used for map display, place search and route display |
| Authentication | YALA backend endpoints (`/auth/login/`, `/auth/2fa/verify/`); credentials are exchanged for tokens stored in the device keychain/secure storage |
| Payments | Payment options are provided by the YALA platform backend. The app does not store card numbers |
| Data storage | Application database hosted on DigitalOcean, region **fra1 (Frankfurt, Germany)** |
| Transport security | All API traffic over HTTPS/WSS; no plaintext endpoints |
| Account deletion | Public web page: `https://www.yalataxi.live/delete-account` (HTTP 200). In-app deletion is **not** present in build 32 — see §11 |
| Privacy policy | `https://yalataxi.live/privacy` |
| Support | `https://yalataxi.live` · `support@yalataxi.live` |

---

## 7. Icon correction and the builds that carry it

**Commit:** `8e82f323c47b8325b5be3d001275c914fd56c9f9` — *fix(ios): replace placeholder app icons for rider and driver* (2026-12-01).

| File | Before | After |
|---|---|---|
| `rider-app/ios/.../AppIcon.appiconset/AppIcon-512@2x.png` | 110,522 B (default Capacitor icon) | **131,244 B** — purple brand icon |
| `rider-app/store-assets/app-store-icon.png` | 77,619 B | **131,244 B** (byte-identical to the appiconset file) |
| `driver-app/ios/.../AppIcon.appiconset/AppIcon-512@2x.png` | 110,522 B (default Capacitor icon) | **125,316 B** — green brand icon |
| `driver-app/store-assets/app-store-icon.png` | 72,860 B | **125,316 B** (byte-identical) |

Compliance: 1024×1024 px, square, **fully opaque (min alpha 255)**, no rounded corners baked in, wired via
`ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon`, single `AppIcon.appiconset`, `Contents.json` =
`1024x1024 universal/ios`.

**Why App Store Connect still showed the placeholder:** the icon-correct build was uploaded as **version 1.0**
(the tag `rider-v1.0-iconfix10` parses to `1.0` in the workflow), while the rejected record is **1.0.0 (32)**,
whose icon is the placeholder. Builds prepared now carry **1.0.0** explicitly:

| App | Version | Build | Workflow run | Tag |
|---|---|---|---|---|
| YALA Rider | **1.0.0** | **44** | run #44 | `rider-v1.0.0-b44` |
| YALA Driver | **1.0.0** | **21** | run #21 | `driver-v1.0.0-b21` |

`MARKETING_VERSION` is also pinned to `1.0.0` in both Xcode projects, so a build made outside CI cannot
regress to `1.0`.

---

## 8. YALA Driver status

* Bundle identifier `com.yala.driver.mr`, version **1.0.0**, corrected build **21**.
* **No Apple rejection has been received** for YALA Driver — it is not in review.
* The same icon correction applies (green brand icon, verified as above).
* The same reviewer-account prerequisite applies before submitting it.

---

## 9. Contact

* **Company:** YALA Technologies – Mauritania, Îlot S4, Tevragh Zeina, Nouakchott Ouest, Mauritania
* **Support e-mail:** support@yalataxi.live
* **Website:** https://yalataxi.live
* **Developer contact:** Sakho Housseinou — CEO (via support@yalataxi.live)

---

## 10. Items deliberately removed from the previous version

Removed because they could not be verified in the codebase or in live infrastructure, and stating them to
Apple carries risk: Firebase Authentication; Sentry; Datadog; Cloudflare CDN; "Nouakchott, MR data center";
ISO 27001; PCI DSS Level 1; GDPR "full compliance"; the simulated OTP credentials; the non-existent demo
video; the `api.yalataxi.live/yala-account-deletion/` URL (404); `support@yalataxi.mr`.

## 11. Still open before any resubmission (not testing results — blockers)

| # | Blocker | Status |
|---|---|---|
| 1 | **Demo video for 2.1** | ❌ **Missing.** Not present anywhere in the submission folder. Must be recorded on a device showing launch (icon), login, ride request, tracking, completion |
| 2 | **Working reviewer account** | ❌ Not verified. Login is identifier + password (+ optional authenticator code). A dedicated account must be created, its password and (if enabled) 2FA confirmed, and the exact steps tested end-to-end before it is quoted to Apple |
| 3 | **In-app account deletion (Guideline 5.1.1(v))** | ⚠️ Not present in build 32; only the public web page exists. Apple may reject on this basis even after 2.1 |
| 4 | **Exact Apple rejection text** | ❌ Not available to this document. The Resolution Center message for YALA Rider (and any message for YALA Driver) must be pasted in and answered point by point |
| 5 | **Build 44 / 21 in App Store Connect** | ⏳ Builds uploading; must be selected on the **1.0.0** version page so the icon refreshes |

