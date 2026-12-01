# Yala Rider — App Privacy (nutrition labels)

Fill these answers in App Store Connect → App Privacy. Basis: the rider app
collects only what booking and safety require; no ads, no cross-app tracking,
no data sale.

## Data collected (linked to the user)

| Data type | Collected | Purpose | Linked |
|---|---|---|---|
| Contact info — email, name, phone | Yes | Account auth + ride ops | Yes |
| Location — precise location | Yes | Pickup suggestion, live ride tracking | Yes |
| Identifiers — user ID, device ID | Yes | Account, push notifications | Yes |
| Financial info — payment data | Yes | Electronic fares via approved providers (Bankily, Masravi, Sedad, card) | Yes |
| User content — messages | Yes | Rider–driver trip messages if enabled | Yes |
| Usage data — saved places, ride history | Yes | Booking convenience + receipts | Yes |
| Diagnostics — crash & performance | Yes | Stability monitoring | Yes |

## Declarations

- **Tracking (ATT):** the app does **not** track users across other companies' apps/websites → no AppTrackingTransparency prompt needed.
- **Data used for tracking:** None.
- **Data sold to third parties:** No.
- **Advertising:** None.
- **Encryption export:** `ITSAppUsesNonExemptEncryption = false` declared in Info.plist → answer "No".
- **Location:** foreground/when-in-use only for rider pickup + tracking — the rider app does not run background location (UIBackgroundModes = remote-notification only).
