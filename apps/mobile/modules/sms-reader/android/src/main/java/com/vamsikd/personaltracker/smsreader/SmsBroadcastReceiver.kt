package com.vamsikd.personaltracker.smsreader

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat

/**
 * Opt-in Android [BroadcastReceiver] for instant incoming bank SMS detection (BOW-09, BOW-11).
 *
 * - Runs strictly when the user has enabled `Instant` SMS detection and granted SMS permissions.
 * - Filters OTPs and non-financial SMS in-memory without logging or storing raw SMS bodies.
 * - When the app is foregrounded with an active JS listener, dispatches `onBankSmsReceived`
 *   so JS immediately scans and refreshes the shared In Review queue.
 * - When backgrounded or killed, delegates to [SmsBackgroundSyncWorker] (if an active space UID
 *   is cached) to parse and sync directly to Firestore, or falls back to a local review alert.
 */
class SmsBroadcastReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) {
      return
    }
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) {
      return
    }
    if (!SmsReaderPreferences.isBackgroundAlertsEnabled(context)) {
      return
    }

    val hasReceivePermission = ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.RECEIVE_SMS,
    ) == PackageManager.PERMISSION_GRANTED
    val hasReadPermission = ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.READ_SMS,
    ) == PackageManager.PERMISSION_GRANTED

    if (!hasReceivePermission || !hasReadPermission) {
      return
    }

    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
    if (messages.isNullOrEmpty()) {
      return
    }

    // Reassemble multi-part SMS grouped by originating address.
    val bodiesBySender = LinkedHashMap<String, StringBuilder>()
    val timestampsBySender = HashMap<String, Long>()
    for (sms in messages) {
      val sender = sms.displayOriginatingAddress ?: sms.originatingAddress ?: ""
      val body = sms.displayMessageBody ?: sms.messageBody ?: ""
      if (body.isEmpty()) {
        continue
      }
      bodiesBySender.getOrPut(sender) { StringBuilder() }.append(body)
      timestampsBySender[sender] = sms.timestampMillis
    }

    val matchedMessages = mutableListOf<Triple<String, String, Long>>()
    for ((sender, builder) in bodiesBySender) {
      val body = builder.toString()
      if (SmsReaderPreferences.looksLikeFinancialTransactionSms(body)) {
        val dateMs = timestampsBySender[sender] ?: System.currentTimeMillis()
        matchedMessages.add(Triple(sender, body, dateMs))
      }
    }

    if (matchedMessages.isEmpty()) {
      return
    }

    val firstMatch = matchedMessages.first()
    val handledInForeground = SmsReaderModule.notifyBankSmsReceived(firstMatch.first, firstMatch.third)
    if (handledInForeground) {
      return
    }

    val hasActiveSpace = SmsReaderPreferences.getActiveExpenseSpaceOwnerUid(context) != null
    if (hasActiveSpace) {
      for ((sender, body, dateMs) in matchedMessages) {
        val normalized = SmsCoreParser.normalizeSmsForHash(body)
        val smsMessageHash = SmsCoreParser.sha256Hex(normalized)
        SmsBackgroundSyncWorker.enqueue(
          context = context,
          sender = sender,
          body = body,
          receivedAtMs = dateMs,
          smsMessageHash = smsMessageHash,
        )
      }
    } else {
      SmsLocalNotifier.postReviewNotification(context)
    }
  }
}
