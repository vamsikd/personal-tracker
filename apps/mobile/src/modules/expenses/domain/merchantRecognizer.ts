import { BUILT_IN_INDIAN_MERCHANTS, KEYWORD_CATEGORY_RULES } from './defaults';
import {
  type ExpenseCategory,
  type MerchantAlias,
  type MerchantSuggestion,
  normalizeAliasKey,
  normalizeMatchText,
} from './types';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePattern(haystack: string, needle: string): boolean {
  const escaped = escapeRegex(needle);
  const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
  return regex.test(haystack);
}

/**
 * Deterministic merchant & category recognition engine (SPEC-02):
 * 1. Exact user-learned alias match (`normalizedAlias`)
 * 2. Word-boundary match against user-learned aliases
 * 3. Built-in Indian merchant dictionary match
 * 4. Keyword-based category fallback
 * 5. null (user selects manually)
 */
export function recognizeMerchantAndCategory(
  rawInput: string,
  userAliases: readonly MerchantAlias[],
  categories: readonly ExpenseCategory[],
): MerchantSuggestion | null {
  const normalizedText = normalizeMatchText(rawInput);
  if (normalizedText.length < 2) {
    return null;
  }

  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const activeAliases = userAliases.filter((alias) => alias.deletedAt === null);
  const exactKey = normalizeAliasKey(rawInput);

  // 1. Exact user alias match
  const exactAlias = activeAliases.find((item) => item.normalizedAlias === exactKey);
  if (exactAlias) {
    const category = categoryById.get(exactAlias.categoryId);
    if (category) {
      return {
        merchantName: exactAlias.merchantName,
        categoryId: category.id,
        categoryName: category.name,
        source: 'user_alias',
        matchedAlias: exactAlias.alias,
      };
    }
  }

  // 2. Word-boundary match against user aliases (longest alias wins)
  const sortedAliases = [...activeAliases].sort((a, b) => b.alias.length - a.alias.length);
  for (const aliasItem of sortedAliases) {
    const aliasText = normalizeMatchText(aliasItem.alias);
    if (aliasText.length >= 2 && containsWholePattern(normalizedText, aliasText)) {
      const category = categoryById.get(aliasItem.categoryId);
      if (category) {
        return {
          merchantName: aliasItem.merchantName,
          categoryId: category.id,
          categoryName: category.name,
          source: 'user_alias',
          matchedAlias: aliasItem.alias,
        };
      }
    }
  }

  // 3. Built-in Indian merchant dictionary
  for (const entry of BUILT_IN_INDIAN_MERCHANTS) {
    for (const pattern of entry.patterns) {
      if (containsWholePattern(normalizedText, pattern)) {
        const category = categoryById.get(entry.categoryId);
        if (category) {
          return {
            merchantName: entry.merchantName,
            categoryId: category.id,
            categoryName: category.name,
            source: 'builtin_merchant',
          };
        }
      }
    }
  }

  // 4. Keyword-based category fallback
  for (const rule of KEYWORD_CATEGORY_RULES) {
    for (const keyword of rule.keywords) {
      if (containsWholePattern(normalizedText, keyword)) {
        const category = categoryById.get(rule.categoryId);
        if (category) {
          return {
            merchantName: rawInput.trim(),
            categoryId: category.id,
            categoryName: category.name,
            source: 'keyword',
          };
        }
      }
    }
  }

  return null;
}
