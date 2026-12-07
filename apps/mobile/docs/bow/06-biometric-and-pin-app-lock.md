# BOW-06: Biometric & Device PIN App Lock

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** N/A (local security UX enhancement; detail when starting)
- **Related ADRs:** [ADR-0002](../../../../docs/adr/0002-mobile-app-architecture.md), [ADR-0003](../../../../docs/adr/0003-invite-only-onboarding-and-module-sharing.md)
- **Created:** 2026-12-05
- **Last Updated:** 2026-12-07

## Session Handoff (Resume Here)

- **Last Completed:** Completed all phases of `BOW-06` (`src/core/security/`, `AppLockOverlay`, ESLint import boundary, **Settings → Preferences → App Lock** with shared `Toggle` & `Immediate | 1 min | 5 min` timing, 104/104 passing tests) and verified live on physical Android over Metro.
- **Next Immediate Step:** None — `BOW-06` is complete and moved to Completed Work in `docs/book-of-work.md`. Next queued initiative: `BOW-09`.
- **Open Blockers / Decisions:** None — native module is already bundled in the `BOW-08` Dev Client build (zero EAS rebuild required; remaining native upgrades + compact release APK are batched in `BOW-09`).

## Goal & Definition of Done

Add an opt-in local **Fingerprint / Face / Device PIN App Lock** layered on top of Firebase Auth so reopening the app after closing or backgrounding prompts native Android `BiometricPrompt` (with automatic system PIN/Pattern fallback) while hiding financial figures in the Recent Apps switcher.

- [x] `expo-local-authentication` installed and bundled in the Android Dev Client APK (`BOW-08`, ₹0 budget, zero rebuild needed)
- [x] Local lock gate triggers on cold launch and configurable background timeout (`Immediately` / `1 min` / `5 min`), falling back cleanly to device PIN/Pattern (`disableDeviceFallback: false`)
- [x] Privacy cover renders while backgrounded / locked so balances never leak in Android Recent Apps
- [x] **Settings → Preferences → App Lock** lets the user toggle App Lock and choose lock timeout (using shared `ScreenHeader`, `SectionCard`, `SegmentedControl`, `ListRow`, `Toggle`, and `InfoTip` primitives)
- [x] `pnpm verify` passes (type-check, lint + boundaries, tests, gitleaks)
- [x] `git status` verified clean with zero exposed secrets
- [x] Verified end-to-end on physical Android device (fingerprint unlock, PIN fallback, cancel/retry, toggle persistence across cold restarts, Dark & Light themes)

## Task Breakdown

### Phase 1: Native Module & Lock Gate Core

- [x] Install `expo-local-authentication` and verify Android biometric permissions in `app.config.ts` (completed in `BOW-08`)
- [x] Implement `src/core/security/appLockPolicy.ts`, `appLock.ts`, and `AppLockProvider.tsx` (persisted preference in `AsyncStorage`, `AppState` background timestamp tracking + Android `BiometricPrompt` re-entrancy guard, lock/unlock state machine, unit tests, ESLint import boundary)
- [x] Wire `AppLockProvider` and `AppLockOverlay` in `app/_layout.tsx` with a full-screen lock overlay (`BrandMark` + **Unlock** button) and privacy cover on backgrounding

### Phase 2: Settings UI & Device Verification

- [x] Add **App Lock** row under **Settings → Preferences** (`app/settings.tsx`) navigating to `app/app-lock.tsx`
- [x] Build `app/app-lock.tsx` using `ScreenHeader`, `SectionCard`, `SegmentedControl` (timeout options), `ListRow`, `InfoTip`, and shared `Toggle`; handle devices with no enrolled screen lock gracefully
- [x] Verify fingerprint, device PIN fallback, cancel/retry, Recent Apps privacy cover, and Dark/Light themes on physical Android phone over Metro

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-05 | BoW initialized | Pass   | Created via `new-bow` skill; queued in Backlog to batch with next native rebuild. |
| 2026-12-07 | `pnpm verify`   | Pass   | `tsc --noEmit`, `eslint .` (incl. `expo-local-authentication` boundary), Jest (`16/16` suites, `104/104` tests), and `gitleaks` (`0` leaks) all clean. |
| 2026-12-07 | Live Android verification (Metro) | Pass | Verified on physical Android device (fingerprint/PIN unlock, Recent Apps cover, toggle & `Immediate` timing label); re-ran `pnpm verify` green. |

## Key Decisions & Notes

- **Zero custom PIN storage:** Use `expo-local-authentication` with `disableDeviceFallback: false` so Android's OS-level `BiometricPrompt` handles both Fingerprint/Face and system PIN/Pattern natively without storing any custom PIN hash in app storage.
- **Security model:** App Lock is strictly a local device-unlock convenience/privacy gate (same pattern as GPay / Zerodha Kite). Server-side data access remains enforced by Firebase Auth + `firestore.rules`.
