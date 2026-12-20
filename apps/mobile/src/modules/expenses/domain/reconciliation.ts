import { getExpenseTimestamp } from './analytics';
import { getLinkedTransactionId, isReceivableParentTransaction } from './receivables';
import {
  type AllocationBucket,
  type BudgetConfig,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  getNextMonthKey,
  getTransactionInvestmentDirection,
  getTransactionTransferDirection,
  type MonthlyBalanceSnapshot,
  type PaymentSource,
  type PaymentSourceType,
} from './types';

export type LedgerEntryDirection = 'inflow' | 'outflow' | 'unknown';

export interface LedgerTransactionDelta {
  direction: LedgerEntryDirection;
  signedDeltaPaise: number;
}

/**
 * Resolves the signed real-money statement impact of a single transaction at FULL `amountPaise`.
 * Bank/Cash balances are positive; Credit Card balances are negative (outstanding due).
 * Legacy transfers with `transferDirection === null` return `unknown` with `0` delta (never guessed).
 */
export function resolveLedgerTransactionDeltaPaise(tx: Expense): LedgerTransactionDelta {
  switch (tx.type) {
    case 'income':
      return { direction: 'inflow', signedDeltaPaise: tx.amountPaise };
    case 'refund':
      // Both standalone and linked refunds represent real money returning to the source.
      return { direction: 'inflow', signedDeltaPaise: tx.amountPaise };
    case 'expense':
      // Full swipe amount (including any counterparty share) hits the account statement.
      return { direction: 'outflow', signedDeltaPaise: -tx.amountPaise };
    case 'investment':
      return getTransactionInvestmentDirection(tx) === 'in'
        ? { direction: 'inflow', signedDeltaPaise: tx.amountPaise }
        : { direction: 'outflow', signedDeltaPaise: -tx.amountPaise };
    case 'advance':
      return tx.advanceDirection === 'received'
        ? { direction: 'inflow', signedDeltaPaise: tx.amountPaise }
        : { direction: 'outflow', signedDeltaPaise: -tx.amountPaise };
    case 'transfer': {
      const dir = getTransactionTransferDirection(tx);
      if (dir === 'in') {
        return { direction: 'inflow', signedDeltaPaise: tx.amountPaise };
      }
      if (dir === 'out') {
        return { direction: 'outflow', signedDeltaPaise: -tx.amountPaise };
      }
      return { direction: 'unknown', signedDeltaPaise: 0 };
    }
  }
}

export interface AccountStatementEntry {
  transaction: Expense;
  direction: LedgerEntryDirection;
  signedDeltaPaise: number;
  runningBalanceAfterPaise: number;
  isMissingTransferDirection: boolean;
}

export interface AccountStatement {
  sourceId: string;
  sourceName: string;
  sourceType: PaymentSourceType;
  institutionName: string | null;
  lastFourDigits: string | null;
  creditLimitPaise: number | null;
  isBuiltIn: boolean;
  isActive: boolean;
  openingBalancePaise: number;
  inflowsPaise: number;
  outflowsPaise: number;
  closingBalancePaise: number;
  availableCreditPaise: number | null;
  creditUtilizationPct: number | null;
  transactionCount: number;
  missingTransferDirectionCount: number;
  entries: AccountStatementEntry[];
}

export type AccountStatementSourceDescriptor = Pick<
  PaymentSource,
  | 'id'
  | 'friendlyName'
  | 'sourceType'
  | 'institutionName'
  | 'lastFourDigits'
  | 'creditLimitPaise'
  | 'isBuiltIn'
  | 'isActive'
>;

export interface ComputeAccountStatementInput {
  source: AccountStatementSourceDescriptor;
  transactions: readonly Expense[];
  openingBalancePaise: number;
}

function compareTransactionsChronologicallyAsc(a: Expense, b: Expense): number {
  const byDate = a.transactionDate.localeCompare(b.transactionDate);
  if (byDate !== 0) {
    return byDate;
  }
  const byTime = getExpenseTimestamp(a).localeCompare(getExpenseTimestamp(b));
  if (byTime !== 0) {
    return byTime;
  }
  return a.id.localeCompare(b.id);
}

function buildAccountStatementFromMatches(
  source: AccountStatementSourceDescriptor,
  matched: readonly Expense[],
  openingBalancePaise: number,
): AccountStatement {
  const sorted = [...matched].sort(compareTransactionsChronologicallyAsc);

  let inflowsPaise = 0;
  let outflowsPaise = 0;
  let missingTransferDirectionCount = 0;
  let runningBalance = openingBalancePaise;

  const entries: AccountStatementEntry[] = [];
  for (const tx of sorted) {
    const { direction, signedDeltaPaise } = resolveLedgerTransactionDeltaPaise(tx);
    const isMissingTransferDirection = tx.type === 'transfer' && direction === 'unknown';

    if (direction === 'inflow') {
      inflowsPaise += tx.amountPaise;
    } else if (direction === 'outflow') {
      outflowsPaise += tx.amountPaise;
    } else {
      missingTransferDirectionCount += 1;
    }

    runningBalance += signedDeltaPaise;
    entries.push({
      transaction: tx,
      direction,
      signedDeltaPaise,
      runningBalanceAfterPaise: runningBalance,
      isMissingTransferDirection,
    });
  }

  const closingBalancePaise = openingBalancePaise + inflowsPaise - outflowsPaise;
  const creditLimitPaise =
    source.sourceType === 'credit_card' &&
    source.creditLimitPaise != null &&
    source.creditLimitPaise > 0
      ? source.creditLimitPaise
      : null;

  const availableCreditPaise =
    creditLimitPaise !== null ? creditLimitPaise + closingBalancePaise : null;
  const creditUtilizationPct =
    creditLimitPaise !== null
      ? Math.max(0, Math.round((-closingBalancePaise / creditLimitPaise) * 100))
      : null;

  return {
    sourceId: source.id,
    sourceName: source.friendlyName,
    sourceType: source.sourceType,
    institutionName: source.institutionName,
    lastFourDigits: source.lastFourDigits,
    creditLimitPaise,
    isBuiltIn: Boolean(source.isBuiltIn),
    isActive: source.isActive,
    openingBalancePaise,
    inflowsPaise,
    outflowsPaise,
    closingBalancePaise,
    availableCreditPaise,
    creditUtilizationPct,
    transactionCount: sorted.length,
    missingTransferDirectionCount,
    entries,
  };
}

export function computeAccountStatement(input: ComputeAccountStatementInput): AccountStatement {
  const { source, transactions, openingBalancePaise } = input;
  const matched = transactions.filter((tx) => {
    if (tx.deletedAt !== null) {
      return false;
    }
    if (source.id === 'src_other') {
      return tx.paymentSourceId === null || tx.paymentSourceId === 'src_other';
    }
    return tx.paymentSourceId === source.id;
  });

  return buildAccountStatementFromMatches(source, matched, openingBalancePaise);
}

export interface OtherSourceLedgerSummary {
  sourceId: 'src_other';
  transactionCount: number;
  inflowsPaise: number;
  outflowsPaise: number;
  missingTransferDirectionCount: number;
  entries: AccountStatementEntry[];
}

export interface AccountLedgersReport {
  bankAndCash: AccountStatement[];
  creditCards: AccountStatement[];
  allAccounts: AccountStatement[];
  totalBankAndCashOpeningPaise: number;
  totalBankAndCashClosingPaise: number;
  totalCreditCardOpeningPaise: number;
  totalCreditCardClosingPaise: number;
  netLiquidPaise: number;
  otherSourceSummary: OtherSourceLedgerSummary;
  missingTransferDirectionCount: number;
  missingTransferDirectionTransactions: Expense[];
}

export interface ComputeAccountLedgersInput {
  paymentSources: readonly PaymentSource[];
  transactions: readonly Expense[];
  snapshot: MonthlyBalanceSnapshot | null;
}

const OTHER_SOURCE_DESCRIPTOR: AccountStatementSourceDescriptor = {
  id: 'src_other',
  friendlyName: 'Other',
  sourceType: 'other',
  institutionName: null,
  lastFourDigits: null,
  creditLimitPaise: null,
  isBuiltIn: true,
  isActive: true,
};

export function computeAccountLedgers(input: ComputeAccountLedgersInput): AccountLedgersReport {
  const { paymentSources, transactions, snapshot } = input;
  const activeTransactions = transactions.filter((tx) => tx.deletedAt === null);

  const activeSources = paymentSources.filter((s) => s.deletedAt === null);
  const sourceById = new Map<string, AccountStatementSourceDescriptor>();
  const otherSourceIds = new Set<string>(['src_other']);

  for (const src of activeSources) {
    if (src.sourceType === 'other' || src.id === 'src_other') {
      otherSourceIds.add(src.id);
      continue;
    }
    sourceById.set(src.id, src);
  }

  const txCountBySourceId = new Map<string, number>();
  const otherTransactions: Expense[] = [];
  const missingTransferDirectionTransactions: Expense[] = [];

  for (const tx of activeTransactions) {
    if (tx.type === 'transfer' && getTransactionTransferDirection(tx) === null) {
      missingTransferDirectionTransactions.push(tx);
    }

    const rawSourceId = tx.paymentSourceId;
    if (
      rawSourceId === null ||
      otherSourceIds.has(rawSourceId) ||
      (tx.sourceType === 'other' && !sourceById.has(rawSourceId))
    ) {
      otherTransactions.push(tx);
      continue;
    }

    txCountBySourceId.set(rawSourceId, (txCountBySourceId.get(rawSourceId) ?? 0) + 1);
    if (!sourceById.has(rawSourceId)) {
      sourceById.set(rawSourceId, {
        id: rawSourceId,
        friendlyName: tx.paymentSourceName,
        sourceType: tx.sourceType,
        institutionName: null,
        lastFourDigits: tx.cardLastFour,
        creditLimitPaise: null,
        isBuiltIn: false,
        isActive: false,
      });
    }
  }

  const otherStatement = buildAccountStatementFromMatches(
    OTHER_SOURCE_DESCRIPTOR,
    otherTransactions,
    0,
  );
  const otherSourceSummary: OtherSourceLedgerSummary = {
    sourceId: 'src_other',
    transactionCount: otherStatement.transactionCount,
    inflowsPaise: otherStatement.inflowsPaise,
    outflowsPaise: otherStatement.outflowsPaise,
    missingTransferDirectionCount: otherStatement.missingTransferDirectionCount,
    entries: otherStatement.entries,
  };

  const bankAndCash: AccountStatement[] = [];
  const creditCards: AccountStatement[] = [];

  for (const source of sourceById.values()) {
    const openingBalancePaise = snapshot?.accountOpeningsPaise[source.id] ?? 0;
    const txCount = txCountBySourceId.get(source.id) ?? 0;
    if (!source.isActive && openingBalancePaise === 0 && txCount === 0) {
      continue;
    }

    const statement = computeAccountStatement({
      source,
      transactions: activeTransactions,
      openingBalancePaise,
    });

    if (source.sourceType === 'credit_card') {
      creditCards.push(statement);
    } else {
      bankAndCash.push(statement);
    }
  }

  // Custom bank/debit/UPI sources alphabetically, built-in Cash last.
  bankAndCash.sort((a, b) => {
    const aIsCash = a.isBuiltIn && a.sourceType === 'cash' ? 1 : 0;
    const bIsCash = b.isBuiltIn && b.sourceType === 'cash' ? 1 : 0;
    if (aIsCash !== bIsCash) {
      return aIsCash - bIsCash;
    }
    return a.sourceName.localeCompare(b.sourceName, undefined, { sensitivity: 'base' });
  });

  creditCards.sort((a, b) =>
    a.sourceName.localeCompare(b.sourceName, undefined, { sensitivity: 'base' }),
  );

  const allAccounts = [...bankAndCash, ...creditCards];

  let totalBankAndCashOpeningPaise = 0;
  let totalBankAndCashClosingPaise = 0;
  for (const acc of bankAndCash) {
    totalBankAndCashOpeningPaise += acc.openingBalancePaise;
    totalBankAndCashClosingPaise += acc.closingBalancePaise;
  }

  let totalCreditCardOpeningPaise = 0;
  let totalCreditCardClosingPaise = 0;
  for (const acc of creditCards) {
    totalCreditCardOpeningPaise += acc.openingBalancePaise;
    totalCreditCardClosingPaise += acc.closingBalancePaise;
  }

  const netLiquidPaise = totalBankAndCashClosingPaise + totalCreditCardClosingPaise;
  missingTransferDirectionTransactions.sort(compareTransactionsChronologicallyAsc);

  return {
    bankAndCash,
    creditCards,
    allAccounts,
    totalBankAndCashOpeningPaise,
    totalBankAndCashClosingPaise,
    totalCreditCardOpeningPaise,
    totalCreditCardClosingPaise,
    netLiquidPaise,
    otherSourceSummary,
    missingTransferDirectionCount: missingTransferDirectionTransactions.length,
    missingTransferDirectionTransactions,
  };
}

/**
 * Computes pending receivables as of a specific local calendar date (`YYYY-MM-DD`) so both
 * current and historical month-end reconciliations exclude later repayments and later write-offs.
 */
export function computePendingReceivablesAsOfPaise(
  allTransactions: readonly Expense[],
  asOfDate: string,
): number {
  const active = allTransactions.filter((tx) => tx.deletedAt === null);

  const hasAnyLinkedChildren = new Set<string>();
  const receivedAsOfByParent = new Map<string, number>();

  for (const tx of active) {
    const linkedId = getLinkedTransactionId(tx);
    if (!linkedId) {
      continue;
    }
    hasAnyLinkedChildren.add(linkedId);
    if (tx.transactionDate <= asOfDate) {
      receivedAsOfByParent.set(linkedId, (receivedAsOfByParent.get(linkedId) ?? 0) + tx.amountPaise);
    }
  }

  let totalPendingPaise = 0;
  for (const tx of active) {
    if (!isReceivableParentTransaction(tx) || tx.transactionDate > asOfDate) {
      continue;
    }

    const receivedAsOfPaise = hasAnyLinkedChildren.has(tx.id)
      ? (receivedAsOfByParent.get(tx.id) ?? 0)
      : tx.receivable.receivedAmountPaise;

    let writtenOffAsOfPaise = 0;
    if (tx.receivable.writtenOffAmountPaise > 0) {
      const writtenOffDate = tx.receivable.writtenOffAt?.slice(0, 10);
      if (!writtenOffDate || writtenOffDate <= asOfDate) {
        writtenOffAsOfPaise = tx.receivable.writtenOffAmountPaise;
      }
    }

    const remainingPaise = Math.max(
      0,
      tx.receivable.expectedAmountPaise - receivedAsOfPaise - writtenOffAsOfPaise,
    );
    totalPendingPaise += remainingPaise;
  }

  return totalPendingPaise;
}

export type AllocationContributionSource =
  | 'override'
  | 'bucket_default'
  | 'budget_limit'
  | 'investment_target'
  | 'none';

export interface AllocationBucketReportItem {
  bucket: AllocationBucket;
  openingPaise: number;
  contributionPaise: number;
  contributionSource: AllocationContributionSource;
  actualUsedPaise: number;
  adjustmentPaise: number;
  closingPaise: number;
}

export interface AllocationReport {
  items: AllocationBucketReportItem[];
  totalOpeningPaise: number;
  totalContributionPaise: number;
  totalActualUsedPaise: number;
  totalAdjustmentPaise: number;
  totalClosingPaise: number;
}

export interface ComputeAllocationReportInput {
  buckets: readonly AllocationBucket[];
  transactions: readonly Expense[];
  budgetConfig: BudgetConfig | null;
  snapshot: MonthlyBalanceSnapshot | null;
}

export function computeAllocationReport(input: ComputeAllocationReportInput): AllocationReport {
  const { buckets, transactions, budgetConfig, snapshot } = input;
  const activeTransactions = transactions.filter((tx) => tx.deletedAt === null);

  // Signed net personal spend per category (not clamped at 0 so excess refunds restore the bucket).
  const categoryNetSpendMap = new Map<string, number>();
  let netInvestmentDeployedPaise = 0;

  for (const tx of activeTransactions) {
    if (tx.type === 'expense') {
      const personalSharePaise = tx.receivable
        ? Math.max(0, tx.amountPaise - tx.receivable.expectedAmountPaise)
        : tx.amountPaise;
      categoryNetSpendMap.set(
        tx.categoryId,
        (categoryNetSpendMap.get(tx.categoryId) ?? 0) + personalSharePaise,
      );
    } else if (tx.type === 'refund') {
      if (!tx.linkedTransactionId) {
        categoryNetSpendMap.set(
          tx.categoryId,
          (categoryNetSpendMap.get(tx.categoryId) ?? 0) - tx.amountPaise,
        );
      }
    } else if (tx.type === 'investment') {
      if (getTransactionInvestmentDirection(tx) === 'in') {
        netInvestmentDeployedPaise -= tx.amountPaise;
      } else {
        netInvestmentDeployedPaise += tx.amountPaise;
      }
    }
  }

  const includedBuckets = buckets
    .filter((bucket) => {
      if (bucket.deletedAt !== null) {
        return false;
      }
      if (bucket.isActive) {
        return true;
      }
      if (!snapshot) {
        return false;
      }
      const hasOpening = (snapshot.allocationOpeningsPaise[bucket.id] ?? 0) !== 0;
      const hasOverride = Object.prototype.hasOwnProperty.call(
        snapshot.allocationContributionOverridesPaise,
        bucket.id,
      );
      const hasAdjustment = (snapshot.allocationAdjustmentsPaise[bucket.id] ?? 0) !== 0;
      return hasOpening || hasOverride || hasAdjustment;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  let totalOpeningPaise = 0;
  let totalContributionPaise = 0;
  let totalActualUsedPaise = 0;
  let totalAdjustmentPaise = 0;
  let totalClosingPaise = 0;

  const items: AllocationBucketReportItem[] = includedBuckets.map((bucket) => {
    const openingPaise = snapshot?.allocationOpeningsPaise[bucket.id] ?? 0;

    let contributionPaise = 0;
    let contributionSource: AllocationContributionSource = 'none';

    if (
      snapshot &&
      Object.prototype.hasOwnProperty.call(snapshot.allocationContributionOverridesPaise, bucket.id)
    ) {
      contributionPaise = snapshot.allocationContributionOverridesPaise[bucket.id] ?? 0;
      contributionSource = 'override';
    } else if (bucket.defaultMonthlyAllocationPaise !== null) {
      contributionPaise = bucket.defaultMonthlyAllocationPaise;
      contributionSource = 'bucket_default';
    } else if (
      bucket.kind === 'category' &&
      bucket.linkedCategoryId &&
      budgetConfig?.categoryLimits[bucket.linkedCategoryId] != null
    ) {
      contributionPaise = budgetConfig.categoryLimits[bucket.linkedCategoryId] ?? 0;
      contributionSource = 'budget_limit';
    } else if (
      bucket.kind === 'investment' &&
      budgetConfig?.monthlyInvestmentTargetPaise != null
    ) {
      contributionPaise = budgetConfig.monthlyInvestmentTargetPaise;
      contributionSource = 'investment_target';
    }

    let actualUsedPaise = 0;
    if (bucket.kind === 'category') {
      actualUsedPaise = bucket.linkedCategoryId
        ? (categoryNetSpendMap.get(bucket.linkedCategoryId) ?? 0)
        : 0;
    } else if (bucket.kind === 'investment') {
      actualUsedPaise = netInvestmentDeployedPaise;
    }

    const adjustmentPaise = snapshot?.allocationAdjustmentsPaise[bucket.id] ?? 0;
    const closingPaise = openingPaise + contributionPaise - actualUsedPaise + adjustmentPaise;

    totalOpeningPaise += openingPaise;
    totalContributionPaise += contributionPaise;
    totalActualUsedPaise += actualUsedPaise;
    totalAdjustmentPaise += adjustmentPaise;
    totalClosingPaise += closingPaise;

    return {
      bucket,
      openingPaise,
      contributionPaise,
      contributionSource,
      actualUsedPaise,
      adjustmentPaise,
      closingPaise,
    };
  });

  return {
    items,
    totalOpeningPaise,
    totalContributionPaise,
    totalActualUsedPaise,
    totalAdjustmentPaise,
    totalClosingPaise,
  };
}

export type ReconciliationStatus = 'balanced' | 'unallocated' | 'over_allocated';

export interface MonthReconciliationInput {
  bankAndCashClosingPaise: number;
  creditCardsSignedClosingPaise: number;
  pendingReceivablesPaise: number;
  totalAllocationsClosingPaise: number;
}

export interface MonthReconciliation {
  bankAndCashClosingPaise: number;
  creditCardsSignedClosingPaise: number;
  netLiquidPaise: number;
  pendingReceivablesPaise: number;
  realNetPositionPaise: number;
  totalAllocationsClosingPaise: number;
  gapPaise: number;
  status: ReconciliationStatus;
}

export function computeMonthReconciliation(input: MonthReconciliationInput): MonthReconciliation {
  const {
    bankAndCashClosingPaise,
    creditCardsSignedClosingPaise,
    pendingReceivablesPaise,
    totalAllocationsClosingPaise,
  } = input;

  const netLiquidPaise = bankAndCashClosingPaise + creditCardsSignedClosingPaise;
  const realNetPositionPaise = netLiquidPaise + pendingReceivablesPaise;
  const gapPaise = realNetPositionPaise - totalAllocationsClosingPaise;
  const status: ReconciliationStatus =
    gapPaise === 0 ? 'balanced' : gapPaise > 0 ? 'unallocated' : 'over_allocated';

  return {
    bankAndCashClosingPaise,
    creditCardsSignedClosingPaise,
    netLiquidPaise,
    pendingReceivablesPaise,
    realNetPositionPaise,
    totalAllocationsClosingPaise,
    gapPaise,
    status,
  };
}

export interface BuildClosedCurrentMonthSnapshotInput {
  monthKey: string;
  existingSnapshot: MonthlyBalanceSnapshot | null;
  actorUid: string;
  nowIso: string;
}

export function buildClosedCurrentMonthSnapshot(
  input: BuildClosedCurrentMonthSnapshotInput,
): MonthlyBalanceSnapshot {
  const { monthKey, existingSnapshot, actorUid, nowIso } = input;
  return {
    id: monthKey,
    monthKey,
    createdByUid: existingSnapshot?.createdByUid ?? actorUid,
    createdAt: existingSnapshot?.createdAt ?? nowIso,
    updatedAt: nowIso,
    deletedAt: null,
    schemaVersion: existingSnapshot?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
    accountOpeningsPaise: { ...(existingSnapshot?.accountOpeningsPaise ?? {}) },
    allocationOpeningsPaise: { ...(existingSnapshot?.allocationOpeningsPaise ?? {}) },
    allocationContributionOverridesPaise: {
      ...(existingSnapshot?.allocationContributionOverridesPaise ?? {}),
    },
    allocationAdjustmentsPaise: { ...(existingSnapshot?.allocationAdjustmentsPaise ?? {}) },
    closedAt: nowIso,
    closedByUid: actorUid,
  };
}

export interface BuildNextMonthCarryForwardSnapshotInput {
  currentMonthKey: string;
  accountLedgers: Pick<AccountLedgersReport, 'allAccounts'>;
  allocationReport: Pick<AllocationReport, 'items'>;
  existingNextSnapshot: MonthlyBalanceSnapshot | null;
  actorUid: string;
  nowIso: string;
}

export function buildNextMonthCarryForwardSnapshot(
  input: BuildNextMonthCarryForwardSnapshotInput,
): MonthlyBalanceSnapshot {
  const {
    currentMonthKey,
    accountLedgers,
    allocationReport,
    existingNextSnapshot,
    actorUid,
    nowIso,
  } = input;

  const nextMonthKey = getNextMonthKey(currentMonthKey);

  const accountOpeningsPaise: Record<string, number> = {};
  for (const acc of accountLedgers.allAccounts) {
    accountOpeningsPaise[acc.sourceId] = acc.closingBalancePaise;
  }

  const allocationOpeningsPaise: Record<string, number> = {};
  for (const item of allocationReport.items) {
    allocationOpeningsPaise[item.bucket.id] = item.closingPaise;
  }

  return {
    id: nextMonthKey,
    monthKey: nextMonthKey,
    createdByUid: existingNextSnapshot?.createdByUid ?? actorUid,
    createdAt: existingNextSnapshot?.createdAt ?? nowIso,
    updatedAt: nowIso,
    deletedAt: null,
    schemaVersion: existingNextSnapshot?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
    accountOpeningsPaise,
    allocationOpeningsPaise,
    allocationContributionOverridesPaise: {
      ...(existingNextSnapshot?.allocationContributionOverridesPaise ?? {}),
    },
    allocationAdjustmentsPaise: {
      ...(existingNextSnapshot?.allocationAdjustmentsPaise ?? {}),
    },
    closedAt: existingNextSnapshot?.closedAt ?? null,
    closedByUid: existingNextSnapshot?.closedByUid ?? null,
  };
}
