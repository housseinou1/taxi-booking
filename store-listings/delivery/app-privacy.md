# Yala Delivery — App Privacy (nutrition labels)

Fill these answers in App Store Connect → App Privacy. Basis: the courier app
collects only what the delivery workflow requires; no ads, no tracking across
other companies' apps, no data sale.

## Data collected (linked to the user)

| Data type | Collected | Purpose | Linked |
|---|---|---|---|
| Contact info — email, name, phone | Yes | Account auth + delivery ops | Yes |
| Location — precise location | Yes | Task assignment, live courier tracking during active deliveries | Yes |
| Photos or videos | Yes | Proof-of-delivery photos, document uploads | Yes |
| Identifiers — user ID | Yes | Account, driver/courier profile | Yes |
| Financial info — payment/wallet data | Yes | Courier earnings & payouts via approved electronic providers | Yes |
| User content — messages | Yes | Customer–courier delivery messages if enabled | Yes |
| Diagnostics — crash & performance | Yes | Stability monitoring | Yes |

## Declarations

- **Tracking (ATT):** the app does **not** track users across other companies' apps/websites → no AppTrackingTransparency prompt needed.
- **Data used for tracking:** None.
- **Data sold to third parties:** No.
- **Advertising:** None (no ad networks, no ad ID usage).
- **Encryption export:** `ITSAppUsesNonExemptEncryption = false` already declared in Info.plist (standard HTTPS/TLS only) → answer "No" to non-exempt encryption.
- **Government ID:** courier national-ID documents are collected for verification — declare under "Government ID" / identity docs if the questionnaire offers it; purpose = account verification.
