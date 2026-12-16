package com.vamsikd.personaltracker.smsreader

import java.io.File
import java.time.ZoneOffset
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SmsCoreParserTest {
  private fun loadGoldenVectors(): JSONArray {
    val candidates = listOf(
      File("src/modules/expenses/domain/sms/__tests__/goldenSmsVectors.json"),
      File("../../../../src/modules/expenses/domain/sms/__tests__/goldenSmsVectors.json"),
      File("apps/mobile/src/modules/expenses/domain/sms/__tests__/goldenSmsVectors.json"),
    )
    val file = candidates.firstOrNull { it.exists() }
      ?: error("Unable to locate goldenSmsVectors.json from ${File(".").absolutePath}")
    return JSONArray(file.readText(Charsets.UTF_8))
  }

  @Test
  fun matchesAllGoldenParityVectors() {
    val vectors = loadGoldenVectors()
    assertTrue("Expected at least 10 golden SMS vectors", vectors.length() >= 10)

    for (i in 0 until vectors.length()) {
      val v = vectors.getJSONObject(i)
      val id = v.getString("id")
      val body = v.getString("body")
      val receivedAtMs = v.getLong("receivedAtMs")
      val expectedTransactional = v.getBoolean("expectedTransactional")

      assertEquals("transactional mismatch for $id", expectedTransactional, SmsCoreParser.isTransactionalSms(body))

      if (!expectedTransactional) {
        assertNull("expected null parse for $id", SmsCoreParser.parse(body, receivedAtMs, ZoneOffset.UTC))
        assertFalse("expected pre-filter false for $id", SmsReaderPreferences.looksLikeFinancialTransactionSms(body))
        continue
      }

      assertTrue("expected pre-filter true for $id", SmsReaderPreferences.looksLikeFinancialTransactionSms(body))
      val parsed = SmsCoreParser.parse(body, receivedAtMs, ZoneOffset.UTC)
      assertNotNull("expected non-null parse for $id", parsed)
      parsed!!

      assertEquals("hash mismatch for $id", v.getString("expectedHash"), parsed.smsMessageHash)
      assertEquals("amount mismatch for $id", v.getLong("expectedAmountPaise"), parsed.amountPaise)
      assertEquals("type mismatch for $id", v.getString("expectedType"), parsed.type)
      assertEquals(
        "transferDirection mismatch for $id",
        if (v.isNull("expectedTransferDirection")) null else v.getString("expectedTransferDirection"),
        parsed.transferDirection,
      )
      assertEquals("date mismatch for $id", v.getString("expectedDate"), parsed.transactionDate)
      assertEquals(
        "accountSuffix mismatch for $id",
        if (v.isNull("expectedAccountSuffix")) null else v.getString("expectedAccountSuffix"),
        parsed.accountSuffix,
      )
      assertEquals(
        "cardLastFour mismatch for $id",
        if (v.isNull("expectedCardLastFour")) null else v.getString("expectedCardLastFour"),
        parsed.cardLastFour,
      )
      assertEquals(
        "rawCounterparty mismatch for $id",
        if (v.isNull("expectedCounterparty")) null else v.getString("expectedCounterparty"),
        parsed.rawCounterparty,
      )
      assertEquals("safeSummary mismatch for $id", v.getString("expectedSafeSummary"), parsed.safeSummary)
    }
  }

  @Test
  fun buildsValidFirestoreSmsDraftDocument() {
    val parsedThreeDigit = SmsCoreParser.parse(
      body = "ACCT XX130 debited for Rs 1,250.50 on 10/12/2026; SRI AYYAPPA STORE credited.",
      receivedAtMs = 1797242400000L,
      zoneId = ZoneOffset.UTC,
    )!!

    val doc = SmsCoreParser.buildSmsDraftDocument(
      parsed = parsedThreeDigit,
      sender = "   ",
      receivedAtIso = "2026-12-14T10:00:00Z",
      createdByUid = "user-uid-123",
      nowIso = "2026-12-14T10:00:05Z",
    )

    assertEquals(parsedThreeDigit.smsMessageHash, doc["id"])
    assertEquals(parsedThreeDigit.smsMessageHash, doc["smsMessageHash"])
    assertEquals("user-uid-123", doc["createdByUid"])
    assertEquals("2026-12-14T10:00:05Z", doc["createdAt"])
    assertEquals("2026-12-14T10:00:05Z", doc["updatedAt"])
    assertNull(doc["deletedAt"])
    assertEquals(1, doc["schemaVersion"])
    assertEquals(125050L, doc["amountPaise"])
    assertEquals("expense", doc["type"])
    assertNull(doc["categoryId"])
    assertNull(doc["categoryName"])
    assertEquals("SRI AYYAPPA STORE", doc["merchant"])
    assertEquals("SRI AYYAPPA STORE", doc["rawCounterparty"])
    assertEquals("2026-12-10", doc["transactionDate"])
    assertEquals("src_other", doc["paymentSourceId"])
    assertEquals("Other", doc["paymentSourceName"])
    assertEquals("other", doc["sourceType"])
    assertEquals("130", doc["accountSuffix"])
    assertNull(doc["cardLastFour"])
    assertEquals("sms_auto", doc["entryMethod"])
    assertEquals("Bank", doc["sender"])
    assertEquals(false, doc["manuallyEdited"])
  }

  @Test
  fun buildsGenericModuleSpaceNotificationPayload() {
    val payload = NotificationServiceClient.buildModuleSpacePayload(
      idempotencyKey = "sms_draft:owner-1:hash-abc",
      moduleKey = "expenses",
      eventType = "sms_draft.created",
      spaceOwnerUid = "owner-1",
      roles = listOf("owner", "editor"),
      excludeUid = "sender-2",
      title = "New transaction to review",
      body = "Vamsi spent ₹450 at SWIGGY",
      deepLink = SmsReaderPreferences.REVIEW_DEEP_LINK,
    )

    assertEquals("sms_draft:owner-1:hash-abc", payload.getString("idempotencyKey"))
    assertEquals("expenses", payload.getString("moduleKey"))
    assertEquals("sms_draft.created", payload.getString("eventType"))

    val target = payload.getJSONObject("target")
    assertEquals("moduleSpace", target.getString("type"))
    assertEquals("owner-1", target.getString("spaceOwnerUid"))
    assertEquals("expenses", target.getString("moduleKey"))
    assertEquals("sender-2", target.getString("excludeUid"))
    val roles = target.getJSONArray("roles")
    assertEquals(2, roles.length())
    assertEquals("owner", roles.getString(0))
    assertEquals("editor", roles.getString(1))

    val notification = payload.getJSONObject("notification")
    assertEquals("New transaction to review", notification.getString("title"))
    assertEquals("Vamsi spent ₹450 at SWIGGY", notification.getString("body"))
    assertEquals(SmsReaderPreferences.REVIEW_DEEP_LINK, notification.getString("deepLink"))
  }

  @Test
  fun formatsActorDisplayNameSummaries() {
    assertEquals("Vamsi", SmsCoreParser.extractActorFirstName("Vamsi Krishna"))
    assertEquals("Vamsi", SmsCoreParser.extractActorFirstName("D Vamsi Krishna"))
    assertEquals("Vamsi", SmsCoreParser.extractActorFirstName("D. Vamsi Krishna"))
    assertNull(SmsCoreParser.extractActorFirstName("   "))
    assertNull(SmsCoreParser.extractActorFirstName(null))

    assertEquals(
      "Vamsi spent ₹13,728.56 at AGODA",
      SmsCoreParser.formatSafeSummary("expense", 1372856L, "AGODA", "D Vamsi Krishna"),
    )
    assertEquals(
      "Spent ₹13,728.56 at AGODA",
      SmsCoreParser.formatSafeSummary("expense", 1372856L, "AGODA", null),
    )
    assertEquals(
      "Vamsi received ₹50,000 from ACME CORP",
      SmsCoreParser.formatSafeSummary("income", 5000000L, "ACME CORP", "Vamsi Krishna"),
    )
    assertEquals(
      "Received ₹50,000 from ACME CORP",
      SmsCoreParser.formatSafeSummary("income", 5000000L, "ACME CORP", null),
    )
    assertEquals(
      "Vamsi got a ₹450 refund from SWIGGY",
      SmsCoreParser.formatSafeSummary("refund", 45000L, "SWIGGY", "Vamsi"),
    )
    assertEquals(
      "Refund of ₹450 from SWIGGY",
      SmsCoreParser.formatSafeSummary("refund", 45000L, "SWIGGY", null),
    )
    assertEquals(
      "Vamsi transferred ₹5,000",
      SmsCoreParser.formatSafeSummary("transfer", 500000L, null, "Vamsi"),
    )
    assertEquals(
      "Transferred ₹5,000",
      SmsCoreParser.formatSafeSummary("transfer", 500000L, null, null),
    )
  }
}
