import type { Expense, ExpenseType, PaymentSource, SmsDraft } from '../types';

import {
  extractAllSmsAccountSuffixes,
  sourceMatchesBankInBody,
} from './paymentSource';

const PAIR_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEBIT_VERB_REGEX = /\b(debited|spent|paid|deducted|withdrawn|charged)\b/i;
const CREDIT_VERB_REGEX = /\b(credited|received|deposited)\b/i;

const NON_PAIRABLE_SOURCE_IDS = new Set([
  'src_other',
  'src_cash',
  'src_upi',
]);

export function isPairablePaymentSourceId(sourceId: string | null | undefined): sourceId is string {
  return Boolean(sourceId && !NON_PAIRABLE_SOURCE_IDS.has(sourceId));
}

type FlowPolarity = 'outflow' | 'inflow';

function inferDraftFlowPolarity(draft: SmsDraft): FlowPolarity | null {
  if (draft.type === 'expense') {
    return 'outflow';
  }
  if (draft.type === 'income') {
    return 'inflow';
  }
  if (draft.type === 'refund') {
    return null;
  }
  // For Tier-1 transfers (e.g., CC bill payment SMS), infer debit vs credit side from SMS text
  // so the debiting bank SMS and the receiving CC payment SMS still pair to build `From → To`.
  const body = draft.sourceSms?.trim() ?? '';
  if (body.length === 0) {
    return null;
  }
  if (DEBIT_VERB_REGEX.test(body)) {
    return 'outflow';
  }
  if (CREDIT_VERB_REGEX.test(body)) {
    return 'inflow';
  }
  return null;
}

function inferExpenseFlowPolarity(expense: Expense): FlowPolarity | null {
  if (expense.type === 'expense') {
    return 'outflow';
  }
  if (expense.type === 'income') {
    return 'inflow';
  }
  if (expense.type === 'refund') {
    return null;
  }
  if (expense.type === 'transfer') {
    if (expense.transferDirection === 'in') {
      return 'inflow';
    }
    if (expense.transferDirection === 'out') {
      return 'outflow';
    }
    return null;
  }
  if (expense.type === 'investment') {
    return (expense.investmentDirection ?? 'out') === 'in' ? 'inflow' : 'outflow';
  }
  if (expense.type === 'advance') {
    return expense.advanceDirection === 'received' ? 'inflow' : 'outflow';
  }
  return null;
}

function dateIsoToUtcMs(dateIso: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (!y || !m || !d) {
    return Number.NaN;
  }
  return Date.UTC(y, m - 1, d);
}

/**
 * Tier 1 (Single-SMS Cross-Source Detection):
 * Detects when a single bank SMS mentions BOTH the primary configured Payment Source
 * and a second configured Payment Source (e.g., "debited from ICICI ACCT XX130 towards HDFC Card 4521").
 */
export function detectSingleSmsTransfer(params: {
  body: string;
  primarySourceId: string | null;
  primarySourceName: string;
  initialType: ExpenseType;
  paymentSources: readonly PaymentSource[];
}): { isTransfer: boolean; transferDirectionLabel: string | null } {
  const { body, primarySourceId, primarySourceName, initialType, paymentSources } = params;
  if (initialType === 'refund' || !isPairablePaymentSourceId(primarySourceId)) {
    return { isTransfer: false, transferDirectionLabel: null };
  }

  const bodyLower = body.toLowerCase();
  const allSuffixes = extractAllSmsAccountSuffixes(body);
  const fourDigitSuffixes = new Set(allSuffixes.filter((s) => s.length === 4));

  const otherSources = paymentSources.filter(
    (s) =>
      s.isActive &&
      s.deletedAt === null &&
      !s.isBuiltIn &&
      s.id !== primarySourceId &&
      isPairablePaymentSourceId(s.id),
  );

  const secondaryMatches: PaymentSource[] = [];
  for (const candidate of otherSources) {
    const matchesFourDigit = Boolean(
      candidate.lastFourDigits && fourDigitSuffixes.has(candidate.lastFourDigits),
    );
    const matchesExplicitPattern = Boolean(
      candidate.smsMatchPatterns?.some((raw) => {
        const pat = raw.trim();
        if (pat.length < 2) {
          return false;
        }
        // Pure 4-digit pattern matches extracted account/card suffixes only
        if (/^\d{4}$/.test(pat)) {
          return fourDigitSuffixes.has(pat);
        }
        // Pure 3-digit pattern skipped here to avoid accidental collisions in cross-source matching
        if (/^\d{3}$/.test(pat)) {
          return false;
        }
        const maskedFour = /(?:[xX*•.-]+)(\d{4})$/.exec(pat)?.[1];
        if (maskedFour && fourDigitSuffixes.has(maskedFour)) {
          return true;
        }
        return bodyLower.includes(pat.toLowerCase());
      }),
    );

    if (matchesFourDigit || matchesExplicitPattern) {
      secondaryMatches.push(candidate);
    }
  }

  let secondary: PaymentSource | null = null;
  if (secondaryMatches.length === 1 && secondaryMatches[0]) {
    secondary = secondaryMatches[0];
  } else if (secondaryMatches.length > 1) {
    const byBank = secondaryMatches.filter((s) => sourceMatchesBankInBody(s, bodyLower));
    if (byBank.length === 1 && byBank[0]) {
      secondary = byBank[0];
    }
  }

  if (!secondary) {
    return { isTransfer: false, transferDirectionLabel: null };
  }

  const isDebitPrimary = DEBIT_VERB_REGEX.test(body);
  const fromName = isDebitPrimary ? primarySourceName : secondary.friendlyName;
  const toName = isDebitPrimary ? secondary.friendlyName : primarySourceName;

  return {
    isTransfer: true,
    transferDirectionLabel: `${fromName} → ${toName}`,
  };
}

/**
 * Tier 2 (Batch Cross-SMS Self-Transfer & CC Bill Payment Pairing):
 * Scans pending drafts (and optionally recent confirmed expenses) for opposite-flow pairs
 * with the exact same amount across two DIFFERENT configured Payment Sources within 24 hours.
 *
 * Keeps both cards in In Review, applies `type: 'transfer'` (`cat_transfer`), and stamps
 * `transferDirectionLabel` (`From Source → To Source`) on both so the user can review or swipe-delete.
 */
export function detectPairedTransfers(
  drafts: readonly SmsDraft[],
  recentExpenses: readonly Expense[] = [],
): SmsDraft[] {
  if (drafts.length === 0) {
    return [];
  }

  const result: SmsDraft[] = drafts.map((d) => ({ ...d }));
  const pairedIndices = new Set<number>();

  interface PairCandidate {
    outflowIdx: number;
    inflowIdx: number;
    timeDiffMs: number;
  }

  const candidates: PairCandidate[] = [];

  for (let i = 0; i < result.length; i += 1) {
    const a = result[i];
    if (!a || a.deletedAt !== null || !isPairablePaymentSourceId(a.paymentSourceId)) {
      continue;
    }
    const polarityA = inferDraftFlowPolarity(a);
    if (!polarityA) {
      continue;
    }

    for (let j = i + 1; j < result.length; j += 1) {
      const b = result[j];
      if (!b || b.deletedAt !== null || !isPairablePaymentSourceId(b.paymentSourceId)) {
        continue;
      }
      if (a.amountPaise !== b.amountPaise) {
        continue;
      }
      if (a.paymentSourceId === b.paymentSourceId) {
        continue;
      }
      const polarityB = inferDraftFlowPolarity(b);
      if (!polarityB || polarityA === polarityB) {
        continue;
      }

      const timeA = Date.parse(a.receivedAt);
      const timeB = Date.parse(b.receivedAt);
      const timeDiffMs =
        !Number.isNaN(timeA) && !Number.isNaN(timeB)
          ? Math.abs(timeA - timeB)
          : Math.abs(dateIsoToUtcMs(a.transactionDate) - dateIsoToUtcMs(b.transactionDate));

      if (Number.isNaN(timeDiffMs) || timeDiffMs > PAIR_WINDOW_MS) {
        continue;
      }

      const outflowIdx = polarityA === 'outflow' ? i : j;
      const inflowIdx = polarityA === 'inflow' ? i : j;
      candidates.push({ outflowIdx, inflowIdx, timeDiffMs });
    }
  }

  // Greedy 1-to-1 matching by closest timestamp so duplicate identical transfers never triple-pair.
  candidates.sort((x, y) => x.timeDiffMs - y.timeDiffMs);
  for (const pair of candidates) {
    if (pairedIndices.has(pair.outflowIdx) || pairedIndices.has(pair.inflowIdx)) {
      continue;
    }
    const outflow = result[pair.outflowIdx];
    const inflow = result[pair.inflowIdx];
    if (!outflow || !inflow) {
      continue;
    }

    const directionLabel = `${outflow.paymentSourceName} → ${inflow.paymentSourceName}`;
    result[pair.outflowIdx] = {
      ...outflow,
      type: 'transfer',
      categoryId: 'cat_transfer',
      categoryName: 'Transfer',
      transferDirection: 'out',
      transferDirectionLabel: directionLabel,
    };
    result[pair.inflowIdx] = {
      ...inflow,
      type: 'transfer',
      categoryId: 'cat_transfer',
      categoryName: 'Transfer',
      transferDirection: 'in',
      transferDirectionLabel: directionLabel,
    };
    pairedIndices.add(pair.outflowIdx);
    pairedIndices.add(pair.inflowIdx);
  }

  // Second pass: pair any still-unpaired pending draft against recent confirmed expenses
  // (e.g., user already approved the ICICI debit earlier today and the HDFC credit SMS arrives later).
  if (recentExpenses.length > 0) {
    const usedExpenseIds = new Set<string>();
    const activeRecent = recentExpenses.filter(
      (e) => e.deletedAt === null && isPairablePaymentSourceId(e.paymentSourceId),
    );

    for (let i = 0; i < result.length; i += 1) {
      if (pairedIndices.has(i)) {
        continue;
      }
      const draft = result[i];
      if (
        !draft ||
        draft.deletedAt !== null ||
        draft.transferDirectionLabel ||
        !isPairablePaymentSourceId(draft.paymentSourceId)
      ) {
        continue;
      }
      const draftPolarity = inferDraftFlowPolarity(draft);
      if (!draftPolarity) {
        continue;
      }
      const draftDateMs = dateIsoToUtcMs(draft.transactionDate);
      if (Number.isNaN(draftDateMs)) {
        continue;
      }

      const partner = activeRecent.find((exp) => {
        if (usedExpenseIds.has(exp.id)) {
          return false;
        }
        if (exp.amountPaise !== draft.amountPaise) {
          return false;
        }
        if (exp.paymentSourceId === draft.paymentSourceId) {
          return false;
        }
        if (exp.smsMessageHash && exp.smsMessageHash === draft.smsMessageHash) {
          return false;
        }
        const expPolarity = inferExpenseFlowPolarity(exp);
        if (!expPolarity || expPolarity === draftPolarity) {
          return false;
        }
        const expDateMs = dateIsoToUtcMs(exp.transactionDate);
        return !Number.isNaN(expDateMs) && Math.abs(draftDateMs - expDateMs) <= PAIR_WINDOW_MS;
      });

      if (partner) {
        usedExpenseIds.add(partner.id);
        const fromName =
          draftPolarity === 'outflow' ? draft.paymentSourceName : partner.paymentSourceName;
        const toName =
          draftPolarity === 'inflow' ? draft.paymentSourceName : partner.paymentSourceName;
        result[i] = {
          ...draft,
          type: 'transfer',
          categoryId: 'cat_transfer',
          categoryName: 'Transfer',
          transferDirection: draftPolarity === 'inflow' ? 'in' : 'out',
          transferDirectionLabel: `${fromName} → ${toName}`,
        };
        pairedIndices.add(i);
      }
    }
  }

  return result;
}
