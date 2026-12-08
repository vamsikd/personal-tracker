/**
 * Stage 1: Transactional SMS filter & deterministic hash normalization.
 * Rejects OTPs, promotional offers, credit card due reminders, and non-financial texts.
 */

export const SMS_IGNORE_PATTERNS: readonly RegExp[] = [
  /\botp\b/i,
  /\bone[\s-]?time[\s-]?password\b/i,
  /\bverification\s+code\b/i,
  /\bdo\s+not\s+share\b/i,
  /\bpre[-\s]?approved\b/i,
  /\bloan\s+offer\b/i,
  /\bcredit\s+limit\s+(?:increase|upgrade|offer)\b/i,
  /\bemi\s+offer\b/i,
  /\bapply\s+now\b/i,
  /\bwin\s+up\s+to\b/i,
  /\bcashback\s+offer\b/i,
  /\bstatement\s+is\s+generated\b/i,
  /\bminimum\s+amount\s+due\b/i,
  /\bpayment\s+due\s+on\b/i,
];

export const SMS_TRANSACTION_VERB_REGEX =
  /\b(debited|spent|paid|deducted|withdrawn|purchase|charged|sent|transferred|credited|received|deposited|refund(?:ed)?|reversed|txn)\b|\bused\s+(?:at|for|on)\b/i;

export function normalizeSmsForHash(body: string): string {
  return body.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isTransactionalSms(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed.length < 10) {
    return false;
  }
  for (const ignore of SMS_IGNORE_PATTERNS) {
    if (ignore.test(trimmed)) {
      return false;
    }
  }
  return SMS_TRANSACTION_VERB_REGEX.test(trimmed);
}
