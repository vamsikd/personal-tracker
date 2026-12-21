import { deriveExpensesMonthlyLimitPaise, getExpenseTimestamp } from './analytics';
import { isOneTimeCategory } from './defaults';
import { getLinkedTransactionId, isReceivableParentTransaction } from './receivables';
import {
  type AllocationBucket,
  bucketIncludesInvestments,
  type BudgetConfig,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type ExpenseCategory,
  getAllocationBucketCategoryIds,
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

export const CURRENT_MONTH_SAVINGS_BUCKET_ID = '__current_month_savings__';

export interface CurrentMonthSavingsBreakdown {
  incomePaise: number;
  expensesBudgetPaise: number;
  investmentsBudgetPaise: number;
  oneTimeExpensePaise: number;
  netSavingsPaise: number;
}

export interface CurrentMonthSavingsEntry {
  transaction: Expense;
  signedDeltaPaise: number;
  personalSharePaise: number | null;
}

export interface AllocationReport {
  items: AllocationBucketReportItem[];
  totalOpeningPaise: number;
  totalContributionPaise: number;
  totalActualUsedPaise: number;
  totalAdjustmentPaise: number;
  totalClosingPaise: number;
  currentMonthSavings: CurrentMonthSavingsBreakdown;
  totalWithSavingsClosingPaise: number;
}

export interface ComputeAllocationReportInput {
  buckets: readonly AllocationBucket[];
  transactions: readonly Expense[];
  budgetConfig: BudgetConfig | null;
  snapshot: MonthlyBalanceSnapshot | null;
  categories?: readonly ExpenseCategory[];
}

export function resolveBucketFallbackContribution(
  bucket: Pick<
    AllocationBucket,
    | 'kind'
    | 'linkedCategoryId'
    | 'linkedCategoryIds'
    | 'includesInvestments'
    | 'defaultMonthlyAllocationPaise'
  >,
  budgetConfig: BudgetConfig | null,
): { contributionPaise: number; contributionSource: AllocationContributionSource } {
  if (bucket.defaultMonthlyAllocationPaise !== null) {
    return {
      contributionPaise: bucket.defaultMonthlyAllocationPaise,
      contributionSource: 'bucket_default',
    };
  }

  const linkedCatIds = getAllocationBucketCategoryIds(bucket);
  let catSum = 0;
  let hasAnyCatLimit = false;
  for (const catId of linkedCatIds) {
    const limit = budgetConfig?.categoryLimits[catId];
    if (limit != null) {
      catSum += limit;
      hasAnyCatLimit = true;
    }
  }

  let invTarget = 0;
  let hasInvTarget = false;
  if (bucketIncludesInvestments(bucket) && budgetConfig?.monthlyInvestmentTargetPaise != null) {
    invTarget = budgetConfig.monthlyInvestmentTargetPaise;
    hasInvTarget = true;
  }

  if (hasAnyCatLimit || hasInvTarget) {
    return {
      contributionPaise: catSum + invTarget,
      contributionSource: hasAnyCatLimit ? 'budget_limit' : 'investment_target',
    };
  }

  return { contributionPaise: 0, contributionSource: 'none' };
}

export function computeAllocationReport(input: ComputeAllocationReportInput): AllocationReport {
  const { buckets, transactions, budgetConfig, snapshot, categories } = input;
  const activeTransactions = transactions.filter((tx) => tx.deletedAt === null);

  // Signed net personal spend per category (not clamped at 0 so excess refunds restore the bucket).
  const categoryNetSpendMap = new Map<string, number>();
  let incomePaise = 0;
  let netInvestmentDeployedPaise = 0;

  for (const tx of activeTransactions) {
    if (tx.type === 'income') {
      incomePaise += tx.amountPaise;
    } else if (tx.type === 'expense') {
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
    } else {
      const fallback = resolveBucketFallbackContribution(bucket, budgetConfig);
      contributionPaise = fallback.contributionPaise;
      contributionSource = fallback.contributionSource;
    }

    let actualUsedPaise = 0;
    for (const catId of getAllocationBucketCategoryIds(bucket)) {
      actualUsedPaise += categoryNetSpendMap.get(catId) ?? 0;
    }
    if (bucketIncludesInvestments(bucket)) {
      actualUsedPaise += netInvestmentDeployedPaise;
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

  items.sort(
    (a, b) =>
      b.closingPaise - a.closingPaise ||
      a.bucket.name.localeCompare(b.bucket.name, undefined, { sensitivity: 'base' }),
  );

  const expensesBudgetPaise = deriveExpensesMonthlyLimitPaise(budgetConfig, categories ?? []) ?? 0;
  const investmentsBudgetPaise = budgetConfig?.monthlyInvestmentTargetPaise ?? 0;
  let oneTimeExpensePaise = 0;
  for (const [catId, netSpendPaise] of categoryNetSpendMap.entries()) {
    if (isOneTimeCategory(catId)) {
      oneTimeExpensePaise += netSpendPaise;
    }
  }

  const netSavingsPaise =
    incomePaise - expensesBudgetPaise - investmentsBudgetPaise - oneTimeExpensePaise;

  const currentMonthSavings: CurrentMonthSavingsBreakdown = {
    incomePaise,
    expensesBudgetPaise,
    investmentsBudgetPaise,
    oneTimeExpensePaise,
    netSavingsPaise,
  };

  return {
    items,
    totalOpeningPaise,
    totalContributionPaise,
    totalActualUsedPaise,
    totalAdjustmentPaise,
    totalClosingPaise,
    currentMonthSavings,
    totalWithSavingsClosingPaise: totalClosingPaise + netSavingsPaise,
  };
}

/**
 * Computes chronological entries that feed the dynamic `Current Month Savings` calculation
 * (all income and One-Time expenses / unlinked refunds).
 */
export function computeCurrentMonthSavingsEntries(
  transactions: readonly Expense[],
): CurrentMonthSavingsEntry[] {
  const entries: CurrentMonthSavingsEntry[] = [];
  for (const tx of transactions) {
    if (tx.deletedAt !== null) {
      continue;
    }
    if (tx.type === 'income') {
      entries.push({
        transaction: tx,
        signedDeltaPaise: tx.amountPaise,
        personalSharePaise: null,
      });
    } else if (isOneTimeCategory(tx.categoryId) && tx.type === 'expense') {
      const personalSharePaise = tx.receivable
        ? Math.max(0, tx.amountPaise - tx.receivable.expectedAmountPaise)
        : tx.amountPaise;
      entries.push({
        transaction: tx,
        signedDeltaPaise: -personalSharePaise,
        personalSharePaise,
      });
    } else if (
      isOneTimeCategory(tx.categoryId) &&
      tx.type === 'refund' &&
      !tx.linkedTransactionId
    ) {
      entries.push({
        transaction: tx,
        signedDeltaPaise: tx.amountPaise,
        personalSharePaise: null,
      });
    }
  }

  entries.sort((a, b) => compareTransactionsChronologicallyAsc(a.transaction, b.transaction));
  return entries;
}

export interface AllocationBucketEntry {
  transaction: Expense;
  signedDeltaPaise: number;
  personalSharePaise: number | null;
  runningBalanceAfterPaise: number;
}

/**
 * Computes chronological statement entries for a single allocation bucket starting from
 * `openingPaise + contributionPaise`, so the final entry balance plus `adjustmentPaise`
 * equals `closingPaise` identically.
 */
export function computeAllocationBucketEntries(
  item: AllocationBucketReportItem,
  transactions: readonly Expense[],
): AllocationBucketEntry[] {
  const { bucket } = item;
  const linkedCatSet = new Set(getAllocationBucketCategoryIds(bucket));
  const tracksInv = bucketIncludesInvestments(bucket);
  if (linkedCatSet.size === 0 && !tracksInv) {
    return [];
  }

  const matched: { transaction: Expense; signedDeltaPaise: number; personalSharePaise: number | null }[] = [];

  for (const tx of transactions) {
    if (tx.deletedAt !== null) {
      continue;
    }
    if (linkedCatSet.has(tx.categoryId)) {
      if (tx.type === 'expense') {
        const personalSharePaise = tx.receivable
          ? Math.max(0, tx.amountPaise - tx.receivable.expectedAmountPaise)
          : tx.amountPaise;
        matched.push({
          transaction: tx,
          signedDeltaPaise: -personalSharePaise,
          personalSharePaise,
        });
      } else if (tx.type === 'refund' && !tx.linkedTransactionId) {
        matched.push({
          transaction: tx,
          signedDeltaPaise: tx.amountPaise,
          personalSharePaise: null,
        });
      }
    } else if (tracksInv && tx.type === 'investment') {
      const isIn = getTransactionInvestmentDirection(tx) === 'in';
      matched.push({
        transaction: tx,
        signedDeltaPaise: isIn ? tx.amountPaise : -tx.amountPaise,
        personalSharePaise: null,
      });
    }
  }

  matched.sort((a, b) => compareTransactionsChronologicallyAsc(a.transaction, b.transaction));

  let runningBalance = item.openingPaise + item.contributionPaise;
  return matched.map((row) => {
    runningBalance += row.signedDeltaPaise;
    return {
      transaction: row.transaction,
      signedDeltaPaise: row.signedDeltaPaise,
      personalSharePaise: row.personalSharePaise,
      runningBalanceAfterPaise: runningBalance,
    };
  });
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
  allocationReport: Pick<AllocationReport, 'items'> & {
    currentMonthSavings?: Pick<CurrentMonthSavingsBreakdown, 'netSavingsPaise'>;
  };
  existingNextSnapshot: MonthlyBalanceSnapshot | null;
  savingsSweepTargetBucketId?: string | null;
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
    savingsSweepTargetBucketId = null,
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

  const sweepPaise = allocationReport.currentMonthSavings?.netSavingsPaise ?? 0;
  if (
    savingsSweepTargetBucketId &&
    sweepPaise !== 0 &&
    Object.prototype.hasOwnProperty.call(allocationOpeningsPaise, savingsSweepTargetBucketId)
  ) {
    allocationOpeningsPaise[savingsSweepTargetBucketId] =
      (allocationOpeningsPaise[savingsSweepTargetBucketId] ?? 0) + sweepPaise;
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

export function hasCurrentMonthSavingsActivity(cms: CurrentMonthSavingsBreakdown): boolean {
  return (
    cms.netSavingsPaise !== 0 ||
    cms.incomePaise !== 0 ||
    cms.expensesBudgetPaise !== 0 ||
    cms.investmentsBudgetPaise !== 0 ||
    cms.oneTimeExpensePaise !== 0
  );
}

/**
 * Selects top accounts sorted descending by absolute closing balance (`|closingBalancePaise|`),
 * so high credit card dues surface alongside large bank balances.
 */
export function selectTopAccounts(
  accounts: readonly AccountStatement[],
  limit = 5,
): AccountStatement[] {
  const safeLimit = Math.max(0, limit);
  if (safeLimit === 0 || accounts.length === 0) {
    return [];
  }
  return [...accounts]
    .sort(
      (a, b) =>
        Math.abs(b.closingBalancePaise) - Math.abs(a.closingBalancePaise) ||
        b.closingBalancePaise - a.closingBalancePaise ||
        b.transactionCount - a.transactionCount ||
        a.sourceName.localeCompare(b.sourceName, undefined, { sensitivity: 'base' }),
    )
    .slice(0, safeLimit);
}

export type TopAllocationEntry =
  | {
      kind: 'bucket';
      id: string;
      closingPaise: number;
      item: AllocationBucketReportItem;
    }
  | {
      kind: 'savings';
      id: typeof CURRENT_MONTH_SAVINGS_BUCKET_ID;
      closingPaise: number;
      savings: CurrentMonthSavingsBreakdown;
    };

/**
 * Selects top allocations sorted descending by `closingPaise`, including the dynamic
 * auto Savings row when it has activity in the month.
 */
export function selectTopAllocations(
  report: AllocationReport,
  limit = 5,
): TopAllocationEntry[] {
  const safeLimit = Math.max(0, limit);
  if (safeLimit === 0) {
    return [];
  }

  const entries: TopAllocationEntry[] = report.items.map((item) => ({
    kind: 'bucket',
    id: item.bucket.id,
    closingPaise: item.closingPaise,
    item,
  }));

  if (hasCurrentMonthSavingsActivity(report.currentMonthSavings)) {
    entries.push({
      kind: 'savings',
      id: CURRENT_MONTH_SAVINGS_BUCKET_ID,
      closingPaise: report.currentMonthSavings.netSavingsPaise,
      savings: report.currentMonthSavings,
    });
  }

  return entries
    .sort((a, b) => {
      if (b.closingPaise !== a.closingPaise) {
        return b.closingPaise - a.closingPaise;
      }
      if (a.kind !== b.kind) {
        return a.kind === 'bucket' ? -1 : 1;
      }
      if (a.kind === 'bucket' && b.kind === 'bucket') {
        return (
          a.item.bucket.sortOrder - b.item.bucket.sortOrder ||
          a.item.bucket.name.localeCompare(b.item.bucket.name, undefined, {
            sensitivity: 'base',
          })
        );
      }
      return 0;
    })
    .slice(0, safeLimit);
}
