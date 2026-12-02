# YALA Driver iOS — Encryption / Export Compliance Verification

**App:** YALA Driver — `com.yala.driver.mr`
**Build verified:** **1.0.0 (21)**, built from commit `4174d6ea`
**Date:** 2026-12-02
**Method:** read-only source audit at the exact build commit. **Nothing was modified, rebuilt or resubmitted.**

---

## 1. Conclusion

**YALA Driver implements no cryptographic algorithms of its own and uses no third-party encryption
libraries.** Its only encryption is (a) **standard HTTPS/TLS and WSS** for data in transit, provided by iOS
`NSURLSession`/WebKit, and (b) **iOS Keychain / Data Protection** for storing session tokens, through Apple's
`Security` framework (via Capacitor's secure-storage plugin). Biometric gating uses Apple's
`LocalAuthentication`.

➡️ For Apple's App Encryption Documentation this is **exempt encryption**:
**"Yes — the app uses encryption, but only standard encryption provided by Apple's operating system and
standard HTTPS/TLS."** Equivalent to `ITSAppUsesNonExemptEncryption = NO`. No CCATS / self-classification
report is required.

---

## 2. Evidence (all verified at `4174d6ea`)

| Check | Result |
|---|---|
| Custom crypto in app code (`crypto.subtle`, `getRandomValues`, AES/RSA/HMAC implementations) | **none found** |
| Third-party crypto libraries (`CryptoJS`, `node-forge`, `tweetnacl`, `libsodium`, `sjcl`, `jsencrypt`, `bcrypt`, `argon2`) | **none found** |
| Native iOS pods with crypto engines | none — only Capacitor core/plugin pods (App, Camera, Geolocation, Haptics, Network, Preferences, Push, Splash, background-geolocation, native-audio) + biometric + secure-storage |
| Token storage | `capacitor-secure-storage-plugin` → **iOS Keychain** — used in `frontend/src/auth/session.js`, `frontend/src/native/storage.js` (Apple `Security` framework) |
| Biometrics | `capacitor-native-biometric` → **LocalAuthentication / Secure Enclave** (Apple frameworks) |
| API transport | `frontend/src/apiConfig.js`: `DEFAULT_PRODUCTION_API_URL = "https://www.yalataxi.live"`, candidates `https://api.yalataxi.live`, `https://yalataxi.live` |
| WebSocket transport | `wss://www.yalataxi.live/ws/rides/`, `wss://api.yalataxi.live/ws/rides/`, same for `/ws/deliveries/` — **no `ws://`** |
| Plaintext HTTP endpoints in app code | **none** (only SVG `xmlns` URIs and `startsWith("http://")` string guards) |
| App Transport Security | **no `NSAppTransportSecurity` exceptions** in the Driver `Info.plist` → ATS defaults enforced (TLS required, no arbitrary loads) |
| `ITSAppUsesNonExemptEncryption` in Driver `Info.plist` | **absent** (the Rider `Info.plist` contains `<false/>`) — see §4 |

---

## 3. Answers to select in App Store Connect

Path: *App Store Connect → YALA Driver → App Information → App Encryption Documentation* (or the build's
**Manage Compliance** prompt for build 21).

| Apple's question | Select |
|---|---|
| “Does your app use encryption?” | **Yes** (HTTPS/TLS + Keychain are still encryption) |
| “Does your app implement proprietary or third-party encryption algorithms?” | **No** |
| “Is your app's encryption limited to standard encryption provided by the operating system / industry-standard HTTPS-TLS?” | **Yes** |
| Export compliance category | **Exempt** — standard iOS/OS encryption and HTTPS/TLS only |
| CCATS / self-classification report required? | **No** |

**Algorithms to list if the form asks for specifics** (all supplied by iOS, none implemented by YALA code):

* **TLS 1.2 / 1.3** with ECDHE key exchange and AES-128/256-GCM or ChaCha20-Poly1305 (HTTPS + WSS)
* **AES-256** — iOS Data Protection / Keychain encryption of stored credentials
* **SHA-256** — hashing inside TLS and Keychain integrity
* **Secure Enclave / LocalAuthentication** — biometric gate for stored credentials
* Signing/hash of network payloads is handled by the TLS stack; the app adds no bespoke cryptography

---

## 4. Two things to be aware of (no action taken)

1. **`ITSAppUsesNonExemptEncryption` is missing from the Driver `Info.plist`.** That is why App Store Connect
   asks the export-compliance question for build 21 while Rider is already answered. The correct answer for
   build 21 can be given in App Store Connect manually (see §3). For *future* Driver builds the key should be
   added as `<key>ITSAppUsesNonExemptEncryption</key><false/>` — **not done now**, because it would require a
   rebuild, which you excluded.
2. **`pdfjs-dist` is present in the bundle graph** — imported only by
   `frontend/src/admin/ceoSignature/CeoSignatureStampCenter.js` (an Admin-only screen, not reachable from any
   Driver flow). pdf.js contains a JavaScript implementation of AES/RC4 used to open **password-protected PDF
   files**. It is not used for any YALA data, credentials or messages. Declaring “no third-party encryption
   libraries used by the app's features” is accurate; if you want a completely clean inventory for a future
   build, that Admin-only module can be excluded from the Driver bundle (separate decision, needs a rebuild).

---

## 5. What was not done

* No source change, no `Info.plist` edit, no rebuild, no re-upload, no resubmission.
* This verification is based on the source at commit `4174d6ea`, which is the commit build **21** was produced
  from (workflow run #21, tag `driver-v1.0.0-b21`).
