# Runbook: Android APK Build & Sideload

> **Status:** Draft placeholder — complete exact commands once `apps/mobile` is scaffolded.

## Prerequisites

- Node.js LTS & `pnpm`
- `eas-cli` (Expo Application Services CLI)
- Android Platform-Tools (`adb`) installed and on `PATH`
- USB Debugging enabled on the target Android phone
- Local `apps/mobile/.env` and `apps/mobile/google-services.json` present (both git-ignored; required by `@react-native-firebase`)
- App's debug and release SHA-1 fingerprints registered in the Firebase console (required for Google Sign-In)

## Build APK (Planned Workflow)

1. Run `pnpm verify` at the repo root (type-check, lint/boundaries, tests, gitleaks).
2. Build an installable preview/production Android APK:
   - **Windows (recommended, ₹0):** Use EAS Cloud Free Tier (`eas build --platform android --profile preview`) or run a local Android Gradle build (`npx expo prebuild --platform android` then `.\android\gradlew.bat assembleRelease` inside `apps/mobile`).
   - **Note:** `eas build --local` is not supported on native Windows (macOS/Linux/WSL2 only).
3. Verify the generated `.apk` file is git-ignored (`*.apk` in `.gitignore`).

## Sideload via ADB

```powershell
adb devices
adb install -r path\to\app.apk
```

## Post-Install Verification

- Launch the app on the physical device.
- Confirm Google Sign-In succeeds and Firestore sync works online.
- Enable airplane mode: confirm cached data still renders after an app restart and that a new entry saves locally, then syncs when back online.
- **Android 13+ `READ_SMS` note (`BOW-02`+):** Sideloaded APKs installed directly via file manager/browser have SMS permissions locked under *Restricted Settings* by default. Installing via `adb` usually allows it; otherwise open **Settings → Apps → Personal Tracker → ⋮ (top right) → Allow restricted settings** once before granting SMS permission.
