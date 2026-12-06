# BOW-08: Native Android Capabilities Foundation (SMS Reader, Notifications & Biometrics)

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** N/A (native platform foundation governed by [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md))
- **Related ADRs:** [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md)
- **Created:** 2026-12-06
- **Last Updated:** 2026-12-06

## Session Handoff (Resume Here)

- **Last Completed:** Completed all `BOW-08` phases — authored `ADR-0005`, installed `expo-notifications@~58.1.11`, `@react-native-community/datetimepicker@9.2.1`, and `expo-local-authentication@~58.0.3`, built local Kotlin Expo Module `apps/mobile/modules/sms-reader`, wired `@/core/sms` and `@/core/notifications` with ESLint boundary rules and Jest tests, built and sideloaded EAS Android `development` Dev Client APK (`edb6d21c-9bc9-4a11-b652-1a6eb29c1e4c`), verified local notifications on a physical Android phone, added the reusable `Toggle` primitive, `Notifications` settings screen, monochrome white `PT` notification icon (`assets/notification-icon.png`), member profile `photoUrl` + `displayName` persistence/rendering (Play Store–style circular ring in `Avatar`), and documented Google Play Protect `READ_SMS` `adb` sideload guidance.
- **Next Immediate Step:** Begin `BOW-02` (Expense Tracker + On-Device SMS Review Queue) following the `new-module` skill (PRD spec first, including in-app SMS scan modes `Off` | `Manual scan only` | `When I open the app`).
- **Open Blockers / Decisions:** None — `BOW-08` is complete. Note that the new monochrome `assets/notification-icon.png` will compile into native `res/drawable` on the next APK build (e.g., `preview` after `BOW-02`).

## Goal & Definition of Done

Install, wire, and verify all Phase 1 native Android capabilities upfront in a single EAS Dev Client rebuild—a first-party local Kotlin SMS inbox reader (`modules/sms-reader`), outbound local notifications (`expo-notifications`), native date picker (`@react-native-community/datetimepicker`), and biometric/PIN unlock (`expo-local-authentication`)—so `BOW-02` and `BOW-06` can iterate via Metro hot-reload with zero further native builds.

- [x] `ADR-0005` authored and linked in `docs/book-of-work.md`
- [x] `expo-notifications`, `@react-native-community/datetimepicker`, and `expo-local-authentication` installed at Expo SDK 58 compatible versions and configured in `apps/mobile/app.config.ts`
- [x] Local Kotlin Expo Module `apps/mobile/modules/sms-reader` implemented (`Telephony.Sms.Inbox` read-only query since timestamp + `READ_SMS` permission manifest + TypeScript bridge)
- [x] Typed core wrappers `src/core/sms/` (with strict role/privacy guards) and `src/core/notifications/` (Android channel setup, permission check, local schedule/send helpers) covered by Jest unit tests
- [x] `pnpm verify` passes cleanly and `expo prebuild --platform android` generates valid Android native project with `sms-reader` autolinked
- [x] Fresh EAS Android `development` APK built, sideloaded onto physical Android phone, and local notification + UI verified end-to-end (SMS runtime UX flows into `BOW-02`)
- [x] `git status` verified clean with zero exposed secrets and commits authored with GitHub `noreply` email

## Task Breakdown

### Phase 1: Packages, Expo Config & Local Kotlin SMS Module

- [x] Author `docs/adr/0005-on-device-sms-module-and-native-capabilities.md` and register `BOW-08` in `docs/book-of-work.md`
- [x] Install Expo SDK 58 compatible versions of `expo-notifications`, `@react-native-community/datetimepicker`, and `expo-local-authentication`
- [x] Configure `expo-notifications` and `expo-local-authentication` plugins in `apps/mobile/app.config.ts`
- [x] Create local Kotlin Expo Module `apps/mobile/modules/sms-reader/` (`expo-module.config.json`, `android/build.gradle`, `android/src/main/AndroidManifest.xml`, `android/src/main/java/com/vamsikd/personaltracker/smsreader/SmsReaderModule.kt`, and TypeScript entrypoint `index.ts`)

### Phase 2: Core Wrappers, Privacy Guards & Unit Tests

- [x] Implement `apps/mobile/src/core/sms/` wrapping `sms-reader` with `canUseSmsIngestion(permission)` guardrail (blocks `'viewer'` / `'none'`), safe Android permission check/request, and `readSmsInboxSince()`
- [x] Implement `apps/mobile/src/core/notifications/` wrapping `expo-notifications` with foreground handler, Android default channel setup, permission check/request, and `sendLocalNotification()`
- [x] Add Jest unit tests for `src/core/sms/` and `src/core/notifications/` (verifying privacy role guards, non-Android graceful fallbacks, and safe parameter clamping)
- [x] Update `apps/mobile/docs/bow/06-biometric-and-pin-app-lock.md` noting `expo-local-authentication` is now pre-installed

### Phase 3: Verification, EAS Dev Client Build & Device Check

- [x] Run `pnpm verify` (typecheck, ESLint + boundaries, Jest, gitleaks) and verify Expo Android autolinking (`npx expo-modules-autolinking resolve -p android`)
- [x] Build fresh EAS Android `development` APK (`eas build --platform android --profile development`), sideload, and verify local notification firing + `Notifications` toggle + circular `Avatar` profile photo on physical device

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-06 | `ADR-0005` & `BOW-08` initialized | Pass | Batched local Kotlin `sms-reader`, `expo-notifications` (outbound only), `datetimepicker`, and `expo-local-authentication`. |
| 2026-12-06 | `pnpm verify` + `expo-modules-autolinking resolve -p android` | Pass | `tsc --noEmit`, ESLint + boundaries (0 warnings), Jest 8/8 suites (34/34 tests), `gitleaks` 0 leaks; Android autolinking discovered `sms-reader` (`SmsReaderModule`), `expo-notifications@58.1.11`, and `expo-local-authentication@58.0.3`. |
| 2026-12-06 | EAS Android `development` Dev Client build (`edb6d21c-9bc9-4a11-b652-1a6eb29c1e4c`) + physical device test | Pass | APK compiled cleanly with local Kotlin `sms-reader`, `expo-notifications`, `datetimepicker`, and `expo-local-authentication`; sideloaded and verified local notification delivery, `Toggle` (`Notifications` screen), and circular `Avatar` profile photo via Metro. |
| 2026-12-06 | Final `pnpm verify` (post-cleanup, `Toggle`, `notification-icon.png`, profile photo & displayName sync) | Pass | `tsc --noEmit`, ESLint + boundaries (0 warnings), Jest 8/8 suites (35/35 tests), `gitleaks` 0 leaks. |

## Key Decisions & Notes

- **Why a local Kotlin Expo Module instead of an npm SMS package:** Unmaintained RN SMS packages break on Expo SDK 58 / RN 0.88 / AGP 8+ and expose financial SMS to third-party native binaries. A ~70-line first-party Kotlin Expo Module is auditable, compiles natively with `expo-modules-core@58.x`, and keeps 100% of SMS data on-device.
- **Outbound notifications only for Phase 1:** `expo-notifications` handles local review/reminder alerts; Android `NotificationListenerService` is intentionally deferred per `ADR-0005`.
- **Single EAS rebuild:** Batching `datetimepicker` (`BOW-02`) and `expo-local-authentication` (`BOW-06`) avoids spending extra EAS free-tier builds later. The monochrome white `PT` notification small icon (`assets/notification-icon.png`) is wired in `app.config.ts` and will bake into the next APK build without spending a separate EAS build now.
- **Play Protect Enhanced Fraud Protection (`READ_SMS`):** Documented USB `adb install -r` in `docs/runbooks/apk-build-sideload.md` so daily-driver Android devices keep Play Protect ON while sideloading `READ_SMS`-enabled APKs.
- **Member profile photos & display names:** Persisted `photoUrl` alongside `displayName` on `members/{uid}` (with automatic launch backfill and Firestore denormalization onto `shareInvites` / `moduleGrants` so member lists show names and circular photos without relaxing `/members` security rules).
