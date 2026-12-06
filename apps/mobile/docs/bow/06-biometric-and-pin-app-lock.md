# BOW-06: Biometric & Device PIN App Lock

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** N/A (local security UX enhancement; detail when starting)
- **Related ADRs:** [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0003](../../../../docs/adr/0003-invite-only-onboarding-and-module-sharing.md)
- **Created:** 2026-12-05
- **Last Updated:** 2026-12-06

## Session Handoff (Resume Here)

- **Last Completed:** Pre-installed `expo-local-authentication` (`~58.0.3`) and configured its Expo plugin in `BOW-08` (`ADR-0005`).
- **Next Immediate Step:** Implement the App Lock gate (`src/core/security/appLock.ts`) and **Settings → Preferences → App Lock** screen whenever prioritized (no additional EAS native rebuild needed).
- **Open Blockers / Decisions:** None — native module is already bundled in the `BOW-08` Dev Client build.

## Goal & Definition of Done

Add an opt-in local **Fingerprint / Face / Device PIN App Lock** layered on top of Firebase Auth so reopening the app after closing or backgrounding prompts native Android `BiometricPrompt` (with automatic system PIN/Pattern fallback) while hiding financial figures in the Recent Apps switcher.

- [ ] `expo-local-authentication` installed and native Android Dev Client / preview APK rebuilt cleanly on EAS (₹0 budget)
- [ ] Local lock gate triggers on cold launch and configurable background timeout (`Immediately` / `1 min` / `5 min`), falling back cleanly to device PIN/Pattern (`disableDeviceFallback: false`)
- [ ] Privacy cover renders while backgrounded / locked so balances never leak in Android Recent Apps
- [ ] **Settings → Preferences → App Lock** lets the user toggle App Lock and choose lock timeout (using shared `SectionCard`, `SegmentedControl`, and `ListRow` primitives)
- [ ] `pnpm verify` passes (type-check, lint + boundaries, tests, gitleaks)
- [ ] `git status` verified clean with zero exposed secrets
- [ ] Verified end-to-end on physical Android device (fingerprint unlock, PIN fallback, cancel/retry, toggle persistence across cold restarts)

## Task Breakdown

### Phase 1: Native Module & Lock Gate Core

- [ ] Install `expo-local-authentication` and verify Android biometric permissions in `app.config.ts`
- [ ] Implement `src/core/security/appLock.ts` + `AppLockProvider` (persisted preference in `AsyncStorage`, `AppState` background timestamp tracking, lock/unlock state machine, unit tests)
- [ ] Wire `AppLockProvider` in `app/_layout.tsx` with a full-screen lock overlay (`BrandMark` + **Unlock** button) and privacy cover on backgrounding

### Phase 2: Settings UI & Device Verification

- [ ] Add **App Lock** row under **Settings → Preferences** (`app/settings.tsx`) navigating to `app/app-lock.tsx`
- [ ] Build `app/app-lock.tsx` using `ScreenHeader`, `SectionCard`, `SegmentedControl` (timeout options), and native `Switch` toggle; handle devices with no enrolled biometrics gracefully
- [ ] Rebuild EAS Dev Client & preview APK and verify fingerprint, device PIN fallback, and Recent Apps privacy cover on physical Android phone

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-05 | BoW initialized | Pass   | Created via `new-bow` skill; queued in Backlog to batch with next native rebuild. |

## Key Decisions & Notes

- **Zero custom PIN storage:** Use `expo-local-authentication` with `disableDeviceFallback: false` so Android's OS-level `BiometricPrompt` handles both Fingerprint/Face and system PIN/Pattern natively without storing any custom PIN hash in app storage.
- **Security model:** App Lock is strictly a local device-unlock convenience/privacy gate (same pattern as GPay / Zerodha Kite). Server-side data access remains enforced by Firebase Auth + `firestore.rules`.
