# BOW-09: Native Android Enhancements & Compact Release APK (Background SMS, Clipboard, Notification Icon & R8)

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** [02-expenses.md](../specs/02-expenses.md)
- **Related ADRs:** [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md), [ADR-0006](../../../../docs/adr/0006-shared-firestore-sms-review-queue.md)
- **Created:** 2026-12-07
- **Last Updated:** 2026-12-08

## Session Handoff (Resume Here)

- **Last Completed:** Implemented all 4 native enhancements (`RECEIVE_SMS` `BroadcastReceiver` + `Instant` SMS mode & stacked Settings buttons, `expo-clipboard` 1-tap `Source SMS` Copy, monochrome `PT` `notification_icon` reuse, and `expo-build-properties` R8 + `arm64-v8a`), verified on physical Android phone via EAS `development` Dev Client APK, and shipped iterative SMS parser, transaction timestamp (`transactionAt`), inline In Review pickers, top-right Notification Center, Home/Insights UX & Payment Source drill-down, IndusInd Bank support, and SOLID/DRY refactors. Deployed updated `firestore.rules` live (`personal-tracker-7ae26`).
- **Next Immediate Step:** Trigger the compact `preview` Android release APK build on EAS Cloud (`eas build --platform android --profile preview`), sideload onto physical Android phones, and mark `BOW-09` Done once verified.
- **Open Blockers / Decisions:** None (`apps/mobile/assets/notification-icon.png` is already committed in the repo).

## Goal & Definition of Done

Batch all deferred native Android improvements into a single EAS Cloud build—adding instant background `RECEIVE_SMS` bank alert detection, 1-tap `expo-clipboard` copy on `Source SMS`, the custom monochrome `PT` Android notification icon, and a compact ~30–40 MB `arm64-v8a` R8-shrunk daily-driver APK (replacing the ~200 MB 4-ABI dev-client APK for family phones)—strictly within our **₹0 infrastructure budget**.

- [x] `pnpm verify` passes (type-check, lint + boundaries, tests, gitleaks)
- [x] `git status` verified clean with zero exposed secrets
- [ ] Tested end-to-end on physical Android device (instant incoming bank SMS notification, 1-tap Copy on `Source SMS`, custom `PT` notification status-bar icon, and compact release APK sideload)

## Task Breakdown

### Phase 1: Native Modules & Clipboard UX

- [x] Extend `apps/mobile/modules/sms-reader` with an Android `RECEIVE_SMS` `BroadcastReceiver` (opt-in gated) to detect incoming bank SMS immediately and surface a local notification / trigger review queue sync
- [x] Install `expo-clipboard` and add a silent 1-tap Copy icon button + brief `"Copied"` feedback next to the `Source SMS` label in `ExpenseEntryScreen.tsx`
- [x] Wire `assets/notification-icon.png` (monochrome white `PT` emblem) in `app.config.ts` `expo-notifications` plugin config (verified already configured; reuse `notification_icon` drawable in native `RECEIVE_SMS` alerts)

### Phase 2: Compact Release APK & Sideload Verification

- [x] Configure `expo-build-properties` (`enableMinifyInReleaseBuilds: true`, `enableShrinkResourcesInReleaseBuilds: true`, `buildArchs: ['arm64-v8a']`) and `modules/sms-reader/android/consumer-rules.pro` (~35–45 MB target)
- [ ] Run `expo prebuild --platform android --clean`, verify `pnpm verify` + `pnpm --filter mobile test:rules`, cut the EAS Android APK, and verify sideload on family Android phones
- [x] Update `docs/runbooks/apk-build-sideload.md` with the compact release APK install steps

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-07 | `BOW-09` logged in backlog | Pass | Batched all post-`BOW-02` native Android additions into one planned EAS build. |
| 2026-12-07 | `expo prebuild --platform android --clean --no-install` | Pass | Verified `reactNativeArchitectures=arm64-v8a`, `enableMinifyInReleaseBuilds=true`, `enableShrinkResourcesInReleaseBuilds=true`, `drawable-*/notification_icon.png`, and `personaltracker` scheme. |
| 2026-12-07 | `pnpm verify` & `pnpm --filter mobile test:rules` | Pass | `tsc --noEmit`, `eslint .` (`0` errors / `0` warnings), Jest (`17/17` suites, `108/108` tests), `gitleaks` (`0` leaks), and Firestore rules (`6/6`). |
| 2026-12-08 | `pnpm verify` & `pnpm --filter mobile test:rules` | Pass | Post-UI/SMS/Notification Center & SOLID/DRY refactors: `tsc --noEmit`, `eslint .` (`0` errors / `0` warnings), Jest (`18/18` suites, `119/119` tests), `gitleaks` (`0` leaks), and Firestore rules (`6/6`). |

## Key Decisions & Notes

- Batching `RECEIVE_SMS`, `expo-clipboard`, monochrome notification icon, and R8/`arm64-v8a` shrinking avoids spending multiple free-tier EAS Cloud builds and minimizes APK re-sideloads across family phones.
