# YALA Rider iOS — APNs Integration Plan

**Status:** Plan only. No backend code, configuration, or deployment was changed.
**Scope:** YALA Rider (`com.yala.rider.mr`) only. YALA Driver, Delivery, Admin and payments are out of scope.

## 1. Problem confirmed by the audit

- iOS registers an **APNs device token** through `@capacitor/push-notifications`
  (`frontend/src/native/push.js`, `device_type: "ios"`).
- The backend push path is **Firebase Cloud Messaging only**:
  `backend/taxi/notifications/push.py` calls `firebase_admin.messaging.send(... token=fcm_token ...)`.
- There is no APNs provider (`api.push.apple.com`) and no Firebase iOS SDK in the Rider Podfile.
- Therefore an APNs token stored with `device_type="ios"` cannot be delivered by the current sender.
  Push notifications are **not functional on iOS** until one of the options below is implemented.

## 2. Options

### Option A — Direct APNs (recommended)

Backend sends directly to APNs using a token-based `.p8` key.

**Advantages:** no new third-party SDK in the app, no Firebase dependency on iOS, reuses the existing
`DeviceToken` model, full control of payloads and invalid-token handling, smaller app binary.

**Costs:** backend implementation, APNs credentials, HTTP/2 client, environment routing.

### Option B — Firebase iOS SDK

Add Firebase Messaging to the Rider iOS app so the app registers an FCM token that the existing
backend can deliver through Firebase (with the APNs key uploaded to Firebase).

**Advantages:** reuses the current backend sender.

**Costs:** new pod, `GoogleService-Info.plist`, Firebase privacy manifest, larger binary, third-party
SDK review, duplicate token concepts, and a second credential store.

**Recommendation:** **Option A**, implemented behind a feature flag and canary rollout.

## 3. Direct APNs design (future implementation)

### 3.1 Credentials

- APNs **Auth Key** (`.p8`) created in Apple Developer → Keys, with the APNs capability.
- Key ID + Team ID `9W9SYFZ94S` + bundle ID `com.yala.rider.mr`.
- Store the key only in the production secret manager; never in Git, CI logs, the app bundle or tickets.
- Support rotation: two key IDs accepted during a rotation window; revoke the old key after cutover.
- Separate sandbox and production usage from the same key (APNs host differs by device environment).

### 3.2 Device token model

Reuse `backend/taxi/notifications/models.py::DeviceToken` (already has `platform`, `app_type`,
`is_active`) and add, in a future migration:

- `environment` (`sandbox` | `production`) — supplied by the app build.
- `last_seen_at`, `last_error`, `invalidated_at` for lifecycle management.
- Unique constraint on `token` (already enforced by update-or-create behaviour).

Never log full tokens; store a SHA-256 fingerprint for support and audit.

### 3.3 Sender module (future)

A new `notifications/apns.py` with:

- ES256 JWT signed with the `.p8` key; cache the token for < 55 minutes.
- HTTP/2 POST to `https://api.push.apple.com/3/device/<token>` (production) or
  `https://api.sandbox.push.apple.com/3/device/<token>` (sandbox).
- Headers: `apns-topic: com.yala.rider.mr`, `apns-push-type: alert|background`,
  `apns-priority: 10|5`, `apns-collapse-id` per ride for replacement semantics,
  `apns-expiration` for stale ride events.
- Payload: `aps.alert.title/body`, `aps.sound`, `aps.badge`, `content-available` for silent updates,
  plus the existing custom data (`type`, `ride_id`, `deep_link`) used by
  `frontend/src/native/push.js::getRouteFromNotification`.
- Route by `device_type`: `ios` → APNs, `android` → existing FCM path.
- Handle `410 Unregistered` and `400 BadDeviceToken` by deactivating the token;
  retry `429`/`5xx` with exponential backoff and jitter; circuit-break on sustained failures.
- Idempotency: one logical event → at most one alert; use `apns-collapse-id` to prevent
  duplicate cancellation/arrival banners if the same event is emitted twice.

### 3.4 Registration contract (future)

The iOS app should send its APNs environment with the token:

```json
{ "token": "<apns-token>", "device_type": "ios", "environment": "production", "app_type": "rider" }
```

The app derives `environment` from its build configuration (`DEBUG` → sandbox, Release/TestFlight →
production). The current registration endpoint must be extended to persist it; no backend change is
made by this preparation task.

## 4. Security requirements

- Least-privilege access to the APNs key; no key material in the repository or CI artifacts.
- Redact tokens and JWT material from logs; alert on repeated auth failures.
- Rate-limit sends per user/device; never allow user-controlled payload injection.
- Validate `deep_link` server-side against an allow-list of internal routes before sending.
- Audit admin-triggered notifications.
- Keep the feature flag off until sandbox and TestFlight acceptance pass.

## 5. Test plan (before any production enablement)

1. Sandbox device: token registration, foreground/background/killed delivery, tap routing.
2. TestFlight production build: same matrix with production APNs.
3. Invalid/expired token: sender deactivates the row, no retry storm.
4. Ride lifecycle: accepted, arriving, arrived, started, completed, cancelled, chat message.
5. Duplicate suppression: one banner per cancellation/arrival event.
6. Silent push (`content-available`) does not create duplicate alerts.
7. Rate limit and APNs 429/5xx behaviour.
8. Logs contain no raw tokens or private key material.

## 6. Rollout and rollback

- Feature flag per platform; enable for internal testers first.
- Monitor delivery failures, invalid-token rate, APNs latency and duplicate-notification reports.
- Rollback: disable the APNs sender and fall back to no push (in-app WS/poll still works);
  no app update required.

## 7. What this task did **not** do

- No backend file, migration, environment variable or deployment was changed.
- No production credential was created or stored.
- No app code was changed to send an `environment` field yet (backend must accept it first).
- iOS readiness was limited to the push entitlement and CI verification described in
  `APPLE_COMPLIANCE_CHECKLIST.md`.
