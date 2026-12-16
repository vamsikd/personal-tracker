# Kotlin & Native Android Guidelines (`apps/mobile`)

Practical engineering standards for Expo local native modules, Kotlin background workers, and Android config plugins in `apps/mobile`. System rationale lives in [ADR-0005](../../../../docs/adr/0005-on-device-sms-module-and-native-capabilities.md) and [ADR-0007](../../../../docs/adr/0007-background-sms-sync-and-generic-notification-service.md); security boundaries live in [01-security-model.md](../../../../docs/arch/01-security-model.md).

---

## 1. Native Surface & Expo Module Boundaries

Follow **"lean native core, rich TypeScript enrichment"**—keep Android Kotlin surface minimal so bank regexes, categories, and UX evolve in TypeScript without APK rebuilds:

| Tier | Location | Owns | Rules |
| :--- | :--- | :--- | :--- |
| **1. Config Plugins** | `apps/mobile/plugins/*.js` | Manifest permissions, Gradle dependencies, `AndroidManifest` receivers/services, Firebase BoM pinning | Must be **idempotent** on repeated `expo prebuild`; centralize Firebase BoM version in `withFirebaseBom.js` |
| **2. Local Native Modules** | `apps/mobile/modules/<name>/android/` | Thin Kotlin Expo module APIs, `BroadcastReceiver`, `CoroutineWorker`, native `SharedPreferences` bridge | Keep domain enrichment out of Kotlin; expose narrow typed bridge methods |
| **3. TypeScript Bridge** | `apps/mobile/src/core/<capability>/` | Typed wrappers over `requireNativeModule`, safe platform guards, auth/space lifecycle sync | UI (`modules/*/ui/`) imports only `src/core/`—never raw native bridges directly |

- **Batch native changes into Phase 1:** Group any new native packages, Gradle deps, permissions, or plugins into a single Native Foundation PR so only one EAS Dev Client rebuild is needed per feature.

---

## 2. Background Execution, Threading & Lifecycle Discipline

- **Fast `< 50 ms` `BroadcastReceiver.onReceive()`:** Never perform Firestore writes, network calls, `runBlocking`, or Hermes/JS booting inside `onReceive()`. Run only the fast in-memory OTP/promo/non-financial pre-filter and enqueue **one** unique `WorkManager` `CoroutineWorker` (`ExistingWorkPolicy.KEEP`, `NetworkType.CONNECTED`, exponential backoff).
- **Coroutines over blocking I/O:** Inside `CoroutineWorker.doWork()`, execute Firestore/Auth/HTTP calls on `Dispatchers.IO` using `kotlinx.coroutines.tasks.await()`—never block the main thread.
- **Graceful unauthenticated / uninitialized handling:** Guard `FirebaseApp.getApps(context)` before touching `FirebaseAuth` or `FirebaseFirestore`; return `Result.success()` cleanly when `currentUser == null` or required native prefs (such as `activeExpenseSpaceOwnerUid`) are missing, and bound `runAttemptCount` before returning `Result.failure()` on permanent errors.

---

## 3. Security, Privacy & Auth Lifecycle

- **Strict on-device pre-filtering:** OTPs, verification codes, promotional messages, personal texts, and full card/account numbers MUST NEVER leave the device or be written to Firestore, HTTP payloads, logs, or crash reports. Truncate `sourceSms` to `<= 600` chars only for validated financial `SmsDraft` documents.
- **Zero PII/secrets in `Log.*`:** Never log raw SMS bodies, OTPs, amounts/accounts tied to real identifiers, Firebase JWTs, FCM tokens, or personal email addresses (even at `Log.d`).
- **Clear native state on sign-out:** Immediately clear cached space/service preferences (`activeExpenseSpaceOwnerUid`, `notificationServiceUrl`, etc.) in `SharedPreferences` on user sign-out.
- **Fresh ID tokens only:** When native workers call backend APIs, obtain a short-lived token at request time via `currentUser.getIdToken(false).await()`—never persist raw JWTs to `SharedPreferences` or disk.

---

## 4. Cross-Language Parity & Release/R8 Safety

- **Shared golden parity vectors:** Whenever Kotlin mirrors TypeScript logic (such as core SMS field extraction and SHA-256 `smsMessageHash`), validate both implementations against the exact same anonymized JSON golden test vectors (`JUnit` in Kotlin + `Jest` in TypeScript) so hashes and extracted amounts/dates never drift.
- **R8 / ProGuard safety:** Release APKs run R8 minification (`enableMinifyInReleaseBuilds`). Prefer `org.json.JSONObject` / explicit `Map` construction over reflection-based JSON mappers, or add explicit `-keep` rules in ProGuard configuration for any reflected data classes. R8 Full Mode also strips reflective no-arg/worker constructors unless explicitly kept (`<init>()`) in `consumer-rules.pro` (e.g., Room `RoomDatabase` / `WorkDatabase_Impl`, `ListenableWorker`, and `androidx.startup.Initializer`), so any native/Gradle change must be smoke-tested on the release-minified preview APK on your own phone before distributing to family devices.

---

## 5. Native Authoring Checklist

Before marking any Kotlin/Android PR complete:
1. Config plugins in `apps/mobile/plugins/` are idempotent and reuse `withFirebaseBom.js` for Firebase native dependencies.
2. `BroadcastReceiver` stays in-memory and `< 50 ms`; background sync runs via a single unique `CoroutineWorker` with bounded retries.
3. Zero raw SMS, OTP, token, or email logging anywhere in Kotlin files, and sign-out clears all cached native prefs.
4. Kotlin unit/parity tests (and `pnpm verify`) pass cleanly, and any R8/ProGuard implications are checked for release APK builds.
