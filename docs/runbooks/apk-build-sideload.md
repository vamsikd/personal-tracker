# Runbook: Android APK Build & Sideload

Verified end-to-end procedure for building an installable Android APK (`com.vamsikd.personaltracker.app`) on Windows at **₹0 cost** and sideloading it to a physical Android device via `adb`.

## 1. Prerequisites

- Node.js (`>= 26`) & `pnpm` (`>= 11`)
- `eas-cli` (`eas login` authenticated to your free Expo account)
- `firebase-tools` (`firebase login`) & Java 21+ (for local Firestore emulator rules tests)
- Android Platform-Tools (`adb`) installed and on `PATH`
- USB Debugging enabled on the target Android phone
- Firebase **Spark** project (do **not** link a Cloud Billing account) with:
  - Android app registered with package name `com.vamsikd.personaltracker.app`
  - **Authentication → Sign-in method → Google** enabled (copy the **Web client ID**)
  - **Cloud Firestore** created in production mode

## 2. One-Time Local & EAS Secret Setup (Zero Secrets in Git)

1. Download `google-services.json` from Firebase Console and save it to `apps/mobile/google-services.json` (git-ignored).
2. Copy `apps/mobile/.env.example` to `apps/mobile/.env` (git-ignored) and fill in:
   - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<Web OAuth Client ID from Firebase Auth>`
   - `EXPO_PUBLIC_OWNER_UID=<Your opaque Firebase Auth UID>`
3. Upload the git-ignored Android config & env vars to EAS Cloud (once per project):

```powershell
cd apps/mobile
eas env:create --environment preview --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret
eas env:create --environment preview --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value "<web-client-id>" --visibility plaintext
eas env:create --environment preview --name EXPO_PUBLIC_OWNER_UID --value "<owner-uid>" --visibility plaintext
```

4. Register the EAS Android keystore **SHA-1** fingerprint in Firebase Console → Project Settings → Android App → **Add fingerprint** (required for Google Sign-In; re-download `google-services.json` and update the EAS file env if updated):

```powershell
cd apps/mobile
eas credentials --platform android
```

5. Pin your opaque `OWNER_UID` in `apps/mobile/firestore.rules` (`function ownerUid()`) and deploy rules:

```powershell
cd apps/mobile
firebase deploy --only firestore:rules --project <your-firebase-project-id>
```

## 3. Pre-Build Verification Gate

Always run from the repository root before building:

```powershell
pnpm verify
pnpm --filter mobile test:rules
git status
```

Confirm `git status` shows **no** `.env`, `google-services.json`, or `*.apk` files outside `.gitignore`.

## 4. Build Android APK

- **Recommended on Windows (₹0 EAS Free Tier):**

```powershell
cd apps/mobile
# Standalone sideloadable preview APK (no Metro required):
eas build --platform android --profile preview

# Or Expo Dev Client APK (for hot-reloading against local Metro):
eas build --platform android --profile development
```

- **Local Gradle fallback (if Android SDK + NDK are installed locally):**

```powershell
cd apps/mobile
pnpm exec expo prebuild --platform android
.\android\gradlew.bat -p android assembleRelease
```

> **Note:** `eas build --local` is unsupported on native Windows (macOS/Linux/WSL2 only). Use EAS Cloud Free Tier or local Gradle above.

## 5. Sideload via ADB

Download the `.apk` from the EAS build link (keep it outside the repo or verify `*.apk` is git-ignored), connect your phone via USB, and run:

```powershell
adb devices
adb install -r path\to\personal-tracker-preview.apk
```

## 6. Post-Install Verification Checklist

1. **Google Sign-In (Owner):** Launch app → tap **Continue with Google** → lands on **Modules** tab with `Private · Owner` badge; **Settings → Access & Family** is visible.
2. **Invite-Only Gate (Uninvited Account):** Sign out → sign in with an uninvited Google account → lands on locked *"This is a private app—please reach out to get onboarded first"* screen with zero Firestore access.
3. **Theme Persistence:** Toggle **Settings → Appearance** (`Dark` / `Light` / `System`) → force-close & relaunch → chosen theme persists cleanly.
4. **Offline Restart Resilience:** Enable Airplane Mode → force-close & relaunch → cached Firestore state renders cleanly; any queued write syncs automatically on reconnect.
5. **Android 13+ `READ_SMS` note (`BOW-02`+):** Sideloaded APKs installed directly via file manager/browser have SMS permissions locked under *Restricted Settings* by default. Installing via `adb` usually allows it; otherwise open **Settings → Apps → Personal Tracker → ⋮ (top right) → Allow restricted settings** once before granting SMS permission.
