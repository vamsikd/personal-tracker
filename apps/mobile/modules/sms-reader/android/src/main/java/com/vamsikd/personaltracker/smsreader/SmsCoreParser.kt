package com.vamsikd.personaltracker.smsreader

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

data class ParsedSmsCore(
  val smsMessageHash: String,
  val normalizedSms: String,
  val amountPaise: Long,
  val type: String,
  val transferDirection: String?,
  val transactionDate: String,
  val transactionAt: String,
  val accountSuffix: String?,
  val cardLastFour: String?,
  val rawCounterparty: String?,
  val sourceSms: String,
  val safeSummary: String,
)

/**
 * Pure Kotlin core financial SMS extractor mirroring TypeScript Stages 1–6
 * (`apps/mobile/src/modules/expenses/domain/sms/`).
 *
 * Kept free of Android framework dependencies so JVM JUnit tests verify exact parity
 * against `goldenSmsVectors.json`. Full Payment Source, Alias, Category, and Tier-2
 * transfer pairing run automatically in TS `reconcileSmsDraft()` when the app opens.
 */
internal object SmsCoreParser {
  internal const val MAX_SOURCE_SMS_CHARS = 600
  private const val MAX_COUNTERPARTY_CHARS = 60

  private val WHITESPACE_REGEX = Regex("""\s+""")

  // Stage 1: Ignore patterns & transaction verb cue (mirrors filter.ts)
  private val SMS_IGNORE_PATTERNS = listOf(
    Regex("""\botp\b""", RegexOption.IGNORE_CASE),
    Regex("""\bone[\s-]?time[\s-]?password\b""", RegexOption.IGNORE_CASE),
    Regex("""\bverification\s+code\b""", RegexOption.IGNORE_CASE),
    Regex("""\bdo\s+not\s+share\b""", RegexOption.IGNORE_CASE),
    Regex("""\bpre[-\s]?approved\b""", RegexOption.IGNORE_CASE),
    Regex("""\bloan\s+offer\b""", RegexOption.IGNORE_CASE),
    Regex("""\bcredit\s+limit\s+(?:increase|upgrade|offer)\b""", RegexOption.IGNORE_CASE),
    Regex("""\bemi\s+offer\b""", RegexOption.IGNORE_CASE),
    Regex("""\bapply\s+now\b""", RegexOption.IGNORE_CASE),
    Regex("""\bwin\s+up\s+to\b""", RegexOption.IGNORE_CASE),
    Regex("""\bcashback\s+offer\b""", RegexOption.IGNORE_CASE),
    Regex("""\bstatement\s+is\s+generated\b""", RegexOption.IGNORE_CASE),
    Regex("""\bminimum\s+amount\s+due\b""", RegexOption.IGNORE_CASE),
    Regex("""\bpayment\s+due\s+on\b""", RegexOption.IGNORE_CASE),
  )

  private val SMS_TRANSACTION_VERB_REGEX = Regex(
    """\b(debited|spent|paid|deducted|withdrawn|purchase|charged|sent|transferred|credited|received|deposited|refund(?:ed)?|reversed|txn)\b|\bused\s+(?:at|for|on)\b""",
    RegexOption.IGNORE_CASE,
  )

  // Stage 2: Amount (mirrors amount.ts)
  private val SMS_AMOUNT_REGEX = Regex(
    """(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b""",
    RegexOption.IGNORE_CASE,
  )

  // Stage 3: Direction (mirrors direction.ts)
  private val REFUND_REGEX = Regex(
    """\b(refund(?:ed)?|reversed|reversal|cashback\s+credited)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val TRANSFER_PATTERNS = listOf(
    Regex("""\b(self\s+transfer|own\s+a/c|own\s+account)\b""", RegexOption.IGNORE_CASE),
    Regex("""\bcredit\s+card\s+(?:bill\s+)?(?:payment|pay)\b""", RegexOption.IGNORE_CASE),
    Regex(
      """\bpayment\s+(?:of\s+(?:rs\.?|inr|₹)?\s*[\d,.]+\s+)?(?:has\s+been\s+)?received\s+(?:towards|for|on)\s+(?:your\s+)?(?:[\w\s]{0,32})?(?:credit\s+)?card\b""",
      RegexOption.IGNORE_CASE,
    ),
    Regex("""\btowards\s+(?:your\s+)?(?:[\w\s]{0,32})?credit\s+card\b""", RegexOption.IGNORE_CASE),
    Regex(
      """\b(?:card\s+bill\s+payment|cc\s+bill\s+pay(?:ment)?|billpay\s+(?:for\s+)?(?:credit\s+)?card|cred\s+club)\b""",
      RegexOption.IGNORE_CASE,
    ),
  )

  private val INCOME_CREDIT_REGEX = Regex(
    """\b(credited|received|deposited|salary)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val DEBIT_VERB_REGEX = Regex(
    """\b(debited|spent|paid|deducted|withdrawn|charged)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val CASHFLOW_CREDIT_REGEX = Regex(
    """\b(credited|received|deposited|salary|refund(?:ed)?|reversed|reversal|cashback)\b""",
    RegexOption.IGNORE_CASE,
  )

  // Stage 4: Date (mirrors date.ts)
  private val MONTH_MAP = mapOf(
    "jan" to 1,
    "feb" to 2,
    "mar" to 3,
    "apr" to 4,
    "may" to 5,
    "jun" to 6,
    "jul" to 7,
    "aug" to 8,
    "sep" to 9,
    "sept" to 9,
    "oct" to 10,
    "nov" to 11,
    "dec" to 12,
  )

  private val DATE_TEXT_MONTH_REGEX = Regex(
    """\b(\d{1,2})[-\s/](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[-\s/](\d{2,4})\b""",
    RegexOption.IGNORE_CASE,
  )
  private val DATE_DMY_NUMERIC_REGEX = Regex("""\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b""")
  private val DATE_DM_NO_YEAR_REGEX = Regex("""\bon\s+(\d{1,2})[-/](\d{1,2})(?![-/]\d)\b""", RegexOption.IGNORE_CASE)
  private val DATE_YMD_REGEX = Regex("""\b(\d{4})-(\d{2})-(\d{2})\b""")

  // Stage 5: Account / card suffix (mirrors paymentSource.ts)
  private val LAST_FOUR_PATTERNS = listOf(
    Regex(
      """(?:credit\s+card|debit\s+card|rupay\s+card|card|a/c|acct|acc\.?|account|cc|dc)\s*(?:no\.?\s*)?(?:ending(?:\s+with|\s+in)?\s*)?(?:[#xX*•.\-]+\s*)?(\d{4})\b""",
      RegexOption.IGNORE_CASE,
    ),
    Regex("""\b\d{1,6}(?:[xX*•]{2,}|\.{2,})[- ]?(\d{4})\b"""),
    Regex("""(?:^|[\s(\-/])(?:x{2,}|\*{2,}|•{2,}|\.{2,})\s*(\d{4})\b""", RegexOption.IGNORE_CASE),
    Regex("""\bending\s+(?:with\s+|in\s+)?(?:[xX*•.]+\s*)?(\d{4})\b""", RegexOption.IGNORE_CASE),
  )

  private val LAST_THREE_MASKED_PATTERNS = listOf(
    Regex(
      """(?:credit\s+card|debit\s+card|rupay\s+card|card|a/c|acct|acc\.?|account|cc|dc)\s*(?:no\.?\s*)?(?:ending(?:\s+with|\s+in)?\s*)?[#xX*•.\-]+\s*(\d{3})\b""",
      RegexOption.IGNORE_CASE,
    ),
    Regex("""(?:^|[\s(\-/])(?:x{2,}|\*{2,}|•{2,}|\.{2,})\s*(\d{3})\b""", RegexOption.IGNORE_CASE),
  )

  // Stage 6: Counterparty (mirrors counterparty.ts)
  private val SMS_BOILERPLATE_START_REGEX = Regex(
    """(?:[.;\n]\s*|\s+)(?:avl\.?\s*(?:bal|lmt|limit)|avail(?:able)?\.?\s*(?:bal|lmt|limit)|bal(?:ance)?[:\s]+(?:rs\.?|inr|₹)|cheque\s+deposits|to\s+dispute|dispute\s+call|not\s+you\b\??|if\s+not\s+(?:done|initiated)|call\s+\d{4,}|sms\s+block)[\s\S]*$""",
    RegexOption.IGNORE_CASE,
  )

  private val TRANSFER_NARRATION_PATTERNS = listOf(
    Regex(
      """\b(?:ib\s+funds\s+transfer|funds\s+transfer|neft|rtgs|imps|tpt|ft|upi)\s*(?:cr|dr)?[-/](?:(?:p2a|p2m|p2p|dr|cr)[-/])?(?:[A-Za-z0-9*xX•]+)[-/]([A-Za-z][A-Za-z0-9 &._']{1,48}?)(?=[-/.,;\n]|$)""",
      RegexOption.IGNORE_CASE,
    ),
    Regex("""\bfor\s+upi[-/]([A-Za-z][A-Za-z0-9 &._']{1,48}?)(?=[-/.,;\n]|$)""", RegexOption.IGNORE_CASE),
  )

  private val OUTGOING_COUNTERPARTY_PATTERNS = listOf(
    Regex(
      """\b(?:at|towards|to)\s+([A-Za-z0-9*][A-Za-z0-9*@ &._'/\-]{1,48}?)(?=\s+(?:on|by|via|ref|utr|upi|avl|avail|bal|not\s+you|if\s+not|using|from|for|dated)\b|[,;\n]|(?:\.(?:\s|$))|$)""",
      RegexOption.IGNORE_CASE,
    ),
    Regex(
      """\binfo[:\s]+(?:upi/(?:p2m|p2a|dr|cr)/[^/\s]+/)?([A-Za-z0-9][A-Za-z0-9 &._'\-]{1,42}?)(?=/|\s+(?:on|ref|avl|bal)\b|[.,;\n]|$)""",
      RegexOption.IGNORE_CASE,
    ),
    Regex("""\bvpa\s+([a-z0-9._\-]+)@[a-z0-9.\-]+""", RegexOption.IGNORE_CASE),
    Regex("""[.;\n]\s*([A-Za-z][A-Za-z0-9 &._'\-]{1,48}?)\s+credited\b""", RegexOption.IGNORE_CASE),
  )

  private val INCOMING_COUNTERPARTY_PATTERNS = listOf(
    Regex(
      """\b(?:from|by)\s+([A-Za-z0-9][A-Za-z0-9 &._'/\-]{1,48}?)(?=\s+(?:on|via|ref|utr|upi|avl|avail|bal|not\s+you|if\s+not|into|to|for|dated)\b|[.,;\n]|$)""",
      RegexOption.IGNORE_CASE,
    ),
  )

  private val COUNTERPARTY_PREFIX_REGEX = Regex(
    """^(?:upi[-\s/]?|pos[-\s/]?|ecom[-\s/]?|neft[-\s/]?|imps[-\s/]?)""",
    RegexOption.IGNORE_CASE,
  )
  private val COUNTERPARTY_EDGE_TRIM_REGEX = Regex("""^[*._/\-\s]+|[*._/\-\s]+$""")
  private val PURE_DIGITS_REGEX = Regex("""^\d+$""")
  private val GENERIC_WORD_REGEX = Regex(
    """^(?:your|a/c|acct|account|bank|card|upi|clearing|dispute)$""",
    RegexOption.IGNORE_CASE,
  )
  private val ACCOUNT_CLAUSE_REGEX = Regex(
    """\b(?:a/c|acct|account|rs\.?|inr|your\s+card)\b""",
    RegexOption.IGNORE_CASE,
  )

  fun normalizeSmsForHash(body: String): String {
    return body.trim().lowercase(Locale.ROOT).replace(WHITESPACE_REGEX, " ")
  }

  fun sha256Hex(normalized: String): String {
    val digest = MessageDigest.getInstance("SHA-256")
      .digest(normalized.toByteArray(StandardCharsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
  }

  fun isTransactionalSms(body: String): Boolean {
    val trimmed = body.trim()
    if (trimmed.length < 10) {
      return false
    }
    if (SMS_IGNORE_PATTERNS.any { it.containsMatchIn(trimmed) }) {
      return false
    }
    return SMS_TRANSACTION_VERB_REGEX.containsMatchIn(trimmed)
  }

  fun parseAmountPaise(body: String): Long? {
    val match = SMS_AMOUNT_REGEX.find(body) ?: return null
    val rawDigits = match.groupValues.getOrNull(1)?.replace(",", "") ?: return null
    val numeric = rawDigits.toDoubleOrNull() ?: return null
    if (!numeric.isFinite() || numeric <= 0.0) {
      return null
    }
    return (numeric * 100.0).roundToLong()
  }

  fun parseDirection(body: String): String {
    if (REFUND_REGEX.containsMatchIn(body)) {
      return "refund"
    }
    if (TRANSFER_PATTERNS.any { it.containsMatchIn(body) }) {
      return "transfer"
    }
    if (INCOME_CREDIT_REGEX.containsMatchIn(body) && !DEBIT_VERB_REGEX.containsMatchIn(body)) {
      return "income"
    }
    return "expense"
  }

  fun parseCashFlowDirection(body: String): String {
    val hasCreditVerb = CASHFLOW_CREDIT_REGEX.containsMatchIn(body)
    val hasDebitVerb = DEBIT_VERB_REGEX.containsMatchIn(body)
    return if (hasCreditVerb && !hasDebitVerb) "in" else "out"
  }

  fun parseDateIso(
    body: String,
    receivedAtMs: Long,
    zoneId: ZoneId = ZoneId.systemDefault(),
  ): String {
    DATE_YMD_REGEX.find(body)?.let { m ->
      val year = m.groupValues[1].toInt()
      val month = m.groupValues[2].toInt()
      val day = m.groupValues[3].toInt()
      if (isValidCalendarDate(year, month, day)) {
        return formatIsoDate(year, month, day)
      }
    }

    DATE_TEXT_MONTH_REGEX.find(body)?.let { m ->
      val day = m.groupValues[1].toInt()
      val month = MONTH_MAP[m.groupValues[2].lowercase(Locale.ROOT)]
      val year = normalizeYear(m.groupValues[3].toInt())
      if (month != null && isValidCalendarDate(year, month, day)) {
        return formatIsoDate(year, month, day)
      }
    }

    DATE_DMY_NUMERIC_REGEX.find(body)?.let { m ->
      val day = m.groupValues[1].toInt()
      val month = m.groupValues[2].toInt()
      val year = normalizeYear(m.groupValues[3].toInt())
      if (isValidCalendarDate(year, month, day)) {
        return formatIsoDate(year, month, day)
      }
    }

    DATE_DM_NO_YEAR_REGEX.find(body)?.let { m ->
      val day = m.groupValues[1].toInt()
      val month = m.groupValues[2].toInt()
      val refLocalDate = Instant.ofEpochMilli(receivedAtMs).atZone(zoneId).toLocalDate()
      var year = refLocalDate.year
      if (isValidCalendarDate(year, month, day)) {
        val candidateDate = LocalDate.of(year, month, day)
        if (candidateDate.toEpochDay() - refLocalDate.toEpochDay() > 30L) {
          year -= 1
        }
      }
      if (isValidCalendarDate(year, month, day)) {
        return formatIsoDate(year, month, day)
      }
    }

    return Instant.ofEpochMilli(receivedAtMs).atZone(zoneId).toLocalDate().toString()
  }

  fun parseAccountSuffix(body: String): String? {
    for (pattern in LAST_FOUR_PATTERNS) {
      val match = pattern.find(body)
      val token = match?.groupValues?.getOrNull(1)
      if (!token.isNullOrEmpty()) {
        return token
      }
    }
    for (pattern in LAST_THREE_MASKED_PATTERNS) {
      val match = pattern.find(body)
      val token = match?.groupValues?.getOrNull(1)
      if (!token.isNullOrEmpty()) {
        return token
      }
    }
    return null
  }

  fun parseCounterparty(body: String, direction: String): String? {
    val sanitized = SMS_BOILERPLATE_START_REGEX.replace(body, "").trim()
    val patterns = if (direction == "income" || direction == "refund") {
      TRANSFER_NARRATION_PATTERNS + INCOMING_COUNTERPARTY_PATTERNS + OUTGOING_COUNTERPARTY_PATTERNS
    } else {
      TRANSFER_NARRATION_PATTERNS + OUTGOING_COUNTERPARTY_PATTERNS
    }

    for (pattern in patterns) {
      val match = pattern.find(sanitized)
      val raw = match?.groupValues?.getOrNull(1) ?: continue
      val cleaned = cleanCounterpartyCandidate(raw)
      if (cleaned != null) {
        return cleaned
      }
    }
    return null
  }

  fun formatPaiseCompact(paise: Long): String {
    val isNegative = paise < 0
    val absPaise = abs(paise)
    val rupeesPart = absPaise / 100L
    val paisePart = (absPaise % 100L).toInt()
    val groupedRupees = groupIndianDigits(rupeesPart.toString())
    val prefix = if (isNegative) "-₹" else "₹"
    return if (paisePart == 0) {
      "$prefix$groupedRupees"
    } else {
      "$prefix$groupedRupees.${"%02d".format(paisePart)}"
    }
  }

  private const val MAX_ACTOR_NAME_CHARS = 24

  fun extractActorFirstName(displayName: String?): String? {
    val trimmed = displayName?.trim() ?: return null
    if (trimmed.isEmpty()) {
      return null
    }
    val parts = trimmed.split(WHITESPACE_REGEX)
    val first = parts.firstOrNull() ?: ""
    val candidate = if (parts.size >= 2 && first.trimEnd('.').length == 1) {
      parts[1]
    } else {
      first
    }
    val bounded = candidate.take(MAX_ACTOR_NAME_CHARS).trim()
    return bounded.ifEmpty { null }
  }

  fun formatSafeSummary(
    type: String,
    amountPaise: Long,
    counterparty: String?,
    actorDisplayName: String? = null,
  ): String {
    val amountText = formatPaiseCompact(amountPaise)
    val safeCounterparty = counterparty?.trim()?.takeIf { it.isNotEmpty() }
    val actor = extractActorFirstName(actorDisplayName)
    return when (type) {
      "income" -> if (actor != null) {
        if (safeCounterparty != null) {
          "$actor received $amountText from $safeCounterparty"
        } else {
          "$actor received $amountText"
        }
      } else {
        if (safeCounterparty != null) {
          "Received $amountText from $safeCounterparty"
        } else {
          "Received $amountText"
        }
      }
      "refund" -> if (actor != null) {
        if (safeCounterparty != null) {
          "$actor got a $amountText refund from $safeCounterparty"
        } else {
          "$actor got a $amountText refund"
        }
      } else {
        if (safeCounterparty != null) {
          "Refund of $amountText from $safeCounterparty"
        } else {
          "Refund of $amountText"
        }
      }
      "transfer" -> if (actor != null) {
        "$actor transferred $amountText"
      } else {
        "Transferred $amountText"
      }
      else -> if (actor != null) {
        if (safeCounterparty != null) {
          "$actor spent $amountText at $safeCounterparty"
        } else {
          "$actor spent $amountText"
        }
      } else {
        if (safeCounterparty != null) {
          "Spent $amountText at $safeCounterparty"
        } else {
          "Spent $amountText"
        }
      }
    }
  }

  fun parse(
    body: String,
    receivedAtMs: Long,
    zoneId: ZoneId = ZoneId.systemDefault(),
  ): ParsedSmsCore? {
    val trimmed = body.trim()
    if (!isTransactionalSms(trimmed)) {
      return null
    }
    val amountPaise = parseAmountPaise(trimmed) ?: return null
    val type = parseDirection(trimmed)
    val transferDirection = if (type == "transfer") parseCashFlowDirection(trimmed) else null
    val accountSuffix = parseAccountSuffix(trimmed)
    val cardLastFour = if (accountSuffix?.length == 4) accountSuffix else null
    val transactionDate = parseDateIso(trimmed, receivedAtMs, zoneId)
    val transactionAt = Instant.ofEpochMilli(receivedAtMs).toString()
    val rawCounterparty = parseCounterparty(trimmed, type)
    val normalizedSms = normalizeSmsForHash(trimmed)
    val smsMessageHash = sha256Hex(normalizedSms)

    return ParsedSmsCore(
      smsMessageHash = smsMessageHash,
      normalizedSms = normalizedSms,
      amountPaise = amountPaise,
      type = type,
      transferDirection = transferDirection,
      transactionDate = transactionDate,
      transactionAt = transactionAt,
      accountSuffix = accountSuffix,
      cardLastFour = cardLastFour,
      rawCounterparty = rawCounterparty,
      sourceSms = trimmed.take(MAX_SOURCE_SMS_CHARS),
      safeSummary = formatSafeSummary(type, amountPaise, rawCounterparty),
    )
  }

  /**
   * Builds a Firestore-compatible `SmsDraft` map matching `validBaseEntityCreate` and
   * `validSmsDraftFields` in `apps/mobile/firestore.rules`.
   */
  fun buildSmsDraftDocument(
    parsed: ParsedSmsCore,
    sender: String,
    receivedAtIso: String,
    createdByUid: String,
    nowIso: String,
  ): Map<String, Any?> {
    val safeSender = sender.trim().take(64).ifEmpty { "Bank" }
    return mapOf(
      "id" to parsed.smsMessageHash,
      "createdByUid" to createdByUid,
      "createdAt" to nowIso,
      "updatedAt" to nowIso,
      "deletedAt" to null,
      "schemaVersion" to 1,
      "amountPaise" to parsed.amountPaise,
      "type" to parsed.type,
      "categoryId" to null,
      "categoryName" to null,
      "subcategory" to null,
      "merchant" to parsed.rawCounterparty,
      "notes" to parsed.rawCounterparty,
      "description" to null,
      "transactionDate" to parsed.transactionDate,
      "transactionAt" to parsed.transactionAt,
      "paymentSourceId" to "src_other",
      "paymentSourceName" to "Other",
      "sourceType" to "other",
      "cardLastFour" to parsed.cardLastFour,
      "entryMethod" to "sms_auto",
      "smsMessageHash" to parsed.smsMessageHash,
      "sourceSms" to parsed.sourceSms,
      "sender" to safeSender,
      "receivedAt" to receivedAtIso,
      "rawCounterparty" to parsed.rawCounterparty,
      "accountSuffix" to parsed.accountSuffix,
      "transferDirection" to parsed.transferDirection,
      "transferDirectionLabel" to null,
      "manuallyEdited" to false,
    )
  }

  private fun cleanCounterpartyCandidate(raw: String): String? {
    var cleaned = COUNTERPARTY_PREFIX_REGEX.replace(raw, "")
    cleaned = WHITESPACE_REGEX.replace(cleaned, " ")
    cleaned = COUNTERPARTY_EDGE_TRIM_REGEX.replace(cleaned, "").trim()

    if (cleaned.length < 2) {
      return null
    }
    if (
      PURE_DIGITS_REGEX.matches(cleaned) ||
      GENERIC_WORD_REGEX.matches(cleaned) ||
      ACCOUNT_CLAUSE_REGEX.containsMatchIn(cleaned)
    ) {
      return null
    }
    return cleaned.take(MAX_COUNTERPARTY_CHARS)
  }

  private fun normalizeYear(rawYear: Int): Int {
    return if (rawYear < 100) 2000 + rawYear else rawYear
  }

  private fun isValidCalendarDate(year: Int, month: Int, day: Int): Boolean {
    if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return false
    }
    return try {
      LocalDate.of(year, month, day)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun formatIsoDate(year: Int, month: Int, day: Int): String {
    return "%04d-%02d-%02d".format(year, month, day)
  }

  private fun groupIndianDigits(intStr: String): String {
    if (intStr.length <= 3) {
      return intStr
    }
    val lastThree = intStr.takeLast(3)
    val leading = intStr.dropLast(3)
    val grouped = StringBuilder()
    for (i in leading.indices) {
      if (i > 0 && (leading.length - i) % 2 == 0) {
        grouped.append(',')
      }
      grouped.append(leading[i])
    }
    return "$grouped,$lastThree"
  }
}
