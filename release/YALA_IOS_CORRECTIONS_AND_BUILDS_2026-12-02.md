# YALA Rider / Driver — iOS Corrections & Build Report

**Date:** 2026-12-02
**Scope:** iOS metadata + documentation only. **No functional change. YALA Delivery, the Admin Dashboard and the website were not touched. Nothing resubmitted to Apple. The website was NOT deployed.**
**Commit:** `4174d6ea` — *fix(ios): pin Rider and Driver marketing version to 1.0.0*

---

## 1. What was corrected (CEO-authorized items)

| # | Authorised item | Done |
|---|---|---|
| 1 | Correct all factual errors in `YALA_RIDER_APP_STORE_REJECTION_RESPONSE.md` | ✅ rewritten — 11 corrections logged in §1 of that document |
| 2 | Use the official purple Rider / green Driver icons | ✅ verified 1024×1024, opaque, correct brand artwork (§3) |
| 3 | Correct infrastructure location to Frankfurt | ✅ stated as DigitalOcean **fra1 (Frankfurt, Germany)** — confirmed from the production hostname |
| 4 | Remove unsupported claims (Firebase, Sentry, Datadog, others) | ✅ removed Firebase / Sentry / Datadog / Cloudflare / ISO 27001 / PCI DSS / "MR data centre" / `.mr` mailbox |
| 5 | Preserve iOS marketing version 1.0.0 | ✅ pinned `MARKETING_VERSION = 1.0.0` in both Xcode projects (4 lines) + CI passes `1.0.0` |
| 6 | Prepare next unique builds with the existing approved workflows | ✅ tags pushed → runs #44 (Rider) and #21 (Driver), version 1.0.0 |
| 7 | Verify the correct icons are in the signed builds | ⚠️ verified at source/tag level + Apple-accepted upload; **binary-level check blocked** (§5) |
| 8 | Confirm the Rider demo video exists and shows the real app | ❌ **it does not exist** (§4) |
| 9 | Verify reviewer login with genuine working credentials | ❌ **not possible yet** — no working reviewer account exists; login mechanism identified (§4) |
| 10 | Obtain and review the complete Apple rejection messages | ❌ **not accessible** to me; text must be pasted (§4) |

---

## 2. Builds prepared

| App | Version | Build | Tag | Workflow run | Bundle id |
|---|---|---|---|---|---|
| YALA Rider | **1.0.0** | **44** | `rider-v1.0.0-b44` | #44 (id 46802203614) | `com.yala.rider.mr` |
| YALA Driver | **1.0.0** | **21** | `driver-v1.0.0-b21` | #21 (id 46802204127) | `com.yala.driver.mr` |

Both tags are **new** (no existing tag was overwritten), are annotated, and point at commit `4174d6ea`.

Why these numbers are correct:
* `github.run_number` is monotonic per workflow → Rider's last run was #43 (build 43), so this run is **44**; Driver's last was #20, so this run is **21**.
* The tag text keeps the `X.Y.Z` prefix (`rider-v1.0.0-b44`), which the workflow's parser reduces to **`1.0.0`** — this is exactly the bug that produced version `1.0` for builds 43/20.

---

## 3. Icon verification

| Check | Rider | Driver |
|---|---|---|
| Size / mode | 1024×1024, RGB, no alpha | 1024×1024, RGB, no alpha |
| min alpha | 255 (fully opaque) | 255 |
| Bytes / sha256 | 131,244 / `cb6fb9287a37…` | 125,316 / `cee3d747ee0a…` |
| store-asset identical to appiconset | ✅ | ✅ |
| Present at the built tag `4174d6ea` | ✅ | ✅ |
| Artwork | purple gradient + gold YALA pin + "RIDER" pill | green gradient + gold pin + "DRIVER" pill |
| Target wiring | `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon`, single appiconset, `Assets.xcassets` in target | same |

Evidence: `.qa-evidence/yala-ios-icons/` (`rider-appicon-1024.png`, `driver-appicon-1024.png`, store variants, `icon-audit.json`).

---

## 4. Blocker findings (facts, not estimates)

### 4.1 The 2.1 demo video does not exist
`C:\Users\Housseinou\Downloads\YALA_App_Store_Submission\` contains **only two markdown files** —
no `YALA_RIDER_APP_STORE_DEMO.mp4`. The only videos on the machine are older promo clips
(`YALA_Driver_Rider_Part_1.mp4`, 2.4 MB, 2026-11-23; two YALA presentation clips, 2026-11-18). None is the
documented 45 MB / 4:30 app recording. **A new recording is required before any 2.1 reply.**

### 4.2 Reviewer credentials were fictional
The previous document quoted `+222 30 00 00 00 / yala2024test / OTP 123456 (simulated)`. The actual login
(`frontend/src/auth/Login.js`) is **account identifier + password**, with an **optional 6-digit authenticator
code** verified against `POST /auth/2fa/verify/`. There is no "simulated OTP" path, so those credentials could
never work — the single most likely reason Apple returned 2.1. A real reviewer account must be created and
tested end-to-end (backend/admin task, not performed here).

### 4.3 Account deletion is web-only
`https://www.yalataxi.live/delete-account` → **HTTP 200** ✅. In-app deletion was **not found** in the shipped
source, and `https://api.yalataxi.live/yala-account-deletion/` → **404**. Apple's 5.1.1(v) expects deletion
initiated in-app for account-based apps — a likely follow-up rejection if not addressed.

### 4.4 Apple rejection text not obtainable
I have no App Store Connect access, so the complete Resolution Center messages cannot be retrieved. Paste them
and I will answer each point. (Recorded state: Rider — Guideline 2.1 Information Needed, build 32; Driver — no
rejection received.)

---

## 5. Build / TestFlight results — PASSED

| App | Run | Result | Duration | Artifact (proves version) | Upload to TestFlight |
|---|---|---|---|---|---|
| YALA Rider | **#44** (`rider-v1.0.0-b44`) | ✅ success | 03:23:28Z → 03:29:44Z (6m16s) | **`Yala-Rider-1.0.0.ipa`** (8.9 MB) | ✅ success |
| YALA Driver | **#21** (`driver-v1.0.0-b21`) | ✅ success | 03:23:28Z → 03:28:38Z (5m10s) | **`Yala-Driver-1.0.0-21.ipa`** (12 MB) | ✅ success |

All pipeline steps on both runs: *Resolve app version* → *Build & archive* → *Export IPA* → *Upload IPA artifact* → *Upload to TestFlight* = **success**. Runtime per run ~6 minutes.

**This is the decisive proof that the version regression is fixed:** the previous icon-correct builds produced `Yala-Rider-1.0.ipa` / `Yala-Driver-1.0-20.ipa` (version **1.0**); these produce **`1.0.0`**, so the builds attach to the rejected **1.0.0** version record and its icon will refresh once the build is selected.

Note: the Rider workflow names its artifact without the run number, so Rider's build number is taken from `github.run_number` = **44** (visible in the run list); Driver's artifact name embeds it (`-21`).


### 5.1 Icon verification inside the signed binary — blocked, honestly stated
Binary-level verification needs the run artifact (`.ipa`), and the Actions artifact endpoint returns **401**
for anonymous requests. I will not claim the icon is inside the `.ipa` until it is inspected. What *is* proven:
the icons at the built commit are the brand icons, they are wired into the asset catalog the target compiles,
and Apple accepted the upload for run #43/#20 with the identical catalog (an invalid/missing 1024 marketing icon
makes `altool` upload fail with ITMS-90704/90032 — it did not fail). Once authenticated access is available
(existing authorised GitHub auth — no secrets in chat), I will extract `Payload/App.app/Assets.car` and
`AppIcon60x60@2x.png` from the `.ipa` and compare them with §3.
