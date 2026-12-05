# Runbook: Android APK Build & Sideload

> **Status:** Draft placeholder — complete exact commands once `apps/mobile` is scaffolded.

## Prerequisites

- Node.js LTS & `pnpm`
- `eas-cli` (Expo Application Services CLI)
- Android Platform-Tools (`adb`) installed and on `PATH`
- USB Debugging enabled on the target Android phone
- Local `apps/mobile/.env` and `google-services.json` present (both git-ignored)

## Build APK (Planned Workflow)

1. Run type-check and lint checks in `apps/mobile`.
2. Build an installable preview/production Android APK using EAS (`eas build --platform android --profile preview --local` or free-tier cloud build).
3. Verify the generated `.apk` file is git-ignored (`*.apk` in `.gitignore`).

## Sideload via ADB

```powershell
adb devices
adb install -r path\to\app.apk
```

## Post-Install Verification

- Launch the app on the physical device.
- Confirm Google Sign-In succeeds and Firestore sync works offline and online.
