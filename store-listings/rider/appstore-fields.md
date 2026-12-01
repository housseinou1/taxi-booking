# Yala Rider — App Store Connect Fields

Bundle ID: `com.yala.rider.mr` · Version: `1.0.0` (iOS)

## Names & text

| Field | Value | Limit |
|---|---|---|
| App name | Yala Rider | 30 |
| Subtitle (EN) | Book rides in Mauritania | 30 |
| Subtitle (FR) | Réservez des trajets | 30 |
| Subtitle (AR) | احجز رحلاتك | 30 |
| Promotional text (EN) | Book safe, affordable rides across Mauritania — real-time driver tracking, electronic payments, and pickup, destination and stops in a few taps. | 170 |
| Promotional text (FR) | Réservez des trajets sûrs et abordables en Mauritanie — suivi du chauffeur en temps réel, paiements électroniques, départ, destination et arrêts en quelques gestes. | 170 |
| Promotional text (AR) | احجز رحلات آمنة وميسورة في موريتانيا — تتبع مباشر للسائق ومدفوعات إلكترونية ونقطة انطلاق ووجهة ومحطات بلمسات قليلة. | 170 |
| Keywords | taxi,ride,mauritanie,nouakchott,trajet,vtc,course,transport,yala,rider | 100 |
| Category | Travel (primary) · Transportation (secondary) | — |
| Age rating | 4+ | — |

## URLs

| Field | Value |
|---|---|
| Privacy policy | https://yalataxi.live/privacy |
| Support | https://yalataxi.live |
| Marketing | https://yalataxi.live |
| Account deletion | https://yalataxi.live/account-deletion/ |

## App Review information

- **Sign-in:** provide Apple review with a demo rider account (email + password) from the credentials vault; create one if none exists.
- **Demo flow:** sign in → enter pickup + destination (+ optional stops) → Continue → fare review → confirm ride → tracking. Note that ride completion requires a driver counterpart; the review note should explain the sandbox/demo ride can be driven by the seeded demo driver account.
- **Contact:** support@yalataxi.live · +222 22 11 43 73
- **Notes:** location is used for pickup suggestion and ride tracking while the app is in use; payments are electronic only (Bankily, Masravi, Sedad, card) — no cash; no account is needed to read the privacy policy or request account deletion.

## Release settings

- Availability: Mauritania only (primary market); widen only on CEO request.
- Release: **Manual** — release after Apple approval, coordinated by the CEO.
- Pricing: Free.
- **Submission gate:** do NOT submit until a physical-device Rider→Driver ride completes end-to-end (dispatch verified).

## Screenshot order (App Store)

Use `store-assets/apple/` generated copies (1290×2796 iPhone / 2064×2752 iPad):

1. home — pickup/destination booking screen
2. vehicles — ride-type selection
3. tracking — live driver tracking
4. safety — SOS / safety features
