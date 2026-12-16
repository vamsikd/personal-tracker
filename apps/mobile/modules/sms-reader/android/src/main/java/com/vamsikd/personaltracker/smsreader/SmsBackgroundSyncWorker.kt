package com.vamsikd.personaltracker.smsreader

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import java.time.Instant
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.tasks.await

/**
 * Single background [CoroutineWorker] that syncs an incoming transactional bank SMS
 * directly into the shared Firestore `smsDrafts` review queue while the app is closed
 * or offline until reconnected (BOW-11, ADR-0007).
 *
 * Executes four linear steps:
 * 1. Verify signed-in Firebase user + cached `activeExpenseSpaceOwnerUid`, and parse via [SmsCoreParser].
 * 2. Dedupe & write `SmsDraft` directly to Firestore via [saveDraftIfNew].
 * 3. Post local summary notification on this device via [SmsLocalNotifier] (all roles, including `viewer`).
 * 4. Best-effort dispatch via [NotificationServiceClient] when configured (`BOW-12`).
 */
class SmsBackgroundSyncWorker(
  appContext: Context,
  workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

  override suspend fun doWork(): Result {
    val body = inputData.getString(KEY_BODY)?.trim() ?: return Result.failure()
    if (body.isEmpty()) {
      return Result.failure()
    }
    val sender = inputData.getString(KEY_SENDER) ?: ""
    val receivedAtMs = inputData.getLong(KEY_RECEIVED_AT_MS, System.currentTimeMillis())

    // Step 1: Verify Firebase session + active space and run lean Kotlin core parser.
    if (FirebaseApp.getApps(applicationContext).isEmpty()) {
      FirebaseApp.initializeApp(applicationContext)
    }

    val user = FirebaseAuth.getInstance().currentUser ?: return Result.failure()
    val spaceOwnerUid = SmsReaderPreferences.getActiveExpenseSpaceOwnerUid(applicationContext)
      ?: return Result.failure()

    val parsed = SmsCoreParser.parse(body, receivedAtMs) ?: return Result.success()

    val nowIso = Instant.now().toString()
    val receivedAtIso = Instant.ofEpochMilli(receivedAtMs).toString()

    // Step 2: Dedupe & write SmsDraft directly to Firestore under the active space.
    val savedNewDraft = try {
      saveDraftIfNew(
        spaceOwnerUid = spaceOwnerUid,
        parsed = parsed,
        sender = sender,
        receivedAtIso = receivedAtIso,
        actorUid = user.uid,
        nowIso = nowIso,
      )
    } catch (e: FirebaseFirestoreException) {
      return when (e.code) {
        FirebaseFirestoreException.Code.PERMISSION_DENIED,
        FirebaseFirestoreException.Code.UNAUTHENTICATED,
        FirebaseFirestoreException.Code.INVALID_ARGUMENT,
        -> Result.failure()
        else -> if (runAttemptCount < MAX_RETRY_ATTEMPTS) Result.retry() else Result.failure()
      }
    } catch (_: Exception) {
      return if (runAttemptCount < MAX_RETRY_ATTEMPTS) Result.retry() else Result.failure()
    }

    if (!savedNewDraft) {
      return Result.success()
    }

    // Step 3: Post local summary notification on this phone (all roles, including viewer).
    val actorDisplayName = user.displayName?.takeIf { it.isNotBlank() }
      ?: user.providerData.firstOrNull { !it.displayName.isNullOrBlank() }?.displayName
    val notificationSummary = SmsCoreParser.formatSafeSummary(
      type = parsed.type,
      amountPaise = parsed.amountPaise,
      counterparty = parsed.rawCounterparty,
      actorDisplayName = actorDisplayName,
    )

    SmsLocalNotifier.postReviewNotification(
      context = applicationContext,
      title = "New transaction to review",
      body = notificationSummary,
    )

    // Step 4: Best-effort generic notification service call when configured (BOW-12).
    val serviceUrl = SmsReaderPreferences.getNotificationServiceUrl(applicationContext)
    if (!serviceUrl.isNullOrEmpty()) {
      val idToken = runCatching { user.getIdToken(false).await().token }.getOrNull()
      NotificationServiceClient.dispatchSmsDraftBestEffort(
        serviceUrl = serviceUrl,
        idToken = idToken,
        spaceOwnerUid = spaceOwnerUid,
        senderUid = user.uid,
        smsMessageHash = parsed.smsMessageHash,
        safeSummary = notificationSummary,
      )
    }

    return Result.success()
  }

  private suspend fun saveDraftIfNew(
    spaceOwnerUid: String,
    parsed: ParsedSmsCore,
    sender: String,
    receivedAtIso: String,
    actorUid: String,
    nowIso: String,
  ): Boolean {
    val db = FirebaseFirestore.getInstance()
    val userDoc = db.collection("users").document(spaceOwnerUid)

    val dismissedSnap = userDoc.collection("expenseConfig").document("dismissedSms").get().await()
    if (dismissedSnap.exists()) {
      val hashes = dismissedSnap.get("hashes") as? List<*>
      if (hashes?.contains(parsed.smsMessageHash) == true) {
        return false
      }
    }

    val existingDraftSnap = userDoc.collection("smsDrafts").document(parsed.smsMessageHash).get().await()
    if (existingDraftSnap.exists()) {
      return false
    }

    val existingExpenseSnap = userDoc.collection("expenses")
      .whereEqualTo("smsMessageHash", parsed.smsMessageHash)
      .limit(1)
      .get()
      .await()
    if (!existingExpenseSnap.isEmpty) {
      return false
    }

    val draftMap = SmsCoreParser.buildSmsDraftDocument(
      parsed = parsed,
      sender = sender,
      receivedAtIso = receivedAtIso,
      createdByUid = actorUid,
      nowIso = nowIso,
    )

    userDoc.collection("smsDrafts").document(parsed.smsMessageHash).set(draftMap).await()
    return true
  }

  companion object {
    private const val KEY_SENDER = "sender"
    private const val KEY_BODY = "body"
    private const val KEY_RECEIVED_AT_MS = "received_at_ms"
    private const val KEY_SMS_HASH = "sms_hash"

    private const val MAX_RETRY_ATTEMPTS = 4
    private const val BACKOFF_SECONDS = 15L

    fun enqueue(
      context: Context,
      sender: String,
      body: String,
      receivedAtMs: Long,
      smsMessageHash: String,
    ) {
      val trimmedBody = body.trim().take(SmsCoreParser.MAX_SOURCE_SMS_CHARS)
      val inputData = workDataOf(
        KEY_SENDER to sender.trim().take(64),
        KEY_BODY to trimmedBody,
        KEY_RECEIVED_AT_MS to receivedAtMs,
        KEY_SMS_HASH to smsMessageHash,
      )

      val constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()

      val request = OneTimeWorkRequestBuilder<SmsBackgroundSyncWorker>()
        .setInputData(inputData)
        .setConstraints(constraints)
        .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, BACKOFF_SECONDS, TimeUnit.SECONDS)
        .build()

      WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
        "sms_sync_$smsMessageHash",
        ExistingWorkPolicy.KEEP,
        request,
      )
    }
  }
}
