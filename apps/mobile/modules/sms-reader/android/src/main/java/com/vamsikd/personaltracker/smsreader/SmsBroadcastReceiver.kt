package com.vamsikd.personaltracker.smsreader

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Telephony
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Opt-in Android [BroadcastReceiver] for instant incoming bank SMS detection (BOW-09).
 *
 * - Runs strictly when the user has enabled `Instant` SMS detection and granted SMS permissions.
 * - Filters OTPs and non-financial SMS in-memory without logging or storing raw SMS bodies.
 * - When the app is foregrounded with an active JS listener, dispatches `onBankSmsReceived`
 *   so JS immediately scans and refreshes the shared In Review queue.
 * - When backgrounded or killed, posts a lock-screen-safe local notification (zero raw SMS or
 *   account numbers) with the monochrome `PT` icon that deep-links to Transactions → In Review.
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

    var matchedSender: String? = null
    var matchedDateMs = System.currentTimeMillis()
    for ((sender, builder) in bodiesBySender) {
      if (SmsReaderPreferences.looksLikeFinancialTransactionSms(builder.toString())) {
        matchedSender = sender
        matchedDateMs = timestampsBySender[sender] ?: System.currentTimeMillis()
        break
      }
    }

    if (matchedSender == null) {
      return
    }

    val handledInForeground = SmsReaderModule.notifyBankSmsReceived(matchedSender, matchedDateMs)
    if (!handledInForeground) {
      postBackgroundAlertNotification(context)
    }
  }

  private fun postBackgroundAlertNotification(context: Context) {
    if (!SmsReaderPreferences.isNotificationsEnabled(context)) {
      return
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.POST_NOTIFICATIONS,
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) {
        return
      }
    }

    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      ?: return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        SmsReaderPreferences.REVIEW_CHANNEL_ID,
        SmsReaderPreferences.REVIEW_CHANNEL_NAME,
        NotificationManager.IMPORTANCE_DEFAULT,
      )
      manager.createNotificationChannel(channel)
    }

    val launchIntent = Intent(
      Intent.ACTION_VIEW,
      Uri.parse(SmsReaderPreferences.REVIEW_DEEP_LINK),
    ).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }

    val pendingIntentFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }

    val pendingIntent = PendingIntent.getActivity(
      context,
      SmsReaderPreferences.BACKGROUND_NOTIFICATION_ID,
      launchIntent,
      pendingIntentFlags,
    )

    val iconResId = resolveSmallNotificationIcon(context)

    val notification = NotificationCompat.Builder(context, SmsReaderPreferences.REVIEW_CHANNEL_ID)
      .setSmallIcon(iconResId)
      .setColor(SmsReaderPreferences.NOTIFICATION_ACCENT_COLOR)
      .setContentTitle("New bank transaction detected")
      .setContentText("Tap to review and approve in Expense Tracker.")
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .build()

    try {
      NotificationManagerCompat.from(context).notify(
        SmsReaderPreferences.BACKGROUND_NOTIFICATION_ID,
        notification,
      )
    } catch (_: SecurityException) {
      // Ignore if notification permission was revoked concurrently.
    }
  }

  private fun resolveSmallNotificationIcon(context: Context): Int {
    val expoIcon = context.resources.getIdentifier(
      "notification_icon",
      "drawable",
      context.packageName,
    )
    if (expoIcon != 0) {
      return expoIcon
    }
    return context.applicationInfo.icon
  }
}
