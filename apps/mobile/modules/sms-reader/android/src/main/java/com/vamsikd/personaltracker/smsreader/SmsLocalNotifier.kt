package com.vamsikd.personaltracker.smsreader

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Shared local OS notification helper used by [SmsBroadcastReceiver] and
 * [SmsBackgroundSyncWorker] (BOW-09, BOW-11).
 *
 * Posts lock-screen-safe review alerts using the monochrome `PT` icon and
 * deep-links directly to Transactions -> In Review.
 */
internal object SmsLocalNotifier {
  fun postReviewNotification(
    context: Context,
    title: String = "New transaction to review",
    body: String = "Tap to review and approve in Expense Tracker.",
  ) {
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
        NotificationManager.IMPORTANCE_HIGH,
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
      .setContentTitle(title)
      .setContentText(body)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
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
