import { recognizeMerchantAndCategory } from './merchantRecognizer';
import {
  type ExpenseCategory,
  type ExpenseType,
  formatLocalDateIso,
  type LocalSmsDraft,
  type MerchantAlias,
  type ParsedSmsTransaction,
  type PaymentSource,
  type PaymentSourceType,
} from './types';

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const IGNORE_PATTERNS: readonly RegExp[] = [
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

const TRANSACTION_VERB_REGEX =
  /\b(debited|spent|paid|deducted|withdrawn|purchase|charged|sent|transferred|credited|received|deposited|refund(?:ed)?|reversed)\b/i;

const AMOUNT_REGEX =
  /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i;

const LAST_FOUR_PATTERNS: readonly RegExp[] = [
  /(?:card|a\/c|acct|account|no\.?)\s*(?:ending(?:\s+with|\s+in)?|no\.?|#|xx+|x+|\*+)\s*(\d{4})\b/i,
  /\b(?:xx+|x{2,}|\*{2,})(\d{4})\b/i,
  /\bending\s+(?:with\s+|in\s+)?(\d{4})\b/i,
];

const MERCHANT_PATTERNS: readonly RegExp[] = [
  /\b(?:at|towards|to)\s+([A-Za-z0-9][A-Za-z0-9 &._'/-]{1,48}?)(?=\s+(?:on|via|ref|utr|upi|avl|avail|bal|not\s+you|if\s+not|using|from|for|dated)\b|[.,;\n]|$)/i,
  /\binfo[:\s]+(?:upi\/(?:p2m|p2a|dr|cr)\/[^/\s]+\/)?([A-Za-z0-9][A-Za-z0-9 &._'-]{1,42}?)(?=\/|\s+(?:on|ref|avl|bal)\b|[.,;\n]|$)/i,
  /\bvpa\s+([a-z0-9._-]+)@[a-z0-9.-]+/i,
];

const DATE_TEXT_MONTH_REGEX = /\b(\d{1,2})[-\s/](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[-\s/](\d{2,4})\b/i;
const DATE_DMY_NUMERIC_REGEX = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/;
const DATE_YMD_REGEX = /\b(\d{4})-(\d{2})-(\d{2})\b/;

export function normalizeSmsForHash(body: string): string {
  return body.trim().toLowerCase().replace(/\s+/g, ' ');
}

function extractAmountPaise(body: string): number | null {
  const match = AMOUNT_REGEX.exec(body);
  if (!match?.[1]) {
    return null;
  }
  const numeric = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null;
  }
  return Math.round(numeric * 100);
}

function detectTransactionType(body: string): ExpenseType {
  if (/\b(refund(?:ed)?|reversed|reversal|cashback\s+credited)\b/i.test(body)) {
    return 'refund';
  }
  if (/\b(self\s+transfer|own\s+a\/c|own\s+account)\b/i.test(body)) {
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

function extractLastFour(body: string): string | null {
  for (const pattern of LAST_FOUR_PATTERNS) {
    const match = pattern.exec(body);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

function cleanMerchantCandidate(raw: string): string | null {
  const cleaned = raw
    .replace(/^(?:upi[-\s/]?|pos[-\s/]?|ecom[-\s/]?|neft[-\s/]?|imps[-\s/]?)/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-_./\s]+|[-_./\s]+$/g, '')
    .trim();

  if (cleaned.length < 2) {
    return null;
  }
  // Reject pure digits or generic words like "your account"
  if (/^\d+$/.test(cleaned) || /^(?:your|a\/c|account|bank|card|upi)$/i.test(cleaned)) {
    return null;
  }
  return cleaned.slice(0, 60);
}

function extractMerchant(body: string): string | null {
  for (const pattern of MERCHANT_PATTERNS) {
    const match = pattern.exec(body);
    if (match?.[1]) {
      const cleaned = cleanMerchantCandidate(match[1]);
      if (cleaned) {
        return cleaned;
      }
    }
  }
  return null;
}

function normalizeYear(rawYear: number): number {
  return rawYear < 100 ? 2000 + rawYear : rawYear;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function extractDateIso(body: string, fallbackIso?: string): string {
  const ymd = DATE_YMD_REGEX.exec(body);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const textMonth = DATE_TEXT_MONTH_REGEX.exec(body);
  if (textMonth) {
    const day = Number(textMonth[1]);
    const month = MONTH_MAP[textMonth[2]?.toLowerCase() ?? ''];
    const year = normalizeYear(Number(textMonth[3]));
    if (month && isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const dmy = DATE_DMY_NUMERIC_REGEX.exec(body);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = normalizeYear(Number(dmy[3]));
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  if (fallbackIso) {
    const parsed = new Date(fallbackIso);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalDateIso(parsed);
    }
  }

  return formatLocalDateIso(new Date());
}

export function matchPaymentSourceFromSms(
  body: string,
  lastFour: string | null,
  paymentSources: readonly PaymentSource[],
): {
  paymentSourceId: string | null;
  paymentSourceName: string;
  sourceType: PaymentSourceType;
} {
  const activeSources = paymentSources.filter((s) => s.isActive && s.deletedAt === null);

  if (lastFour) {
    const matching = activeSources.filter((s) => s.lastFourDigits === lastFour);
    if (matching.length === 1 && matching[0]) {
      return {
        paymentSourceId: matching[0].id,
        paymentSourceName: matching[0].friendlyName,
        sourceType: matching[0].sourceType,
      };
    }
    if (matching.length > 1) {
      // Disambiguate credit vs debit/bank when SMS mentions card type explicitly
      const wantsCredit = /\bcredit\s+card\b/i.test(body);
      const wantsDebit = /\bdebit\s+card\b/i.test(body);
      const narrowed = wantsCredit
        ? matching.filter((s) => s.sourceType === 'credit_card')
        : wantsDebit
          ? matching.filter((s) => s.sourceType === 'debit_card')
          : [];
      if (narrowed.length === 1 && narrowed[0]) {
        return {
          paymentSourceId: narrowed[0].id,
          paymentSourceName: narrowed[0].friendlyName,
          sourceType: narrowed[0].sourceType,
        };
      }
    }
  }

  const otherSource = activeSources.find((s) => s.id === 'src_other');
  return {
    paymentSourceId: otherSource?.id ?? 'src_other',
    paymentSourceName: otherSource?.friendlyName ?? 'Other',
    sourceType: 'other',
  };
}

/**
 * Pure-TS Indian financial SMS parser (HDFC, ICICI, SBI, Axis, Kotak, UPI, Cards).
 * Returns `null` for OTPs, promotional messages, or non-transactional alerts.
 */
export function parseFinancialSms(params: {
  body: string;
  receivedAtIso?: string;
  paymentSources: readonly PaymentSource[];
  aliases: readonly MerchantAlias[];
  categories: readonly ExpenseCategory[];
}): ParsedSmsTransaction | null {
  const body = params.body.trim();
  if (body.length < 10) {
    return null;
  }

  for (const ignore of IGNORE_PATTERNS) {
    if (ignore.test(body)) {
      return null;
    }
  }

  if (!TRANSACTION_VERB_REGEX.test(body)) {
    return null;
  }

  const amountPaise = extractAmountPaise(body);
  if (amountPaise === null) {
    return null;
  }

  const type = detectTransactionType(body);
  const cardLastFour = extractLastFour(body);
  const rawMerchant = extractMerchant(body);
  const transactionDate = extractDateIso(body, params.receivedAtIso);
  const matchedSource = matchPaymentSourceFromSms(body, cardLastFour, params.paymentSources);

  const suggestion = rawMerchant
    ? recognizeMerchantAndCategory(rawMerchant, params.aliases, params.categories)
    : null;

  let fallbackCategoryId: string | null = null;
  let fallbackCategoryName: string | null = null;
  if (!suggestion) {
    const defaultCatId =
      type === 'income'
        ? 'cat_other_income'
        : type === 'refund'
          ? 'cat_refund'
          : type === 'transfer'
            ? 'cat_transfer'
            : null;
    if (defaultCatId) {
      const found = params.categories.find((c) => c.id === defaultCatId);
      if (found) {
        fallbackCategoryId = found.id;
        fallbackCategoryName = found.name;
      }
    }
  }

  return {
    amountPaise,
    type,
    merchant: suggestion?.merchantName ?? rawMerchant,
    cardLastFour,
    transactionDate,
    paymentSourceId: matchedSource.paymentSourceId,
    paymentSourceName: matchedSource.paymentSourceName,
    sourceType: matchedSource.sourceType,
    suggestedCategoryId: suggestion?.categoryId ?? fallbackCategoryId,
    suggestedCategoryName: suggestion?.categoryName ?? fallbackCategoryName,
    suggestedMerchantName: suggestion?.merchantName ?? null,
    normalizedSms: normalizeSmsForHash(body),
  };
}

/**
 * Re-matches a cached pending SMS draft against the user's latest Payment Sources,
 * Merchant Aliases, and Categories so newly added cards (last 4 digits) or aliases
 * take effect immediately on drafts already sitting in the In Review queue.
 */
export function reconcileSmsDraft(params: {
  draft: LocalSmsDraft;
  paymentSources: readonly PaymentSource[];
  aliases: readonly MerchantAlias[];
  categories: readonly ExpenseCategory[];
}): LocalSmsDraft {
  const { draft, paymentSources, aliases, categories } = params;
  const activeSources = paymentSources.filter((s) => s.isActive && s.deletedAt === null);

  let matchedPaymentSourceId = draft.matchedPaymentSourceId;
  let matchedPaymentSourceName = draft.matchedPaymentSourceName;
  let matchedSourceType = draft.matchedSourceType;

  const existingActiveCustom = activeSources.find(
    (s) =>
      !s.isBuiltIn &&
      s.id === draft.matchedPaymentSourceId &&
      (!draft.parsedLastFour || s.lastFourDigits === draft.parsedLastFour),
  );

  if (existingActiveCustom) {
    matchedPaymentSourceId = existingActiveCustom.id;
    matchedPaymentSourceName = existingActiveCustom.friendlyName;
    matchedSourceType = existingActiveCustom.sourceType;
  } else if (draft.parsedLastFour) {
    const byLastFour = activeSources.filter((s) => s.lastFourDigits === draft.parsedLastFour);
    const chosen =
      byLastFour.length === 1
        ? byLastFour[0]
        : (byLastFour.find((s) => s.sourceType === draft.matchedSourceType) ?? byLastFour[0]);

    if (chosen) {
      matchedPaymentSourceId = chosen.id;
      matchedPaymentSourceName = chosen.friendlyName;
      matchedSourceType = chosen.sourceType;
    } else {
      const otherSource = activeSources.find((s) => s.id === 'src_other');
      matchedPaymentSourceId = otherSource?.id ?? 'src_other';
      matchedPaymentSourceName = otherSource?.friendlyName ?? 'Other';
      matchedSourceType = 'other';
    }
  } else {
    const existingActive = activeSources.find((s) => s.id === draft.matchedPaymentSourceId);
    if (existingActive) {
      matchedPaymentSourceId = existingActive.id;
      matchedPaymentSourceName = existingActive.friendlyName;
      matchedSourceType = existingActive.sourceType;
    } else {
      const otherSource = activeSources.find((s) => s.id === 'src_other');
      matchedPaymentSourceId = otherSource?.id ?? 'src_other';
      matchedPaymentSourceName = otherSource?.friendlyName ?? 'Other';
      matchedSourceType = 'other';
    }
  }

  let parsedMerchant = draft.parsedMerchant;
  let suggestedCategoryId = draft.suggestedCategoryId;

  if (draft.parsedMerchant) {
    const activeCategories = categories.filter((c) => c.isActive && c.deletedAt === null);
    const suggestion = recognizeMerchantAndCategory(
      draft.parsedMerchant,
      aliases,
      activeCategories,
    );
    if (suggestion) {
      parsedMerchant = suggestion.merchantName;
      suggestedCategoryId = suggestion.categoryId;
    }
  }

  return {
    ...draft,
    parsedMerchant,
    suggestedCategoryId,
    matchedPaymentSourceId,
    matchedPaymentSourceName,
    matchedSourceType,
  };
}
