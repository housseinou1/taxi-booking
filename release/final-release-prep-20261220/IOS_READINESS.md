# YALA TECHNOLOGIES – MAURITANIA SUARL
## iOS Applications — Production Readiness Report

**Date:** 20 December 2026
**Prepared for:** Founder & CEO
**Deployment status:** **Awaiting CEO authorization. No production release submitted.**

---

## 1. Scope verified

| Item | Status |
|---|---|
| CI/CD workflows | ✅ `ios-rider.yml`, `ios-driver.yml`, `ios-delivery.yml`, `ios-app-store-submit.yml` fully provisioned (build → sign → upload) |
| Required secrets (per app) | ⚠️ **Cannot verify from this workstation** — `gh` CLI not authenticated. Required per app: `APPLE_TEAM_ID`, `ASC_ISSUER_ID`, `ASC_KEY_ID`, `ASC_PRIVATE_KEY_BASE`, `IOS_DISTRIBUTION_CERT_BASE`, `IOS_DISTRIBUTION_CERT_PASSWORD`, `IOS_KEYCHAIN_PASSWORD`, `IOS_*_PROFILE_NAME`, `IOS_*_PROVISIONING_PROFILE_BASE`. Verify via `gh secret list` — never print values |
| Update detection | ✅ Backend-driven version check + App Store listing cross-check; `openAppStore()` deep-links to the correct listing (no bypass of Apple install flow) |
| Account deletion (5.1.1(v)) | ✅ Discoverable Delete account entry added to the rider menu + verified deletion pipeline (now running through lifecycle safeguards server-side) |
| Installed versions | Rider 1.4.6 · Driver 1.4.5 · Delivery 1.0.7 (per Xcode project configs) |

## 2. YALA Rider — App Store Guideline 2.1 resolution package

Rejection recorded: **Guideline 2.1 – Information Needed, build 32 (1.0.0)**.
Apple needs submission metadata — not a code change:

1. **Working test account** — phone/email + password tested end-to-end (CEO to supply or approve a reviewer account).
2. **Screen recording** — real iPhone, full booking workflow.
3. **Review notes** — Mauritania-only service, ride flow explanation, account-deletion method (in-app entry now present → web-verified flow), support contact.
4. **Exact Resolution Center text** — CEO must copy the full message from App Store Connect so each point is answered.

Prior concern 5.1.1(v) (in-app deletion discoverability) is addressed by the new rider-menu entry.

## 3. TestFlight preparation

1. `gh auth login`, verify the 9–10 secrets per workflow exist (presence only).
2. `workflow_dispatch` each iOS workflow → builds land in TestFlight.
3. Internal testing group → external beta per app.
4. Rider resubmission: new build + §2 package answers.

## 4. Remaining gates

- ⛔ No macOS/Xcode on this workstation — builds run via GitHub Actions runners only.
- ⛔ Secrets existence unverified until `gh auth login` (CEO/DevOps action).
