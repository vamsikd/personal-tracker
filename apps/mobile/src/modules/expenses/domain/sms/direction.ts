import type { ExpenseType, TransferDirection } from '../types';

/**
 * Stage 3: Transaction direction / type classifier (`expense` | `income` | `transfer` | `refund`).
 * Note: Debit verbs take precedence over `credited` so ICICI UPI debits like
 * "ACCT XX130 debited ... SRI AYYAPPA SW credited" classify cleanly as `expense`.
 */
const TRANSFER_PATTERNS: readonly RegExp[] = [
  /\b(self\s+transfer|own\s+a\/c|own\s+account)\b/i,
  /\bcredit\s+card\s+(?:bill\s+)?(?:payment|pay)\b/i,
  /\bpayment\s+(?:of\s+(?:rs\.?|inr|₹)?\s*[\d,.]+\s+)?(?:has\s+been\s+)?received\s+(?:towards|for|on)\s+(?:your\s+)?(?:[\w\s]{0,32})?(?:credit\s+)?card\b/i,
  /\btowards\s+(?:your\s+)?(?:[\w\s]{0,32})?credit\s+card\b/i,
  /\b(?:card\s+bill\s+payment|cc\s+bill\s+pay(?:ment)?|billpay\s+(?:for\s+)?(?:credit\s+)?card|cred\s+club)\b/i,
];

export function parseSmsDirection(body: string): ExpenseType {
  if (/\b(refund(?:ed)?|reversed|reversal|cashback\s+credited)\b/i.test(body)) {
    return 'refund';
  }
  if (TRANSFER_PATTERNS.some((pattern) => pattern.test(body))) {
    return 'transfer';
  }
  if (
    /\b(credited|received|deposited|salary)\b/i.test(body) &&
    !/\b(debited|spent|paid|deducted|withdrawn|charged)\b/i.test(body)
  ) {
    return 'income';
  }
  return 'expense';
}

/**
 * Determines cash-flow direction (`'in'` = money entering account/card, `'out'` = money leaving)
 * directly from SMS credit vs debit verbs. Used to preserve `+` / `−` signs on `transfer` entries.
 */
export function parseSmsCashFlowDirection(body: string): TransferDirection {
  const hasCreditVerb = /\b(credited|received|deposited|salary|refund(?:ed)?|reversed|reversal|cashback)\b/i.test(
    body,
  );
  const hasDebitVerb = /\b(debited|spent|paid|deducted|withdrawn|charged)\b/i.test(body);
  if (hasCreditVerb && !hasDebitVerb) {
    return 'in';
  }
  return 'out';
}
