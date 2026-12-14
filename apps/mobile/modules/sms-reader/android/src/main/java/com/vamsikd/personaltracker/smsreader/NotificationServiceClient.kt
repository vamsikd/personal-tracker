package com.vamsikd.personaltracker.smsreader

import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import org.json.JSONArray
import org.json.JSONObject

/**
 * Lightweight, best-effort HTTP client for dispatching generic module-space
 * notification requests to `apps/services/notification-service` (`BOW-12`).
 */
internal object NotificationServiceClient {
  private const val HTTP_CONNECT_TIMEOUT_MS = 8_000
  private const val HTTP_READ_TIMEOUT_MS = 10_000

  fun buildModuleSpacePayload(
    idempotencyKey: String,
    moduleKey: String,
    eventType: String,
    spaceOwnerUid: String,
    roles: List<String>,
    excludeUid: String,
    title: String,
    body: String,
    deepLink: String,
  ): JSONObject {
    return JSONObject().apply {
      put("idempotencyKey", idempotencyKey)
      put("moduleKey", moduleKey)
      put("eventType", eventType)
      put(
        "target",
        JSONObject().apply {
          put("type", "moduleSpace")
          put("spaceOwnerUid", spaceOwnerUid)
          put("moduleKey", moduleKey)
          put("roles", JSONArray(roles))
          put("excludeUid", excludeUid)
        },
      )
      put(
        "notification",
        JSONObject().apply {
          put("title", title)
          put("body", body)
          put("deepLink", deepLink)
        },
      )
    }
  }

  fun dispatchSmsDraftBestEffort(
    serviceUrl: String,
    idToken: String?,
    spaceOwnerUid: String,
    senderUid: String,
    smsMessageHash: String,
    safeSummary: String,
  ) {
    if (idToken.isNullOrEmpty()) {
      return
    }

    var connection: HttpURLConnection? = null
    try {
      val endpoint = URL("$serviceUrl/api/v1/notifications/send")
      connection = (endpoint.openConnection() as? HttpURLConnection) ?: return
      connection.requestMethod = "POST"
      connection.connectTimeout = HTTP_CONNECT_TIMEOUT_MS
      connection.readTimeout = HTTP_READ_TIMEOUT_MS
      connection.doOutput = true
      connection.setRequestProperty("Authorization", "Bearer $idToken")
      connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")

      val payload = buildModuleSpacePayload(
        idempotencyKey = "sms_draft:$spaceOwnerUid:$smsMessageHash",
        moduleKey = "expenses",
        eventType = "sms_draft.created",
        spaceOwnerUid = spaceOwnerUid,
        roles = listOf("owner", "editor"),
        excludeUid = senderUid,
        title = "New transaction to review",
        body = safeSummary,
        deepLink = SmsReaderPreferences.REVIEW_DEEP_LINK,
      )

      OutputStreamWriter(connection.outputStream, StandardCharsets.UTF_8).use { writer ->
        writer.write(payload.toString())
        writer.flush()
      }

      val status = connection.responseCode
      val stream = if (status in 200..299) connection.inputStream else connection.errorStream
      stream?.use { it.readBytes() }
    } catch (_: Throwable) {
      // Best-effort only: Firestore draft persistence must never be rolled back.
    } finally {
      connection?.disconnect()
    }
  }
}
