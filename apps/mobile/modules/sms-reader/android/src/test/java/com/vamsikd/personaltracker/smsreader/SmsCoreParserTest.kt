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
}
