# YALA Rider / Driver — iOS Icon Root-Cause, Version & Build Readiness

**Date:** 2026-12-02
**Scope:** `rider-app`, `driver-app` iOS metadata only. **No app functionality changed. Delivery, Admin Dashboard and the production website were not touched.**
**Status:** prepared & verified locally. **Nothing resubmitted to Apple.** CI dispatch and App Store Connect verification are blocked on access (see §7).

---

## 1. Icon correction commit `8e82f323` — verified correct

| Check | Result |
|---|---|
| Commit exists in history | ✅ `8e82f323c47b8325b5be3d001275c914fd56c9f9` — "fix(ios): replace placeholder app icons for rider and driver" |
| Present on remote | ✅ `origin/release/website-three-apps` (and every `*-iconfix*` tag descends from it) |
| Files changed | 4 binaries + `temp_scripts/render-ios-icons.js`; **Delivery icon untouched** |
| Rider icon | `1024×1024`, mode **RGB (no alpha channel)**, min-alpha 255, 131,244 bytes, sha256 `cb6fb9287a37…` |
| Driver icon | `1024×1024`, mode **RGB (no alpha channel)**, min-alpha 255, 125,316 bytes, sha256 `cee3d747ee0a…` |
| Store assets | `rider-app/store-assets/app-store-icon.png` and `driver-app/store-assets/app-store-icon.png` are **byte-identical** to the appiconset files |
| Wired into the build | `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon` (Debug **and** Release), single `AppIcon.appiconset` per app, `Assets.xcassets` referenced in the target, `Contents.json` = modern single-entry `1024x1024 universal/ios` |
| Icons at the last built tag (`54a3f352`) | identical blob to `HEAD` → the successful icon-fix builds *did* compile with these icons |
| Apple icon rules | ✅ 1024×1024, square, **fully opaque**, no transparency, no rounded corners baked in |

**Icon screenshots (evidence):**
`.qa-evidence/yala-ios-icons/rider-appicon-1024.png` · `.qa-evidence/yala-ios-icons/driver-appicon-1024.png`
(+ `rider-store-icon-1024.png`, `driver-store-icon-1024.png`, machine-readable `icon-audit.json`)

Visual confirmation: Rider = purple gradient with the gold YALA pin and a purple "RIDER" pill; Driver = green gradient with the gold pin and a green "DRIVER" pill. Neither is the blue Capacitor placeholder.

---

## 2. Root cause: why App Store Connect still shows the blue Capacitor icon

The icon files are correct — **the corrected builds were uploaded under the wrong marketing version**, so they never replaced the icon on the rejected `1.0.0` record.

Evidence pulled from the public GitHub Actions API:

| Workflow run | Trigger tag | Marketing version | Build no. | Icon fix included? | Outcome |
|---|---|---|---|---|---|
| Rider 46524932159 | `rider-v1.0.0` | 1.0.0 | 31 | ❌ | uploaded |
| Rider 46541213230 | `rider-v1.0.0-asc` | **1.0.0** | **32** | ❌ | **this is the rejected build — placeholder icon** |
| Rider 46796346753 | `rider-v1.0-iconfix10` | **1.0** ⚠️ | 43 | ✅ | build + TestFlight upload **success** |
| Driver 46796346918 | `driver-v1.0-iconfix10` | **1.0** ⚠️ | 20 | ✅ | build + TestFlight upload **success** |

Artifact names prove it: `Yala-Rider-1.0.0-32.ipa` (rejected, old icon) vs `Yala-Rider-1.0.ipa` and `Yala-Driver-1.0-20.ipa` (correct icon, **version 1.0**).

Why: the workflow derives the version from the tag with
`v="${GITHUB_REF_NAME#rider-v}"; v="${v%%-*}"`.
For `rider-v1.0-iconfix10` that yields **`1.0`**, not `1.0.0`. Apple keeps the icon of the build that is attached to the **1.0.0** version record — build **32** — so App Store Connect keeps showing the placeholder until a `1.0.0` build with the new icon is attached.

Secondary factor: the icon fix was only published on Dec 1 15:16 and the next **nine** CI runs failed (`iconfix` … `iconfix9`) before `iconfix10` finally succeeded — so there was a long window with no icon-correct build at all.

---

## 3. Version and build-number plan

**Version pinned in source** (requirement: preserve iOS `1.0.0`):

| File | Before | After |
|---|---|---|
| `rider-app/ios/App/App.xcodeproj/project.pbxproj` | `MARKETING_VERSION = 1.0;` (×2) | `MARKETING_VERSION = 1.0.0;` (×2) |
| `driver-app/ios/App/App.xcodeproj/project.pbxproj` | `MARKETING_VERSION = 1.0;` (×2) | `MARKETING_VERSION = 1.0.0;` (×2) |

That is the only source change made (4 lines, Debug + Release configs; `CURRENT_PROJECT_VERSION` and `ASSETCATALOG_COMPILER_APPICON_NAME` untouched). CI additionally overrides the version with the `version` input / tag, so the workflow will now also produce `1.0.0` by default.

**New unique build numbers**

| App | Rejected / last uploaded | New build (must be higher) | Version |
|---|---|---|---|
| YALA Rider | 32 (v1.0.0) · 43 (v1.0) | **44** | **1.0.0** |
| YALA Driver | 20 (v1.0) | **21** | **1.0.0** |

Build numbers come from `github.run_number` in the existing approved workflows, so they are monotonic per app and cannot collide. Rider's next run is #44, Driver's is #21. I will confirm the exact numbers from the run and artifact names immediately after dispatch (`Yala-Rider-1.0.0.ipa`, `Yala-Driver-1.0.0-21.ipa`).

---

## 4. CI coordination — exact commands (existing workflows, unchanged)

Both workflows already accept a `version` input and an `upload_testflight` flag, and already build on `macos-26` with Xcode 26 (required by App Store Connect).

**Option A — manual dispatch (recommended, no tags):**
```bash
gh workflow run "iOS – Yala Rider"  -f version=1.0.0 -f upload_testflight=true
gh workflow run "iOS – Yala Driver" -f version=1.0.0 -f upload_testflight=true
```

**Option B — tag push (same result):**
```bash
git tag rider-v1.0.0-b44  && git push origin rider-v1.0.0-b44
git tag driver-v1.0.0-b21 && git push origin driver-v1.0.0-b21
```
(tag text must keep the `X.Y.Z` prefix: the `-b44` / `-b21` suffix is stripped by the workflow and yields `1.0.0`.)

**Post-run verification I will perform (public API):** run conclusion, that the "Upload to TestFlight" step succeeded, and the artifact name — which must read `Yala-Rider-1.0.0.ipa` / `Yala-Driver-1.0.0-21.ipa`. A name containing `1.0.ipa` means the version regression came back and the build must be discarded.

**Then, in App Store Connect (CEO-side):** open the **1.0.0** version page for each app → *Build* → select the new build → the app icon in ASC refreshes from that build. Driver has no `1.0.0` record yet (its previous uploads were `1.0`), so a `1.0.0` version record must exist before the build can be attached.

---

## 5. Apple rejection — what is still required

The exact Resolution Center text is not in the repo and I have no App Store Connect access, so this section is based on the recorded rejection (`Guideline 2.1 – Information Needed`, Rider build 32) plus the app's login-gated design.

**Outstanding requirements to clear 2.1:**

1. **A reviewer account that actually works.** `YALA_RIDER_APP_STORE_REJECTION_RESPONSE.md` lists `+222 30 00 00 00 / yala2024test / OTP 123456 (simulated)`. A *simulated* OTP cannot work in production, and a non-working account is the most common cause of 2.1 "Information Needed". Supply a real, pre-created rider account (phone + OTP exercised end-to-end, with at least one online driver in Nouakchott) in **App Review Information → Notes**.
2. **The screen recording** referenced as `YALA_RIDER_APP_STORE_DEMO.mp4` — confirm it exists, shows the icon at launch, and is attached to the submission.
3. **Review notes** stating: the service operates **in Mauritania only** (worldwide downloads, bookings need a driver inside the service area), the phone-OTP login flow, and the account-deletion path (Profile → Delete Account).
4. **Privacy & support URLs live**: `https://yalataxi.live/privacy` (+ support) — already live.
5. **Driver app:** no rejection received (not in review). Same login-gated risk, so it needs the same reviewer-account + notes package.

---

## 6. Corrections required in the existing rejection-response document

`YALA_RIDER_APP_STORE_REJECTION_RESPONSE.md` contains claims that must be corrected before any text is pasted into App Store Connect:

| Line(s) | Claim in the document | Verified fact |
|---|---|---|
| 194–195 | Icon "Background: Solid YALA brand blue (#1E40AF); white 'Y' monogram" | **Wrong.** Rider icon = purple gradient (#7B39EC → #25125F) with the gold YALA pin and a purple "RIDER" pill; Driver = green gradient (#00A550 → #003D22) with a green "DRIVER" pill |
| 5, 232 | "Build 32 (version 1.0)" / "Driver Build 8 (version 1.0)" | Build 32 is **version 1.0.0** (artifact `Yala-Rider-1.0.0-32.ipa`); Driver's latest is **build 20**. Do not quote unverified numbers to Apple |
| 125 | "Hosting: DigitalOcean (Nouakchott, MR data center)" | Production host is `…-fra1` → **Frankfurt, Germany**. An MR data-centre claim is a factual misstatement in a privacy/regulatory section |
| 114–117 | "Firebase Authentication" | No Firebase reference exists in `rider-app/src`; the app authenticates against the YALA backend (`/auth/login/`, OTP endpoints) |
| 126–128 | "Monitoring: Sentry, Datadog"; "CDN: Cloudflare" | No Sentry/Datadog references in `rider-app/src` — verify before claiming |
| 199–200 | Icon fix "included in rider-v1.0-iconfix … iconfix7" | Only `iconfix10` produced a successful build/upload; `iconfix` … `iconfix9` all failed |

Recommendation: keep the document's structure, replace those claims with verified facts before the resubmission text is finalised. I have **not** edited it — it is a submission artefact and needs your approval.

---

## 7. Blocked on access (needs you)

| Need | Why | Unblock |
|---|---|---|
| GitHub token / `gh auth login` | `gh` is installed but **not authenticated**; dispatch is a write operation (anonymous reads work, dispatch does not) | `gh auth login` or a PAT with `workflow` + `actions:read` |
| Artifact download (IPA inspection) | The Actions artifacts API returns **401** anonymously, so I cannot extract `Payload/App.app/Assets.car` / `AppIcon60x60@2x.png` to prove the icon inside the binary | same token |
| App Store Connect | I cannot read the Resolution Center text, the processed-build list, or screenshot the icon in ASC | App Manager access, or you paste the rejection text / send an ASC screenshot once the new build is attached |

Until then, the icon is verified at source and build-tag level only (§1); it cannot be verified **inside the uploaded IPA** or **in App Store Connect**.

---

## 8. Not done (per your instruction)

* No resubmission to Apple, no version submitted, no App Store Connect change.
* No functional change to Rider or Driver — only the four `MARKETING_VERSION` lines.
* YALA Delivery, the Admin Dashboard and the production website were not touched.


