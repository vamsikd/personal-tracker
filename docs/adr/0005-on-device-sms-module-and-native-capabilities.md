# ADR-0005: On-Device Android SMS Reader Module & Batched Native Capabilities

- **Status:** Accepted
- **Date:** 2026-12-06
- **Scope:** apps/mobile
- **Related BoW:** [08-native-sms-notifications-foundation.md](../../apps/mobile/docs/bow/08-native-sms-notifications-foundation.md)
- **Supersedes / Superseded By:** None (extends [ADR-0002](0002-mobile-app-architecture.md) native stack)

## Context

`BOW-02` (Expense Tracker + On-Device SMS Review Queue) and `BOW-06` (Biometric & Device PIN App Lock) require native Android capabilities that are not yet compiled into our Expo Dev Client APK:
1. **On-device Android SMS inbox reading (`READ_SMS`)** to extract bank/UPI transaction candidates strictly locally without uploading raw SMS to Firestore or third-party APIs ([01-security-model.md §5](../arch/01-security-model.md)).
2. **Outbound local notifications** so the app can notify the user on-device when new review items or reminders are ready (₹0 Spark — no Firebase Blaze / FCM server required).
3. **Native date/time picker** (`@react-native-community/datetimepicker`, already approved in `ADR-0002`) and **Biometric / Device PIN authentication** (`expo-local-authentication` for `BOW-06`).

On Expo Dev Client, every new native module requires rebuilding the Android APK on EAS Cloud (free tier build quota). Meanwhile, third-party React Native SMS npm packages (e.g., `react-native-get-sms-android`) are unmaintained, target the legacy RN Architecture and older Android Gradle Plugin versions, and introduce unnecessary supply-chain risk for sensitive financial SMS.

## Decision

Batch all planned Phase 1 native Android capabilities into a single native foundation update and EAS Dev Client rebuild:

1. **First-Party Local Kotlin Expo Module (`apps/mobile/modules/sms-reader`):**
   - Implement an auditable ~70-line local Expo Module using `expo-modules-core` (Expo SDK 58 Modules API) and Android's `Telephony.Sms.Inbox.CONTENT_URI` via `ContentResolver`.
   - Expose a narrow Promise API (`getPermissionStatus()`, `requestPermission()`, `readInboxSince(sinceMs, limit)`) returning only `{ id, address, body, dateMs }` strictly in-memory on-device.
   - Declare `android.permission.READ_SMS` in the module's `AndroidManifest.xml`, requested **only** when the user explicitly opts in and holds `owner` or `editor` permission (never requested for `'viewer'`).
2. **Outbound Local Notifications Only (`expo-notifications`):**
   - Install `expo-notifications` (official Expo SDK 58 package) for on-device local alerts (e.g., review queue nudges, daily reminders) using Android's standard `POST_NOTIFICATIONS` permission and a dedicated Android notification channel.
   - Defer Android `NotificationListenerService` (inbound reading of third-party app push notifications) unless a future gap proves SMS + future Phase 2 Gmail matching insufficient.
3. **Batch Planned Native Packages in One EAS Build:**
   - Install `@react-native-community/datetimepicker` (for `BOW-02` expense forms) and `expo-local-authentication` (for `BOW-06` local unlock gate) together so both `BOW-02` and `BOW-06` can be built and iterated entirely via Metro hot-reload without additional EAS builds.
4. **Thin Core Wrappers (`src/core/sms/` & `src/core/notifications/`):**
   - Wrap native calls behind typed TypeScript interfaces with safe non-Android / Jest fallbacks and ESLint-compliant boundaries so feature modules never couple directly to native bridge internals.

## Alternatives Considered

### Option A: Third-Party npm SMS Package (e.g., `react-native-get-sms-android`)
- **Pros:** Avoids writing Kotlin code directly.
- **Cons / Why Rejected:** Unmaintained for years, lacks AGP 8+ `namespace` and RN 0.88 New Architecture / Kotlin 2.2 compatibility, and grants third-party native code access to financial SMS and OTPs.

### Option B: Include Android `NotificationListenerService` in Phase 1
- **Pros:** Captures push notifications from UPI apps that do not send bank SMS.
- **Cons / Why Rejected:** Requires invasive OS-level **Notification Access** permission (warning users the app can read all notifications including personal messages) and an always-bound background service. Indian banks already send SMS for the vast majority of debit/credit/UPI transactions; SMS + optional Phase 2 Gmail matching avoids this permission friction.

### Option C: Install Each Native Package Separately Inside `BOW-02` and `BOW-06`
- **Pros:** Strictly defers `expo-local-authentication` until `BOW-06` starts.
- **Cons / Why Rejected:** Spends multiple EAS free-tier Android builds and forces re-sideloading the Dev Client APK across phones twice.

## Consequences

### Positive
- Zero third-party native code reads sensitive financial SMS; the entire native SMS bridge is ~70 lines of first-party Kotlin under `apps/mobile/modules/sms-reader`.
- Guaranteed Expo SDK 58 / RN 0.88 / Kotlin 2.2 compatibility via Expo Modules API.
- One single EAS Dev Client build unlocks all of `BOW-02` (Expense Tracker + SMS Review Queue) and `BOW-06` (Biometric App Lock).
- Remains strictly **₹0** (no Firebase Blaze, no FCM backend, no paid SDKs).

### Negative / Trade-offs
- Adds a small local Kotlin module (`apps/mobile/modules/sms-reader/android/`) that must remain compatible across future Expo SDK upgrades.
- On Android 13+ sideloaded APKs, users must allow *Restricted Settings* once in Android App Info before granting `READ_SMS` (documented in `docs/runbooks/apk-build-sideload.md`).

### Guardrails & Follow-ups
- Never log, persist to Firestore, or transmit raw SMS bodies returned by `modules/sms-reader` (`docs/arch/01-security-model.md` §5).
- Verify `expo prebuild --platform android --clean` (or EAS Android `development` build) compiles cleanly with all 4 native additions and passes `pnpm verify`.
- Update `apps/mobile/docs/bow/06-biometric-and-pin-app-lock.md` once `expo-local-authentication` is installed so `BOW-06` no longer waits on a native rebuild.
