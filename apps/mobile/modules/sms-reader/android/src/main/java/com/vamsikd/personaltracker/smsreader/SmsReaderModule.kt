package com.vamsikd.personaltracker.smsreader

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

/**
 * First-party, read-only Android SMS inbox reader & instant bank alert bridge (ADR-0005, BOW-09).
 * Never logs, transmits, or persists raw SMS bodies outside the calling JS runtime.
 */
class SmsReaderModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PersonalTrackerSmsReader")

    Events(EVENT_BANK_SMS_RECEIVED)

    OnCreate {
      activeModuleRef = WeakReference(this@SmsReaderModule)
      isForeground = true
    }

    OnDestroy {
      if (activeModuleRef.get() === this@SmsReaderModule) {
        activeModuleRef.clear()
      }
      isForeground = false
      isObservingBankSms = false
    }

    OnActivityEntersForeground {
      isForeground = true
    }

    OnActivityEntersBackground {
      isForeground = false
    }

    OnStartObserving(EVENT_BANK_SMS_RECEIVED) {
      isObservingBankSms = true
    }

    OnStopObserving(EVENT_BANK_SMS_RECEIVED) {
      isObservingBankSms = false
    }

    Function("hasReadSmsPermission") {
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_SMS,
      ) == PackageManager.PERMISSION_GRANTED
    }

    Function("hasReceiveSmsPermission") {
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.RECEIVE_SMS,
      ) == PackageManager.PERMISSION_GRANTED
    }

    Function("isBackgroundSmsAlertsEnabled") {
      SmsReaderPreferences.isBackgroundAlertsEnabled(context)
    }

    Function("setBackgroundSmsAlertsEnabled") { enabled: Boolean ->
      SmsReaderPreferences.setBackgroundAlertsEnabled(context, enabled)
    }

    Function("setNativeNotificationsEnabled") { enabled: Boolean ->
      SmsReaderPreferences.setNotificationsEnabled(context, enabled)
    }

    Function("getActiveExpenseSpaceOwnerUid") {
      SmsReaderPreferences.getActiveExpenseSpaceOwnerUid(context)
    }

    Function("setActiveExpenseSpaceOwnerUid") { ownerUid: String? ->
      SmsReaderPreferences.setActiveExpenseSpaceOwnerUid(context, ownerUid)
    }

    Function("getNotificationServiceUrl") {
      SmsReaderPreferences.getNotificationServiceUrl(context)
    }

    Function("setNotificationServiceUrl") { url: String? ->
      SmsReaderPreferences.setNotificationServiceUrl(context, url)
    }

    AsyncFunction("readInboxSinceAsync") { sinceMs: Double, limit: Int ->
      val granted = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_SMS,
      ) == PackageManager.PERMISSION_GRANTED

      if (!granted) {
        throw SecurityException("READ_SMS permission has not been granted.")
      }

      val safeSinceMs = sinceMs.toLong().coerceAtLeast(0L)
      val safeLimit = limit.coerceIn(1, MAX_LIMIT)

      val projection = arrayOf(
        Telephony.Sms._ID,
        Telephony.Sms.ADDRESS,
        Telephony.Sms.BODY,
        Telephony.Sms.DATE,
      )
      val selection = "${Telephony.Sms.DATE} >= ?"
      val selectionArgs = arrayOf(safeSinceMs.toString())
      val sortOrder = "${Telephony.Sms.DATE} DESC"

      val results = mutableListOf<Map<String, Any>>()

      context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        projection,
        selection,
        selectionArgs,
        sortOrder,
      )?.use { cursor ->
        val idIdx = cursor.getColumnIndex(Telephony.Sms._ID)
        val addressIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
        val bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY)
        val dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE)

        while (cursor.moveToNext() && results.size < safeLimit) {
          val id = if (idIdx >= 0) cursor.getString(idIdx) ?: "" else ""
          val address = if (addressIdx >= 0) cursor.getString(addressIdx) ?: "" else ""
          val body = if (bodyIdx >= 0) cursor.getString(bodyIdx) ?: "" else ""
          val dateMs = if (dateIdx >= 0) cursor.getLong(dateIdx).toDouble() else 0.0

          results.add(
            mapOf(
              "id" to id,
              "address" to address,
              "body" to body,
              "dateMs" to dateMs,
            ),
          )
        }
      }

      results
    }
  }

  companion object {
    private const val MAX_LIMIT = 500
    internal const val EVENT_BANK_SMS_RECEIVED = "onBankSmsReceived"

    @Volatile
    private var activeModuleRef: WeakReference<SmsReaderModule> = WeakReference(null)

    @Volatile
    private var isForeground: Boolean = false

    @Volatile
    private var isObservingBankSms: Boolean = false

    /**
     * Dispatches an incoming bank SMS notification to JS if the module is alive.
     * Returns true only when the app is actively foregrounded with a JS subscriber
     * (so [SmsBroadcastReceiver] knows whether to also show a native background notification).
     */
    internal fun notifyBankSmsReceived(sender: String, dateMs: Long): Boolean {
      val module = activeModuleRef.get() ?: return false
      return try {
        module.sendEvent(
          EVENT_BANK_SMS_RECEIVED,
          mapOf(
            "sender" to sender,
            "dateMs" to dateMs.toDouble(),
          ),
        )
        isForeground && isObservingBankSms
      } catch (_: Throwable) {
        false
      }
    }
  }
}
