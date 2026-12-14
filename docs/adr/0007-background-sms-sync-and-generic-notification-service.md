# ADR-0007: Background SMS Sync (Kotlin WorkManager) & Generic .NET Notification Service

- **Status:** Accepted
- **Date:** 2026-12-14
- **Scope:** Repo-wide
- **Related BoW:** [Master Book of Work](../book-of-work.md) (`BOW-11`, `BOW-12`)
- **Supersedes / Superseded By:** Amends [ADR-0005](0005-on-device-sms-module-and-native-capabilities.md) and [ADR-0006](0006-shared-firestore-sms-review-queue.md)

## Context

[ADR-0006](0006-shared-firestore-sms-review-queue.md) moved parsed SMS review drafts from local `AsyncStorage` to a shared Firestore staging queue (`users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}`). However, live family testing uncovered two remaining gaps when the app is closed:

1. **App-open dependency on the sender's phone (`BOW-11`):** [SmsBroadcastReceiver.kt](../../apps/mobile/modules/sms-reader/android/src/main/java/com/vamsikd/personaltracker/smsreader/SmsBroadcastReceiver.kt) only posts a local OS notification when backgrounded—no `SmsDraft` is written to Firestore until someone opens the app. In a shared family Expense Space, other members' **In Review** queues never update until the receiving phone opens the app.
2. **No cross-device push notifications (`BOW-12`):** Even after `SmsDraft` writes to Firestore in the background, a local OS alert only notifies the phone that received the SMS, not the other `owner`/`editor` members in the shared space. Future modules and scheduled reminders will also need cross-device push notifications without duplicating notification plumbing per module.

We must solve both gaps while preserving our **₹0/month infrastructure budget** and keeping the Firebase Spark project completely free of Cloud Billing ([ADR-0001](0001-phased-zero-cost-architecture.md), [01-security-model.md](../arch/01-security-model.md)).

## Decision

Adopt a two-part architecture combining **on-device Kotlin `WorkManager` background sync** (`BOW-11`) with a **standalone, module-agnostic `.NET 10` Notification Service on Cloud Run** (`BOW-12`):

1. **Single-Worker Kotlin `WorkManager` Sync (`BOW-11`):**
   - `SmsBroadcastReceiver.kt` performs the fast in-memory OTP/promo/due-reminder pre-filter (<50 ms) and hands valid financial SMS to **one** unique `WorkManager` `CoroutineWorker` (`SmsBackgroundSyncWorker`, keyed by `smsMessageHash`, `NetworkType.CONNECTED`, expedited fallback with exponential backoff).
   - `SmsBackgroundSyncWorker` executes four linear steps natively in Kotlin without booting JavaScript/Hermes:
     1. Verify `FirebaseAuth.getInstance().currentUser` and cached `activeExpenseSpaceOwnerUid`, and parse core fields (`amountPaise`, `type`/`transferDirection`, `transactionDate`/`transactionAt`, `accountSuffix`/`cardLastFour`, `rawCounterparty`, SHA-256 `smsMessageHash`, truncated `sourceSms <= 600` chars) using a lean ~150-line Kotlin extractor verified against shared anonymized golden parity vectors with TypeScript.
     2. Dedupe against `expenseConfig/dismissedSms`, `smsDrafts/{hash}`, and `expenses` (`smsMessageHash == hash`), then write the `SmsDraft` directly to `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}` via the native Android Firebase SDK.
     3. Post a local summary notification on the receiving device (for all roles, including `viewer`) when notifications are enabled.
     4. *(Activated in `BOW-12`)* When `notificationServiceUrl` is configured, obtain a fresh Firebase ID token (`getIdToken(false)`) and invoke `POST /api/v1/notifications/send` with `idempotencyKey = sms_draft:<spaceOwnerUid>:<hash>`.
   - Full enrichment (Payment Sources, Merchant Aliases, Categories, and Tier-2 cross-phone transfer pairing) stays in TypeScript via existing `reconcileSmsDraft()` + `detectPairedTransfers()` whenever any member opens **In Review**—avoiding native APK rebuilds for future bank/merchant parser rules.

2. **Batched Native Foundation (`BOW-11` Story #1):**
   - Add `androidx.work:work-runtime-ktx`, `kotlinx-coroutines-play-services`, and pinned Firebase BoM `34.19.0` (`firebase-auth`, `firebase-firestore` matching `plugins/withFirebaseBom.js`) alongside `@react-native-firebase/messaging` in one Native Foundation PR so a single EAS Dev Client build covers both `BOW-11` and `BOW-12`.

3. **Standalone `.NET 10` Notification Service (`apps/services/notification-service`, `BOW-12`):**
   - Build a standalone `.NET 10` LTS Minimal API (slim chiseled/Alpine image <= 80 MB, Firestore-only, zero Neon Postgres dependency, strictly isolated from `pnpm-workspace.yaml` and future `apps/api`).
   - Deploy to **Google Cloud Run** (Tier-1 Always Free region such as `us-central1`, `--max-instances=1`, budget alerts, Artifact Registry keep-2-images cleanup policy) inside the **separate billed GCP project** per [ADR-0001](0001-phased-zero-cost-architecture.md) so the Firebase Spark project remains unbilled.
   - Store a least-privilege Firebase Project A service account (`Cloud Datastore User` + `Firebase Cloud Messaging API Admin`) strictly in GCP Project B Secret Manager—never in Git or client builds.

4. **Generic Immediate-Dispatch + Outbox/Sweep Contract (`BOW-12`):**
   - `POST /api/v1/notifications/send` accepts a module-agnostic payload (`idempotencyKey`, `moduleKey`, `eventType`, `target`, `notification`), validates the caller's Firebase JWT via Google JWKS + target space access, resolves recipients (`users/{spaceOwnerUid}/moduleGrants` filtered by `roles` excluding `excludeUid`, or explicit `users`), immediately sends FCM multicast (`SendEachForMulticastAsync`), deletes stale/unregistered tokens, and writes `status: "sent"` (or `status: "pending"`, `scheduledAt: null` on transient failure) to server-only `/notificationQueue`.
   - `POST /internal/notifications/sweep` (protected by Cloud Scheduler OIDC auth) dispatches due `pending` documents (`scheduledAt == null || scheduledAt <= nowUtc`) so future modules and scheduled notifications reuse the exact same service without schema changes.
   - FCM push copy may include a safe non-PII summary (e.g., `New expense Rs. 450 at Swiggy to review` with deep link `personaltracker://transactions?tab=review`), while raw SMS bodies, card/account numbers, and personal emails are strictly prohibited.

## Alternatives Considered

### Option A: Port All ~1,400 Lines of TypeScript SMS Parsing to Kotlin as the Sole Parser
- **Pros:** Single parser implementation for both background sync and manual paste/reconcile.
- **Cons / Why Rejected:** Requires duplicating all 7 parsing stages plus live Firestore reads for `paymentSources`, `merchantAliases`, and `expenseCategories` in Kotlin, and forces an EAS APK rebuild for every new bank regex or merchant rule tweak. Keeping a lean ~150-line Kotlin core extractor and letting existing TS `reconcileSmsDraft()` enrich on open achieves identical UX with minimal native surface.

### Option B: Run Existing TypeScript Pipeline Inside a React Native Headless JS Task via `WorkManager`
- **Pros:** Zero Kotlin parsing code.
- **Cons / Why Rejected:** Booting the full Hermes/React Native JS runtime on every background SMS consumes significantly more memory and is far more likely to be throttled or killed by OEM Android battery managers than pure native Kotlin `WorkManager`.

### Option C: Firebase Cloud Functions (Firestore `onDocumentCreated` Trigger)
- **Pros:** Zero mobile-to-API HTTP call needed after writing `smsDrafts`.
- **Cons / Why Rejected:** Firebase Cloud Functions require upgrading the Firebase Spark project to the paid **Blaze** plan, violating the billing-isolation guardrail in [ADR-0001](0001-phased-zero-cost-architecture.md) and [01-security-model.md](../arch/01-security-model.md).

### Option D: Split into Two Chained `WorkManager` Workers or Poll-Only Cloud Scheduler
- **Pros:** Separate retry policies per worker, or no mobile HTTP call on `/send`.
- **Cons / Why Rejected:** Two chained workers add unnecessary `WorkManager` state plumbing over a single linear 4-step worker; poll-only scheduling adds up to 5 minutes of delay for shared expense alerts when immediate `/send` with `pending` fallback gives instant pushes and zero polling reads until `/sweep` is needed.

## Consequences

### Positive
- Shared family **In Review** queues stay synchronized automatically even when the receiving phone's app is closed, killed, or temporarily offline.
- Shared `owner`/`editor` members receive near-instant FCM notifications without upgrading Firebase Spark to Blaze.
- `apps/services/notification-service` is 100% module-agnostic and outbox-ready for future modules (`Mutual Funds`, `Gmail`, `Calendar`) and scheduled reminders.
- Batching `@react-native-firebase/messaging` into `BOW-11` requires only one EAS Dev Client rebuild across both `BOW-11` and `BOW-12`.

### Negative / Trade-offs
- Safe transaction summary text (amount and merchant name, without raw SMS or card digits) transits Google FCM servers and appears on lock screens.
- Introduces a lightweight Kotlin core parser (`~150 LOC`) alongside the TypeScript parser, requiring shared golden test vectors to prevent hash/extraction drift.
- `BOW-12` requires a `.NET 10` SDK locally, a separate billed GCP project with Cloud Run + Secret Manager, and Artifact Registry image cleanup management to stay within the Always Free tier.

### Guardrails & Follow-ups
- Keep OTP/promo/due-reminder filtering strictly on-device before enqueueing `WorkManager`, and clear cached `activeExpenseSpaceOwnerUid` + `users/{uid}/deviceTokens/{deviceId}` immediately on sign-out.
- Enforce `allow read, write: if false;` on `/notificationQueue` and strict self-only CRUD on `users/{uid}/deviceTokens/{deviceId}` in `apps/mobile/firestore.rules` with emulator unit tests.
- Update [01-security-model.md](../arch/01-security-model.md) §5 with the background `WorkManager` and FCM/Notification Service security boundaries.
