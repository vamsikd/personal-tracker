package com.vamsikd.personaltracker.smsreader

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * First-party, read-only Android SMS inbox reader for on-device transaction extraction (ADR-0005).
 * Never logs, transmits, or persists raw SMS bodies outside the calling JS runtime.
 */
class SmsReaderModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PersonalTrackerSmsReader")

    Function("hasReadSmsPermission") {
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_SMS,
      ) == PackageManager.PERMISSION_GRANTED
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
  }
}
