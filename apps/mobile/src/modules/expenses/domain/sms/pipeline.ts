import type {
  ExpenseCategory,
  ExpenseType,
  MerchantAlias,
  ParsedSmsTransaction,
  PaymentSource,
  SmsDraft,
} from '../types';

import { parseSmsAmountPaise } from './amount';
import { resolveSmsMerchantAndCategory } from './category';
import { parseSmsCounterparty } from './counterparty';
import { parseSmsDateIso } from './date';
import { parseSmsCashFlowDirection, parseSmsDirection } from './direction';
import { isTransactionalSms, normalizeSmsForHash } from './filter';
import {
  matchPaymentSourceFromSms,
  parseSmsAccountSuffix,
  sourceMatchesCustomPattern,
  suffixMatchesDigitToken,
} from './paymentSource';
import { detectSingleSmsTransfer } from './transferDetector';

/**
 * Composable Indian financial SMS parsing pipeline (HDFC, ICICI, SBI, Axis, Kotak, UPI, Cards).
 * Orchestrates 7 independently testable pure stages + 3-tier transfer detection:
 *   1. Filter (`isTransactionalSms`)
 *   2. Amount (`parseSmsAmountPaise`)
 *   3. Direction (`parseSmsDirection` — Tier 1 self-transfer & CC bill patterns)
 *   4. Date (`parseSmsDateIso`)
 *   5. Payment Source (`parseSmsAccountSuffix` + `matchPaymentSourceFromSms` + Tier 1 cross-source)
 *   6. Counterparty (`parseSmsCounterparty`)
 *   7. Merchant & Category (`resolveSmsMerchantAndCategory` — Tier 3 alias → `cat_transfer`)
 */
export function parseFinancialSms(params: {
  body: string;
  receivedAtIso?: string;
  paymentSources: readonly PaymentSource[];
  aliases: readonly MerchantAlias[];
  categories: readonly ExpenseCategory[];
}): ParsedSmsTransaction | null {
  const body = params.body.trim();
  if (!isTransactionalSms(body)) {
    return null;
  }

  const amountPaise = parseSmsAmountPaise(body);
  if (amountPaise === null) {
    return null;
  }

  const initialType = parseSmsDirection(body);
  const accountSuffix = parseSmsAccountSuffix(body);
  const transactionDate = parseSmsDateIso(body, params.receivedAtIso);
  const matchedSource = matchPaymentSourceFromSms(body, accountSuffix, params.paymentSources);

  // Tier 1 (cross-source): single SMS naming two of the user's configured Payment Sources
  const singleSmsTransfer = detectSingleSmsTransfer({
    body,
    primarySourceId: matchedSource.paymentSourceId,
    primarySourceName: matchedSource.paymentSourceName,
    initialType,
    paymentSources: params.paymentSources,
  });

  let type: ExpenseType = singleSmsTransfer.isTransfer ? 'transfer' : initialType;
  const rawCounterparty = parseSmsCounterparty(body, initialType);
  const resolved = resolveSmsMerchantAndCategory({
    counterparty: rawCounterparty,
    body,
    direction: type,
    aliases: params.aliases,
    categories: params.categories,
  });

  // Tier 3: if a user alias maps this counterparty to Transfer (`cat_transfer`), upgrade type.
  if (resolved.suggestedCategoryId === 'cat_transfer' && type !== 'refund') {
    type = 'transfer';
  }

  let suggestedCategoryId = resolved.suggestedCategoryId;
  let suggestedCategoryName = resolved.suggestedCategoryName;
  if (type === 'transfer' && resolved.source !== 'user_alias') {
    const transferCat = params.categories.find(
      (c) => c.id === 'cat_transfer' && c.isActive && c.deletedAt === null,
    );
    if (transferCat) {
      suggestedCategoryId = transferCat.id;
      suggestedCategoryName = transferCat.name;
    }
  }

  return {
    amountPaise,
    type,
    merchant: resolved.merchant,
    rawCounterparty,
    cardLastFour: matchedSource.matchedLastFour,
    accountSuffix,
    transactionDate,
    paymentSourceId: matchedSource.paymentSourceId,
    paymentSourceName: matchedSource.paymentSourceName,
    sourceType: matchedSource.sourceType,
    suggestedCategoryId,
    suggestedCategoryName,
    suggestedMerchantName: resolved.suggestedMerchantName,
    investmentDirection: type === 'investment' ? (parseSmsCashFlowDirection(body) ?? 'out') : null,
    transferDirection: type === 'transfer' ? parseSmsCashFlowDirection(body) : null,
    transferDirectionLabel: singleSmsTransfer.transferDirectionLabel,
    normalizedSms: normalizeSmsForHash(body),
  };
}

/**
 * Re-matches a cached pending SMS draft against the user's latest Payment Sources,
 * Merchant Aliases, and Categories so newly added cards, SMS patterns, or aliases
 * apply immediately to drafts already sitting in the In Review queue.
 */
export function reconcileSmsDraft(params: {
  draft: SmsDraft;
  paymentSources: readonly PaymentSource[];
  aliases: readonly MerchantAlias[];
  categories: readonly ExpenseCategory[];
}): SmsDraft {
  const { draft, paymentSources, aliases, categories } = params;

  // Respect explicit inline edits made by the user on the review card so rescans
  // or live reconciliation never overwrite their chosen category or payment source.
  if (draft.manuallyEdited) {
    return draft;
  }

  // When the original SMS body is cached on the draft, re-run the full 7-stage parser so every
  // parser upgrade, Payment Source pattern, alias, and Tier-1 transfer rule applies identically.
  if (draft.sourceSms && draft.sourceSms.trim().length > 0) {
    const reparsed = parseFinancialSms({
      body: draft.sourceSms,
      receivedAtIso: draft.receivedAt,
      paymentSources,
      aliases,
      categories,
    });
    if (reparsed) {
      const keepPersistedTransfer =
        draft.type === 'transfer' &&
        Boolean(draft.transferDirectionLabel) &&
        reparsed.type !== 'refund' &&
        !reparsed.transferDirectionLabel;

      const resolvedType = keepPersistedTransfer ? 'transfer' : reparsed.type;
      return {
        ...draft,
        amountPaise: reparsed.amountPaise,
        type: resolvedType,
        merchant: reparsed.merchant,
        notes: reparsed.merchant,
        rawCounterparty: reparsed.rawCounterparty,
        cardLastFour: reparsed.cardLastFour,
        accountSuffix: reparsed.accountSuffix,
        transactionDate: reparsed.transactionDate,
        categoryId: keepPersistedTransfer ? 'cat_transfer' : reparsed.suggestedCategoryId,
        categoryName: keepPersistedTransfer ? 'Transfer' : reparsed.suggestedCategoryName,
        paymentSourceId: reparsed.paymentSourceId,
        paymentSourceName: reparsed.paymentSourceName,
        sourceType: reparsed.sourceType,
        investmentDirection:
          resolvedType === 'investment'
            ? (reparsed.investmentDirection ??
              draft.investmentDirection ??
              parseSmsCashFlowDirection(draft.sourceSms) ??
              'out')
            : null,
        transferDirection:
          resolvedType === 'transfer'
            ? (reparsed.transferDirection ??
              draft.transferDirection ??
              parseSmsCashFlowDirection(draft.sourceSms))
            : null,
        transferDirectionLabel:
          reparsed.transferDirectionLabel ??
          (keepPersistedTransfer ? (draft.transferDirectionLabel ?? null) : null),
      };
    }
  }

  const activeSources = paymentSources.filter((s) => s.isActive && s.deletedAt === null);

  let paymentSourceId = draft.paymentSourceId;
  let paymentSourceName = draft.paymentSourceName;
  let sourceType = draft.sourceType;

  const suffixForMatch = draft.accountSuffix ?? draft.cardLastFour;

  const existingActiveCustom = activeSources.find(
    (s) =>
      !s.isBuiltIn &&
      s.id === draft.paymentSourceId &&
      (!suffixForMatch ||
        (s.lastFourDigits ? suffixMatchesDigitToken(suffixForMatch, s.lastFourDigits) : false) ||
        sourceMatchesCustomPattern(s, draft.sourceSms?.toLowerCase() ?? '', suffixForMatch)),
  );

  if (existingActiveCustom) {
    paymentSourceId = existingActiveCustom.id;
    paymentSourceName = existingActiveCustom.friendlyName;
    sourceType = existingActiveCustom.sourceType;
  } else if (suffixForMatch) {
    const byLastFour = activeSources.filter((s) =>
      s.lastFourDigits ? suffixMatchesDigitToken(suffixForMatch, s.lastFourDigits) : false,
    );
    const byPattern =
      byLastFour.length > 0
        ? byLastFour
        : activeSources.filter((s) =>
            sourceMatchesCustomPattern(s, draft.sourceSms?.toLowerCase() ?? '', suffixForMatch),
          );
    const chosen =
      byPattern.length === 1
        ? byPattern[0]
        : (byPattern.find((s) => s.sourceType === draft.sourceType) ?? byPattern[0]);

    if (chosen) {
      paymentSourceId = chosen.id;
      paymentSourceName = chosen.friendlyName;
      sourceType = chosen.sourceType;
    } else {
      const otherSource = activeSources.find((s) => s.id === 'src_other');
      paymentSourceId = otherSource?.id ?? 'src_other';
      paymentSourceName = otherSource?.friendlyName ?? 'Other';
      sourceType = 'other';
    }
  } else {
    const existingActive = activeSources.find((s) => s.id === draft.paymentSourceId);
    if (existingActive) {
      paymentSourceId = existingActive.id;
      paymentSourceName = existingActive.friendlyName;
      sourceType = existingActive.sourceType;
    } else {
      const otherSource = activeSources.find((s) => s.id === 'src_other');
      paymentSourceId = otherSource?.id ?? 'src_other';
      paymentSourceName = otherSource?.friendlyName ?? 'Other';
      sourceType = 'other';
    }
  }

  let type: ExpenseType = draft.type;
  let merchant = draft.merchant;
  let categoryId = draft.categoryId;
  let categoryName = draft.categoryName;
  const transferDirectionLabel = draft.transferDirectionLabel ?? null;

  const counterpartyKey = draft.rawCounterparty ?? draft.merchant;

  if (counterpartyKey) {
    const resolved = resolveSmsMerchantAndCategory({
      counterparty: counterpartyKey,
      body: '',
      direction: type,
      aliases,
      categories,
    });
    if (resolved.suggestedCategoryId) {
      merchant = resolved.merchant ?? merchant;
      if (type !== 'transfer' || resolved.source === 'user_alias') {
        categoryId = resolved.suggestedCategoryId;
        categoryName = resolved.suggestedCategoryName;
      }
      // Tier 3: user alias explicitly mapped to Transfer promotes draft type to transfer
      if (resolved.suggestedCategoryId === 'cat_transfer' && type !== 'refund') {
        type = 'transfer';
      }
    }
  }

  return {
    ...draft,
    type,
    merchant,
    notes: merchant,
    categoryId,
    categoryName,
    paymentSourceId,
    paymentSourceName,
    sourceType,
    transferDirectionLabel,
  };
}
