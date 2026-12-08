import type { ExpenseType } from '../types';

/**
 * Stage 6: Counterparty (receiver for debits / sender for credits) extraction.
 * Extendable ordered rule lists: add new bank phrasing patterns without touching other stages.
 */

// Strip trailing Indian bank disclaimers/balance tails so phrases like
// "Cheque deposits in A/C are subject to clearing" never hijack counterparty extraction.
const SMS_BOILERPLATE_START_REGEX =
  /(?:[.;\n]\s*|\s+)(?:avl\.?\s*(?:bal|lmt|limit)|avail(?:able)?\.?\s*(?:bal|lmt|limit)|bal(?:ance)?[:\s]+(?:rs\.?|inr|₹)|cheque\s+deposits|to\s+dispute|dispute\s+call|not\s+you\b\??|if\s+not\s+(?:done|initiated)|call\s+\d{4,}|sms\s+block)[\s\S]*$/i;

export function stripSmsBoilerplate(body: string): string {
  return body.replace(SMS_BOILERPLATE_START_REGEX, '').trim();
}

// Structured Indian NEFT / IMPS / RTGS / UPI / IB Funds Transfer narrations, e.g.:
//   "IB FUNDS TRANSFER CR-XXXXXXXXXX6666-PRIYA SHARMA"
//   "NEFT CR-SBIN0001234-RAHUL SHARMA-UTR123"
//   "IMPS/P2A/434567890/RAHUL SHARMA"
//   "for UPI-112233445566-ACMECAFE" / "UPI/P2M/123456789012/SWIGGY"
export const TRANSFER_NARRATION_PATTERNS: readonly RegExp[] = [
  /\b(?:ib\s+funds\s+transfer|funds\s+transfer|neft|rtgs|imps|tpt|ft|upi)\s*(?:cr|dr)?[-/](?:(?:p2a|p2m|p2p|dr|cr)[-/])?(?:[A-Za-z0-9*xX•]+)[-/]([A-Za-z][A-Za-z0-9 &._']{1,48}?)(?=[-/.,;\n]|$)/i,
  /\bfor\s+upi[-/]([A-Za-z][A-Za-z0-9 &._']{1,48}?)(?=[-/.,;\n]|$)/i,
];

export const OUTGOING_COUNTERPARTY_PATTERNS: readonly RegExp[] = [
  /\b(?:at|towards|to)\s+([A-Za-z0-9*][A-Za-z0-9*@ &._'/-]{1,48}?)(?=\s+(?:on|by|via|ref|utr|upi|avl|avail|bal|not\s+you|if\s+not|using|from|for|dated)\b|[,;\n]|(?:\.(?:\s|$))|$)/i,
  /\binfo[:\s]+(?:upi\/(?:p2m|p2a|dr|cr)\/[^/\s]+\/)?([A-Za-z0-9][A-Za-z0-9 &._'-]{1,42}?)(?=\/|\s+(?:on|ref|avl|bal)\b|[.,;\n]|$)/i,
  /\bvpa\s+([a-z0-9._-]+)@[a-z0-9.-]+/i,
  /[.;\n]\s*([A-Za-z][A-Za-z0-9 &._'-]{1,48}?)\s+credited\b/i,
];

// Used first for incoming credits / refunds ("from <Name>", "by <Name>").
export const INCOMING_COUNTERPARTY_PATTERNS: readonly RegExp[] = [
  /\b(?:from|by)\s+([A-Za-z0-9][A-Za-z0-9 &._'/-]{1,48}?)(?=\s+(?:on|via|ref|utr|upi|avl|avail|bal|not\s+you|if\s+not|into|to|for|dated)\b|[.,;\n]|$)/i,
];

export function cleanCounterpartyCandidate(raw: string): string | null {
  const cleaned = raw
    .replace(/^(?:upi[-\s/]?|pos[-\s/]?|ecom[-\s/]?|neft[-\s/]?|imps[-\s/]?)/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[*._/\-\s]+|[*._/\-\s]+$/g, '')
    .trim();

  if (cleaned.length < 2) {
    return null;
  }
  // Reject pure digits, currency/account clauses, or generic words like "your account"
  if (
    /^\d+$/.test(cleaned) ||
    /^(?:your|a\/c|acct|account|bank|card|upi|clearing|dispute)$/i.test(cleaned) ||
    /\b(?:a\/c|acct|account|rs\.?|inr|your\s+card)\b/i.test(cleaned)
  ) {
    return null;
  }
  return cleaned.slice(0, 60);
}

export function parseSmsCounterparty(body: string, direction: ExpenseType): string | null {
  const sanitized = stripSmsBoilerplate(body);
  const patterns =
    direction === 'income' || direction === 'refund'
      ? [
          ...TRANSFER_NARRATION_PATTERNS,
          ...INCOMING_COUNTERPARTY_PATTERNS,
          ...OUTGOING_COUNTERPARTY_PATTERNS,
        ]
      : [...TRANSFER_NARRATION_PATTERNS, ...OUTGOING_COUNTERPARTY_PATTERNS];

  for (const pattern of patterns) {
    const match = pattern.exec(sanitized);
    if (match?.[1]) {
      const cleaned = cleanCounterpartyCandidate(match[1]);
      if (cleaned) {
        return cleaned;
      }
    }
  }
  return null;
}
