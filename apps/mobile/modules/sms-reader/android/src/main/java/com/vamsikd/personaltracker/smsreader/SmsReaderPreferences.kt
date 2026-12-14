package com.vamsikd.personaltracker.smsreader

import android.content.Context

/**
 * Shared native preferences and fast on-device financial SMS pre-filter used by
 * [SmsReaderModule] and [SmsBroadcastReceiver] (ADR-0005 / BOW-09).
 *
 * Raw SMS text is evaluated strictly in-memory and never logged, stored, or transmitted.
 */
internal object SmsReaderPreferences {
  private const val PREFS_NAME = "personal_tracker_sms_reader"
  private const val KEY_BACKGROUND_ALERTS_ENABLED = "background_alerts_enabled"
  private const val KEY_NOTIFICATIONS_ENABLED = "notifications_enabled"
  private const val KEY_ACTIVE_EXPENSE_SPACE_OWNER_UID = "active_expense_space_owner_uid"
  private const val KEY_NOTIFICATION_SERVICE_URL = "notification_service_url"

  const val REVIEW_CHANNEL_ID = "personal-tracker-review-v2"
  const val REVIEW_CHANNEL_NAME = "Expense Review Queue"
  const val NOTIFICATION_ACCENT_COLOR = 0xFF3B82F6.toInt()
  const val REVIEW_DEEP_LINK = "personaltracker://transactions?tab=review"
  const val BACKGROUND_NOTIFICATION_ID = 4901

  fun isBackgroundAlertsEnabled(context: Context): Boolean {
    return context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getBoolean(KEY_BACKGROUND_ALERTS_ENABLED, false)
  }

  fun setBackgroundAlertsEnabled(context: Context, enabled: Boolean) {
    context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putBoolean(KEY_BACKGROUND_ALERTS_ENABLED, enabled)
      .apply()
  }

  fun isNotificationsEnabled(context: Context): Boolean {
    return context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getBoolean(KEY_NOTIFICATIONS_ENABLED, true)
  }

  fun setNotificationsEnabled(context: Context, enabled: Boolean) {
    context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putBoolean(KEY_NOTIFICATIONS_ENABLED, enabled)
      .apply()
  }

  fun getActiveExpenseSpaceOwnerUid(context: Context): String? {
    val value = context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_ACTIVE_EXPENSE_SPACE_OWNER_UID, null)
      ?.trim()
    return if (value.isNullOrEmpty()) null else value
  }

  fun setActiveExpenseSpaceOwnerUid(context: Context, ownerUid: String?) {
    val trimmed = ownerUid?.trim()
    val editor = context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
    if (trimmed.isNullOrEmpty()) {
      editor.remove(KEY_ACTIVE_EXPENSE_SPACE_OWNER_UID)
    } else {
      editor.putString(KEY_ACTIVE_EXPENSE_SPACE_OWNER_UID, trimmed)
    }
    editor.apply()
  }

  fun getNotificationServiceUrl(context: Context): String? {
    val value = context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_NOTIFICATION_SERVICE_URL, null)
      ?.trim()
    return if (value.isNullOrEmpty()) null else value
  }

  fun setNotificationServiceUrl(context: Context, url: String?) {
    val normalized = url?.trim()?.trimEnd('/')
    val editor = context.applicationContext
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
    if (normalized.isNullOrEmpty()) {
      editor.remove(KEY_NOTIFICATION_SERVICE_URL)
    } else {
      editor.putString(KEY_NOTIFICATION_SERVICE_URL, normalized)
    }
    editor.apply()
  }

  fun looksLikeFinancialTransactionSms(body: String): Boolean {
    return SmsCoreParser.isTransactionalSms(body) && SmsCoreParser.parseAmountPaise(body) != null
  }
}
