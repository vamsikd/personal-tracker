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

  private val OTP_BLOCKLIST = listOf(
    "otp",
    "one time password",
    "one-time password",
    "verification code",
    "security code",
    "login code",
    "auth code",
    "do not share",
    "never share",
    "cvv",
  )

  private val CURRENCY_AMOUNT_REGEX = Regex(
    """(?:₹|\brs\.?|\binr\b)\s*\d[\d,]*(?:\.\d{1,2})?""",
    RegexOption.IGNORE_CASE,
  )

  private val TRANSACTION_CUE_REGEX = Regex(
    """\b(?:debited|credited|spent|paid|withdrawn|sent|received|transfer|transferred|upi|imps|neft|rtgs|purchase|purchased|txn|transaction|a/c|acct|card|vpa|pos|emi|autopay|mandate|refund)\b""",
    RegexOption.IGNORE_CASE,
  )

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
    val trimmed = body.trim()
    if (trimmed.length < 12) {
      return false
    }

    val lower = trimmed.lowercase()
    for (blocked in OTP_BLOCKLIST) {
      if (lower.contains(blocked)) {
        return false
      }
    }

    return CURRENCY_AMOUNT_REGEX.containsMatchIn(trimmed) &&
      TRANSACTION_CUE_REGEX.containsMatchIn(trimmed)
  }
}
