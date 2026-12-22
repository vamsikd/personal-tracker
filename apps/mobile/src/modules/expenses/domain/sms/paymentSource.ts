import type { PaymentSource, PaymentSourceType } from '../types';

/**
 * Stage 5: Account / card suffix extraction and Payment Source resolution.
 * Supports 4-digit card/account numbers, 3-digit masked bank accounts (ICICI/SBI `XX130`),
 * and user-configured comma-separated `smsMatchPatterns` (e.g., `XX130, 5130`).
 */

export const LAST_FOUR_PATTERNS: readonly RegExp[] = [
  /(?:credit\s+card|debit\s+card|rupay\s+card|card|a\/c|acct|acc\.?|account|cc|dc)\s*(?:no\.?\s*)?(?:ending(?:\s+with|\s+in)?\s*)?(?:[#xX*•.-]+\s*)?(\d{4})\b/i,
  /\b\d{1,6}(?:[xX*•]{2,}|\.{2,})[- ]?(\d{4})\b/i,
  /(?:^|[\s(\-/])(?:x{2,}|\*{2,}|•{2,}|\.{2,})\s*(\d{4})\b/i,
  /\bending\s+(?:with\s+|in\s+)?(?:[xX*•.]+\s*)?(\d{4})\b/i,
];

// ICICI / SBI frequently mask bank accounts to 3 digits (e.g., "ACCT XX130", "A/c X130").
export const LAST_THREE_MASKED_PATTERNS: readonly RegExp[] = [
  /(?:credit\s+card|debit\s+card|rupay\s+card|card|a\/c|acct|acc\.?|account|cc|dc)\s*(?:no\.?\s*)?(?:ending(?:\s+with|\s+in)?\s*)?[#xX*•.-]+\s*(\d{3})\b/i,
  /(?:^|[\s(\-/])(?:x{2,}|\*{2,}|•{2,}|\.{2,})\s*(\d{3})\b/i,
];

export function parseSmsAccountSuffix(body: string): string | null {
  for (const pattern of LAST_FOUR_PATTERNS) {
    const match = pattern.exec(body);
    if (match?.[1]) {
      return match[1];
    }
  }
  for (const pattern of LAST_THREE_MASKED_PATTERNS) {
    const match = pattern.exec(body);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

/**
 * Extracts all unique 4-digit and 3-digit masked account/card suffixes mentioned in an SMS.
 * Used for single-SMS self-transfer detection (e.g., "debited from ACCT XX130 towards Card 4521").
 */
export function extractAllSmsAccountSuffixes(body: string): string[] {
  const seen = new Set<string>();
  const results: string[] = [];

  for (const basePattern of [...LAST_FOUR_PATTERNS, ...LAST_THREE_MASKED_PATTERNS]) {
    const flags = basePattern.flags.includes('g') ? basePattern.flags : `${basePattern.flags}g`;
    const regex = new RegExp(basePattern.source, flags);
    let match = regex.exec(body);
    while (match) {
      if (match[1] && !seen.has(match[1])) {
        seen.add(match[1]);
        results.push(match[1]);
      }
      match = regex.exec(body);
    }
  }

  return results;
}

export function parseSmsMatchPatternsInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim().slice(0, 30);
    if (trimmed.length < 2) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
      if (result.length >= 10) {
        break;
      }
    }
  }
  return result;
}

export function suffixMatchesDigitToken(accountSuffix: string | null, digitToken: string): boolean {
  if (!accountSuffix) {
    return false;
  }
  if (accountSuffix === digitToken) {
    return true;
  }
  if (digitToken.length === 4 && accountSuffix.length === 3) {
    return digitToken.endsWith(accountSuffix);
  }
  if (accountSuffix.length === 4 && digitToken.length === 3) {
    return accountSuffix.endsWith(digitToken);
  }
  return false;
}

export function sourceMatchesCustomPattern(
  source: PaymentSource,
  bodyLower: string,
  accountSuffix: string | null,
): boolean {
  const patterns = source.smsMatchPatterns;
  if (!patterns || patterns.length === 0) {
    return false;
  }
  for (const rawPattern of patterns) {
    const pat = rawPattern.trim();
    if (pat.length < 2) {
      continue;
    }
    // Pure 3- or 4-digit numbers match only against extracted account/card suffixes
    // so they never false-match unrelated rupee amounts or reference numbers.
    if (/^\d{3,4}$/.test(pat)) {
      if (suffixMatchesDigitToken(accountSuffix, pat)) {
        return true;
      }
      continue;
    }
    if (bodyLower.length > 0 && bodyLower.includes(pat.toLowerCase())) {
      return true;
    }
    // Also support masked patterns like "XX130" or "*6004" during offline draft reconciliation.
    const maskedDigits = /(?:[xX*•.-]+)(\d{3,4})$/.exec(pat)?.[1];
    if (maskedDigits && suffixMatchesDigitToken(accountSuffix, maskedDigits)) {
      return true;
    }
  }
  return false;
}

export function sourceMatchesBankInBody(source: PaymentSource, bodyLower: string): boolean {
  const candidates = [source.institutionName, source.friendlyName]
    .filter((v): v is string => Boolean(v && v.trim().length > 0))
    .flatMap((v) =>
      v
        .toLowerCase()
        .split(/\s+/)
        .filter(
          (tok) =>
            tok.length >= 3 &&
            !['bank', 'card', 'credit', 'debit', 'account', 'savings', 'salary', 'rupay'].includes(
              tok,
            ),
        ),
    );
  return candidates.some((token) => bodyLower.includes(token));
}

function disambiguateSources(
  matching: readonly PaymentSource[],
  body: string,
): PaymentSource | null {
  if (matching.length === 1 && matching[0]) {
    return matching[0];
  }
  if (matching.length <= 1) {
    return null;
  }
  const bodyLower = body.toLowerCase();
  const byBank = matching.filter((s) => sourceMatchesBankInBody(s, bodyLower));
  if (byBank.length === 1 && byBank[0]) {
    return byBank[0];
  }

  const pool = byBank.length > 0 ? byBank : matching;
  const wantsCredit = /\bcredit\s+card\b/i.test(body);
  const wantsDebit = /\bdebit\s+card\b/i.test(body);
  const wantsBank = /\b(?:a\/c|acct|acc\.?|account)\b/i.test(body);
  const narrowed = wantsCredit
    ? pool.filter((s) => s.sourceType === 'credit_card')
    : wantsDebit
      ? pool.filter((s) => s.sourceType === 'debit_card')
      : wantsBank
        ? pool.filter((s) => s.sourceType === 'bank_account')
        : [];
  if (narrowed.length === 1 && narrowed[0]) {
    return narrowed[0];
  }
  return null;
}

export interface MatchedPaymentSourceResult {
  paymentSourceId: string | null;
  paymentSourceName: string;
  sourceType: PaymentSourceType;
  matchedLastFour: string | null;
}

export function matchPaymentSourceFromSms(
  body: string,
  accountSuffix: string | null,
  paymentSources: readonly PaymentSource[],
): MatchedPaymentSourceResult {
  const activeSources = paymentSources.filter((s) => s.isActive && s.deletedAt === null);
  const bodyLower = body.toLowerCase();

  // 1. Highest precision: exact 4-digit match on `lastFourDigits`
  if (accountSuffix && accountSuffix.length === 4) {
    const exactFour = activeSources.filter((s) => s.lastFourDigits === accountSuffix);
    const chosen = disambiguateSources(exactFour, body);
    if (chosen) {
      return {
        paymentSourceId: chosen.id,
        paymentSourceName: chosen.friendlyName,
        sourceType: chosen.sourceType,
        matchedLastFour: chosen.lastFourDigits,
      };
    }
  }

  // 2. Combined pool: 3-digit `lastFourDigits` suffix matches + custom `smsMatchPatterns`
  //    Combined together so bank-name / type disambiguation resolves collisions cleanly
  //    (e.g., ICICI pattern "XX130" vs SBI account ending "9130").
  const candidateMap = new Map<string, PaymentSource>();
  if (accountSuffix) {
    for (const s of activeSources) {
      if (s.lastFourDigits && suffixMatchesDigitToken(accountSuffix, s.lastFourDigits)) {
        candidateMap.set(s.id, s);
      }
    }
  }
  for (const s of activeSources) {
    if (sourceMatchesCustomPattern(s, bodyLower, accountSuffix)) {
      candidateMap.set(s.id, s);
    }
  }
  const candidates = Array.from(candidateMap.values());
  const chosenCandidate = disambiguateSources(candidates, body);
  if (chosenCandidate) {
    return {
      paymentSourceId: chosenCandidate.id,
      paymentSourceName: chosenCandidate.friendlyName,
      sourceType: chosenCandidate.sourceType,
      matchedLastFour:
        accountSuffix && accountSuffix.length === 4
          ? accountSuffix
          : chosenCandidate.lastFourDigits,
    };
  }

  const otherSource = activeSources.find((s) => s.id === 'src_other');
  return {
    paymentSourceId: otherSource?.id ?? 'src_other',
    paymentSourceName: otherSource?.friendlyName ?? 'Other',
    sourceType: 'other',
    matchedLastFour: accountSuffix && accountSuffix.length === 4 ? accountSuffix : null,
  };
}

/**
 * Returns true when a transaction/draft has no valid configured payment source
 * (null/empty, built-in `src_other`, or `sourceType === 'other'`).
 * Used to block SMS draft approval until the user picks a real card, bank account, or Cash.
 */
export function isUnassignedPaymentSource(
  paymentSourceId: string | null | undefined,
  sourceType?: PaymentSourceType | null,
): boolean {
  return !paymentSourceId || paymentSourceId === 'src_other' || sourceType === 'other';
}
