# BOW-09: Native Android Enhancements & Compact Release APK (Background SMS, Clipboard, Notification Icon & R8)

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** [02-expenses.md](../specs/02-expenses.md)
- **Related ADRs:** [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md), [ADR-0006](../../../../docs/adr/0006-shared-firestore-sms-review-queue.md)
- **Created:** 2026-12-07
- **Last Updated:** 2026-12-07

## Session Handoff (Resume Here)

- **Last Completed:** Logged batched native backlog items deferred out of `BOW-02` so we cut only **one** EAS Android build for all native polish + daily-driver release APK.
- **Next Immediate Step:** Create branch `feat/bow-09-native-sms-release-apk` from `main`, implement the 4 native enhancements below, verify with `expo prebuild` + `pnpm verify`, and cut a compact `preview` / `production` Android APK on EAS Cloud.
- **Open Blockers / Decisions:** None (monochrome white `PT` `assets/images/notification-icon.png` is already committed in the repo).

## Goal & Definition of Done

Batch all deferred native Android improvements into a single EAS Cloud build—adding instant background `RECEIVE_SMS` bank alert detection, 1-tap `expo-clipboard` copy on `Source SMS`, the custom monochrome `PT` Android notification icon, and a compact ~30–40 MB `arm64-v8a` R8-shrunk daily-driver APK (replacing the ~200 MB 4-ABI dev-client APK for family phones)—strictly within our **₹0 infrastructure budget**.

- [ ] `pnpm verify` passes (type-check, lint + boundaries, tests, gitleaks)
- [ ] `git status` verified clean with zero exposed secrets
- [ ] Tested end-to-end on physical Android device (instant incoming bank SMS notification, 1-tap Copy on `Source SMS`, custom `PT` notification status-bar icon, and compact release APK sideload)

## Task Breakdown

### Phase 1: Native Modules & Clipboard UX

- [ ] Extend `apps/mobile/modules/sms-reader` with an Android `RECEIVE_SMS` `BroadcastReceiver` (opt-in gated) to detect incoming bank SMS immediately and surface a local notification / trigger review queue sync
- [ ] Install `expo-clipboard` and add a silent 1-tap Copy icon button + brief `"Copied"` feedback next to the `Source SMS` label in `ExpenseEntryScreen.tsx`
- [ ] Wire `assets/images/notification-icon.png` (monochrome white `PT` emblem) in `app.config.ts` `expo-notifications` plugin config

### Phase 2: Compact Release APK & Sideload Verification

- [ ] Configure `expo-build-properties` (`enableProguardInReleaseBuilds: true`, `enableShrinkResourcesInReleaseBuilds: true`) and an `arm64-v8a`-targeted EAS `preview` / `production` APK profile (~30–40 MB target)
- [ ] Run `expo prebuild --platform android --clean`, verify `pnpm verify` + `pnpm --filter mobile test:rules`, cut the EAS Android APK, and verify sideload on family Android phones
- [ ] Update `docs/runbooks/apk-build-sideload.md` with the compact release APK install steps

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-07 | `BOW-09` logged in backlog | Pass | Batched all post-`BOW-02` native Android additions into one planned EAS build. |

## Key Decisions & Notes

- Batching `RECEIVE_SMS`, `expo-clipboard`, monochrome notification icon, and R8/`arm64-v8a` shrinking avoids spending multiple free-tier EAS Cloud builds and minimizes APK re-sideloads across family phones.
