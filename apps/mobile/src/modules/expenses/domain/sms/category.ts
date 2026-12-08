import { recognizeMerchantAndCategory } from '../merchantRecognizer';
import type { ExpenseCategory, ExpenseType, MerchantAlias } from '../types';

export interface SmsCategoryResolution {
  merchant: string | null;
  suggestedMerchantName: string | null;
  suggestedCategoryId: string | null;
  suggestedCategoryName: string | null;
  source: 'user_alias' | 'builtin_merchant' | 'keyword' | 'sms_body' | 'direction_fallback' | null;
}

/**
 * High-confidence cues scanned across the full SMS body ONLY when counterparty lookup
 * didn't resolve a category (e.g., bank auto-debit EMI, FASTag, electricity, salary).
 */
const SMS_BODY_CATEGORY_CUES: readonly {
  pattern: RegExp;
  categoryId: string;
  fallbackLabel?: string;
}[] = [
  { pattern: /\b(?:loan\s+emi|emi\s+debited|auto[-\s]?debit\s+emi|equated\s+monthly)\b/i, categoryId: 'cat_emi', fallbackLabel: 'EMI' },
  { pattern: /\b(?:salary|payroll)\b/i, categoryId: 'cat_salary', fallbackLabel: 'Salary' },
  { pattern: /\bdividend\b/i, categoryId: 'cat_dividends', fallbackLabel: 'Dividend' },
  { pattern: /\b(?:interest\s+credit|fd\s+interest|savings\s+interest)\b/i, categoryId: 'cat_interest', fallbackLabel: 'Interest' },
  { pattern: /\b(?:fastag|toll\s+plaza|nhai)\b/i, categoryId: 'cat_travel', fallbackLabel: 'FASTag / Toll' },
  { pattern: /\b(?:electricity\s+bill|power\s+bill|water\s+bill|gas\s+bill|broadband\s+bill|dth\s+recharge|mobile\s+recharge)\b/i, categoryId: 'cat_utilities' },
  { pattern: /\b(?:house\s+rent|rent\s+payment|maintenance\s+bill)\b/i, categoryId: 'cat_rent' },
];

/**
 * Stage 7: Unified Merchant & Category resolver for SMS alerts.
 * Reuses the single `MerchantAlias` table across both manual notes and SMS detection:
 *   1. Counterparty lookup (user aliases → built-in Indian merchants → keyword rules)
 *   2. Full SMS body fallback (user aliases → built-in Indian merchants → safe SMS-body cues)
 *   3. Transaction-direction fallback (`income` / `refund` / `transfer`)
 */
export function resolveSmsMerchantAndCategory(params: {
  counterparty: string | null;
  body: string;
  direction: ExpenseType;
  aliases: readonly MerchantAlias[];
  categories: readonly ExpenseCategory[];
}): SmsCategoryResolution {
  const { counterparty, body, direction, aliases, categories } = params;
  const activeCategories = categories.filter((c) => c.isActive && c.deletedAt === null);

  // 1. Highest precision: match extracted counterparty directly
  if (counterparty) {
    const direct = recognizeMerchantAndCategory(counterparty, aliases, activeCategories);
    if (direct) {
      return {
        merchant: direct.merchantName,
        suggestedMerchantName: direct.merchantName,
        suggestedCategoryId: direct.categoryId,
        suggestedCategoryName: direct.categoryName,
        source: direct.source,
      };
    }
  }

  // 2. Full SMS body fallback: check user aliases & built-in merchants in the SMS body
  //    (skip generic keyword rules on the raw body so words like "transfer" or "card" don't misfire)
  const trimmedBody = body.trim();
  if (trimmedBody.length >= 2) {
    const bodyMatch = recognizeMerchantAndCategory(trimmedBody, aliases, activeCategories);
    if (bodyMatch && (bodyMatch.source === 'user_alias' || bodyMatch.source === 'builtin_merchant')) {
      return {
        merchant: bodyMatch.merchantName,
        suggestedMerchantName: bodyMatch.merchantName,
        suggestedCategoryId: bodyMatch.categoryId,
        suggestedCategoryName: bodyMatch.categoryName,
        source: bodyMatch.source,
      };
    }

    // 2b. High-confidence SMS-body category cues (EMI, Salary, FASTag, Utility bills, etc.)
    for (const cue of SMS_BODY_CATEGORY_CUES) {
      if (cue.pattern.test(trimmedBody)) {
        const cat = activeCategories.find((c) => c.id === cue.categoryId);
        if (cat) {
          return {
            merchant: counterparty ?? cue.fallbackLabel ?? null,
            suggestedMerchantName: cue.fallbackLabel ?? null,
            suggestedCategoryId: cat.id,
            suggestedCategoryName: cat.name,
            source: 'sms_body',
          };
        }
      }
    }
  }

  // 3. Transaction-direction fallback
  const fallbackCatId =
    direction === 'income'
      ? 'cat_other_income'
      : direction === 'refund'
        ? 'cat_other_expense'
        : direction === 'transfer'
          ? 'cat_transfer'
          : null;

  if (fallbackCatId) {
    const found = activeCategories.find((c) => c.id === fallbackCatId);
    if (found) {
      return {
        merchant: counterparty,
        suggestedMerchantName: null,
        suggestedCategoryId: found.id,
        suggestedCategoryName: found.name,
        source: 'direction_fallback',
      };
    }
  }

  return {
    merchant: counterparty,
    suggestedMerchantName: null,
    suggestedCategoryId: null,
    suggestedCategoryName: null,
    source: null,
  };
}
