import { isOneTimeCategory } from './defaults';
import {
  type BudgetConfig,
  type CategoryColorToken,
  type CategoryIconKey,
  type Expense,
  type ExpenseCategory,
  getTransactionAdvanceDirection,
  getTransactionInvestmentDirection,
  type PaymentSource,
} from './types';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/**
 * Returns the full English month name for a 1-indexed month (`1..12`), e.g. `12` -> `'December'`.
 */
export function getFullMonthName(month: number): string {
  return LONG_MONTHS[month - 1] ?? 'January';
}

/**
 * Formats a month window with its full month name and year, e.g. `'December 2026'`.
 */
export function getFullMonthLabel(window: Pick<MonthWindow, 'month' | 'year'>): string {
  return `${getFullMonthName(window.month)} ${window.year}`;
}

export type BudgetStatus = 'unset' | 'ok' | 'warning' | 'exceeded';

export interface MonthWindow {
  year: number;
  month: number; // 1..12
  monthKey: string; // YYYY-MM
  shortLabel: string; // e.g. Dec
  fullLabel: string; // e.g. Dec 2026
  startDate: string; // YYYY-MM-01
  endDate: string; // YYYY-MM-DD (last day of month)
}

export interface CategoryBudgetProgress {
  categoryId: string;
  categoryName: string;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  spentPaise: number;
  limitPaise: number;
  utilizationPct: number;
  status: Exclude<BudgetStatus, 'unset'>;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  amountPaise: number;
  sharePct: number;
  transactionCount: number;
}

export interface PaymentSourceBreakdownItem {
  paymentSourceId: string;
  paymentSourceName: string;
  amountPaise: number;
  sharePct: number;
  transactionCount: number;
}

export interface MerchantBreakdownItem {
  merchantLabel: string;
  amountPaise: number;
  transactionCount: number;
}

export interface MonthlySummary {
  grossExpensePaise: number;
  totalRefundPaise: number;
  netExpensePaise: number;
  regularGrossExpensePaise: number;
  regularRefundPaise: number;
  regularNetExpensePaise: number;
  oneTimeGrossExpensePaise: number;
  oneTimeRefundPaise: number;
  oneTimeNetExpensePaise: number;
  totalIncomePaise: number;
  investmentSentPaise: number;
  investmentReceivedPaise: number;
  totalInvestmentPaise: number;
  writtenOffPaise: number;
  totalTransferPaise: number;
  savingsPaise: number;
  transactionCount: number;
  monthlyLimitPaise: number | null;
  monthlyInvestmentTargetPaise: number | null;
  remainingBudgetPaise: number | null;
  budgetUtilizationPct: number | null;
  budgetStatus: BudgetStatus;
  warningThresholdPct: number;
  categoryBudgets: CategoryBudgetProgress[];
  categoriesWithinLimitCount: number;
  categoryBreakdown: CategoryBreakdownItem[];
  paymentSourceBreakdown: PaymentSourceBreakdownItem[];
  topMerchants: MerchantBreakdownItem[];
}

export interface MonthlyTrendPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  expensePaise: number;
  incomePaise: number;
}

export interface DateGroupedExpenses {
  date: string; // YYYY-MM-DD
  netFlowPaise: number; // expenses negative, income/refund positive, transfer excluded
  items: Expense[];
}

export function buildMonthWindow(year: number, month: number): MonthWindow {
  const normalized = new Date(Date.UTC(year, month - 1, 1));
  const y = normalized.getUTCFullYear();
  const m = normalized.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  const shortLabel = SHORT_MONTHS[m - 1] ?? 'Jan';

  return {
    year: y,
    month: m,
    monthKey: `${y}-${mm}`,
    shortLabel,
    fullLabel: `${shortLabel} ${y}`,
    startDate: `${y}-${mm}-01`,
    endDate: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function shiftMonthWindow(window: Pick<MonthWindow, 'year' | 'month'>, deltaMonths: number): MonthWindow {
  return buildMonthWindow(window.year, window.month + deltaMonths);
}

export function buildTrailingMonthWindows(year: number, month: number, count: number): MonthWindow[] {
  const safeCount = Math.max(1, Math.min(24, Math.trunc(count)));
  const windows: MonthWindow[] = [];
  for (let offset = -(safeCount - 1); offset <= 0; offset += 1) {
    windows.push(buildMonthWindow(year, month + offset));
  }
  return windows;
}

export interface MonthRange {
  start: MonthWindow;
  end: MonthWindow;
  startDate: string;
  endDate: string;
  monthCount: number;
  isSingleMonth: boolean;
  label: string;
}

export function buildMonthRange(start: MonthWindow, end?: MonthWindow): MonthRange {
  const rawEnd = end ?? start;
  const [normStart, normEnd] =
    start.monthKey <= rawEnd.monthKey ? [start, rawEnd] : [rawEnd, start];
  const monthCount =
    (normEnd.year - normStart.year) * 12 + (normEnd.month - normStart.month) + 1;
  const isSingleMonth = monthCount === 1;
  const label = isSingleMonth
    ? normStart.fullLabel
    : normStart.year === normEnd.year
      ? `${normStart.shortLabel} – ${normEnd.shortLabel} ${normEnd.year}`
      : `${normStart.fullLabel} – ${normEnd.fullLabel}`;

  return {
    start: normStart,
    end: normEnd,
    startDate: normStart.startDate,
    endDate: normEnd.endDate,
    monthCount,
    isSingleMonth,
    label,
  };
}

export function buildIndianFiscalYearRange(
  reference: Pick<MonthWindow, 'year' | 'month'>,
): MonthRange {
  const fyStartYear = reference.month >= 4 ? reference.year : reference.year - 1;
  return buildMonthRange(
    buildMonthWindow(fyStartYear, 4),
    buildMonthWindow(reference.year, reference.month),
  );
}

export function scaleBudgetConfigForMonths(
  budgetConfig: BudgetConfig | null,
  monthCount: number,
): BudgetConfig | null {
  const safeCount = Math.max(1, Math.trunc(monthCount));
  if (!budgetConfig || safeCount <= 1) {
    return budgetConfig;
  }

  const scaledCategoryLimits: Record<string, number> = {};
  for (const [categoryId, limitPaise] of Object.entries(budgetConfig.categoryLimits)) {
    scaledCategoryLimits[categoryId] =
      Number.isInteger(limitPaise) && limitPaise > 0 ? limitPaise * safeCount : limitPaise;
  }

  return {
    ...budgetConfig,
    monthlyLimitPaise:
      budgetConfig.monthlyLimitPaise !== null
        ? budgetConfig.monthlyLimitPaise * safeCount
        : null,
    monthlyInvestmentTargetPaise:
      budgetConfig.monthlyInvestmentTargetPaise != null
        ? budgetConfig.monthlyInvestmentTargetPaise * safeCount
        : budgetConfig.monthlyInvestmentTargetPaise,
    categoryLimits: scaledCategoryLimits,
  };
}

export function resolveBudgetStatus(
  spentPaise: number,
  limitPaise: number | null,
  warningThresholdPct: number,
): BudgetStatus {
  if (limitPaise === null || limitPaise <= 0) {
    return 'unset';
  }
  const pct = (spentPaise / limitPaise) * 100;
  if (pct >= 100) {
    return 'exceeded';
  }
  if (pct >= warningThresholdPct) {
    return 'warning';
  }
  return 'ok';
}

export function computeMonthDeltaPct(currentPaise: number, previousPaise: number): number | null {
  if (previousPaise <= 0) {
    return null;
  }
  return Math.round(((currentPaise - previousPaise) / previousPaise) * 100);
}

export interface MonthlySummaryOptions {
  allTransactions?: readonly Expense[];
  selectedMonthKey?: string;
}

/**
 * Derives the monthly Expenses budget limit from active non-`One-Time` expense
 * category limits, falling back to `budgetConfig.monthlyLimitPaise` only when
 * `categoryLimits` is empty.
 */
export function deriveExpensesMonthlyLimitPaise(
  budgetConfig: BudgetConfig | null,
  categories: readonly ExpenseCategory[],
): number | null {
  if (!budgetConfig) {
    return null;
  }
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const entries = Object.entries(budgetConfig.categoryLimits);
  if (entries.length === 0) {
    return budgetConfig.monthlyLimitPaise ?? null;
  }

  let derivedSum = 0;
  for (const [categoryId, limitPaise] of entries) {
    if (!Number.isInteger(limitPaise) || limitPaise <= 0 || isOneTimeCategory(categoryId)) {
      continue;
    }
    const cat = categoryById.get(categoryId);
    if (cat && (!cat.isActive || cat.kind !== 'expense')) {
      continue;
    }
    derivedSum += limitPaise;
  }

  return derivedSum > 0 ? derivedSum : null;
}

export function computeMonthlySummary(
  expenses: readonly Expense[],
  budgetConfig: BudgetConfig | null,
  categories: readonly ExpenseCategory[],
  options?: MonthlySummaryOptions,
): MonthlySummary {
  const active = expenses.filter((item) => item.deletedAt === null);
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const warningThresholdPct = budgetConfig?.warningThresholdPct ?? 80;

  let grossExpensePaise = 0;
  let totalRefundPaise = 0;
  let regularGrossExpensePaise = 0;
  let regularRefundPaise = 0;
  let oneTimeGrossExpensePaise = 0;
  let oneTimeRefundPaise = 0;
  let totalIncomePaise = 0;
  let investmentSentPaise = 0;
  let investmentReceivedPaise = 0;
  let totalTransferPaise = 0;

  const catSpendMap = new Map<string, { name: string; amountPaise: number; count: number }>();
  const catRefundMap = new Map<string, { amountPaise: number; count: number }>();
  const sourceSpendMap = new Map<string, { name: string; amountPaise: number; count: number }>();
  const merchantSpendMap = new Map<string, { amountPaise: number; count: number }>();

  for (const item of active) {
    if (item.type === 'expense') {
      const personalSharePaise = item.receivable
        ? Math.max(0, item.amountPaise - item.receivable.expectedAmountPaise)
        : item.amountPaise;

      grossExpensePaise += personalSharePaise;
      if (isOneTimeCategory(item.categoryId)) {
        oneTimeGrossExpensePaise += personalSharePaise;
      } else {
        regularGrossExpensePaise += personalSharePaise;
      }

      if (personalSharePaise > 0) {
        const catEntry = catSpendMap.get(item.categoryId);
        const resolvedCatName = categoryById.get(item.categoryId)?.name ?? item.categoryName;
        catSpendMap.set(item.categoryId, {
          name: resolvedCatName,
          amountPaise: (catEntry?.amountPaise ?? 0) + personalSharePaise,
          count: (catEntry?.count ?? 0) + 1,
        });

        const merchantLabel =
          item.merchant?.trim() || item.notes?.trim() || resolvedCatName;
        const merchantEntry = merchantSpendMap.get(merchantLabel);
        merchantSpendMap.set(merchantLabel, {
          amountPaise: (merchantEntry?.amountPaise ?? 0) + personalSharePaise,
          count: (merchantEntry?.count ?? 0) + 1,
        });
      }

      // Attribute full outflow to Payment Sources (including counterparty share) so card/bank totals match statements.
      const sourceKey = item.paymentSourceId ?? 'src_other';
      const sourceEntry = sourceSpendMap.get(sourceKey);
      sourceSpendMap.set(sourceKey, {
        name: item.paymentSourceName,
        amountPaise: (sourceEntry?.amountPaise ?? 0) + item.amountPaise,
        count: (sourceEntry?.count ?? 0) + 1,
      });
    } else if (item.type === 'refund') {
      if (item.linkedTransactionId) {
        continue;
      }
      totalRefundPaise += item.amountPaise;
      if (isOneTimeCategory(item.categoryId)) {
        oneTimeRefundPaise += item.amountPaise;
      } else {
        regularRefundPaise += item.amountPaise;
      }
      const refundEntry = catRefundMap.get(item.categoryId);
      catRefundMap.set(item.categoryId, {
        amountPaise: (refundEntry?.amountPaise ?? 0) + item.amountPaise,
        count: (refundEntry?.count ?? 0) + 1,
      });
    } else if (item.type === 'income') {
      totalIncomePaise += item.amountPaise;
    } else if (item.type === 'investment') {
      if (getTransactionInvestmentDirection(item) === 'in') {
        investmentReceivedPaise += item.amountPaise;
      } else {
        investmentSentPaise += item.amountPaise;
      }
    } else if (item.type === 'transfer') {
      totalTransferPaise += item.amountPaise;
    } else if (item.type === 'advance' && item.advanceDirection === 'given') {
      const sourceKey = item.paymentSourceId ?? 'src_other';
      const sourceEntry = sourceSpendMap.get(sourceKey);
      sourceSpendMap.set(sourceKey, {
        name: item.paymentSourceName,
        amountPaise: (sourceEntry?.amountPaise ?? 0) + item.amountPaise,
        count: (sourceEntry?.count ?? 0) + 1,
      });
    }
  }

  let writtenOffPaise = 0;
  const writeOffSource = options?.allTransactions
    ? options.allTransactions.filter((item) => item.deletedAt === null)
    : active;
  for (const item of writeOffSource) {
    if (item.type !== 'expense' && item.type !== 'advance') {
      continue;
    }
    const amt = item.receivable?.writtenOffAmountPaise ?? 0;
    if (amt <= 0) {
      continue;
    }
    if (options?.selectedMonthKey) {
      if (item.receivable?.writtenOffAt?.startsWith(options.selectedMonthKey)) {
        writtenOffPaise += amt;
      }
    } else {
      writtenOffPaise += amt;
    }
  }

  const totalInvestmentPaise = investmentSentPaise - investmentReceivedPaise;
  const regularNetExpensePaise = Math.max(0, regularGrossExpensePaise - regularRefundPaise);
  const oneTimeNetExpensePaise = Math.max(0, oneTimeGrossExpensePaise - oneTimeRefundPaise);
  const netExpensePaise = regularNetExpensePaise + oneTimeNetExpensePaise;
  const savingsPaise = totalIncomePaise - netExpensePaise - totalInvestmentPaise - writtenOffPaise;

  const monthlyLimitPaise = deriveExpensesMonthlyLimitPaise(budgetConfig, categories);
  const monthlyInvestmentTargetPaise = budgetConfig?.monthlyInvestmentTargetPaise ?? null;
  const remainingBudgetPaise =
    monthlyLimitPaise !== null ? monthlyLimitPaise - regularNetExpensePaise : null;
  const budgetUtilizationPct =
    monthlyLimitPaise !== null && monthlyLimitPaise > 0
      ? Math.round((regularNetExpensePaise / monthlyLimitPaise) * 100)
      : null;
  const budgetStatus = resolveBudgetStatus(
    regularNetExpensePaise,
    monthlyLimitPaise,
    warningThresholdPct,
  );

  const getNetCategorySpendPaise = (categoryId: string): number => {
    const gross = catSpendMap.get(categoryId)?.amountPaise ?? 0;
    const refunded = catRefundMap.get(categoryId)?.amountPaise ?? 0;
    return Math.max(0, gross - refunded);
  };

  const categoryBudgets: CategoryBudgetProgress[] = [];
  if (budgetConfig) {
    for (const [categoryId, limitPaise] of Object.entries(budgetConfig.categoryLimits)) {
      if (!Number.isInteger(limitPaise) || limitPaise <= 0) {
        continue;
      }
      if (isOneTimeCategory(categoryId)) {
        continue;
      }
      const catMeta = categoryById.get(categoryId);
      if (catMeta && (!catMeta.isActive || catMeta.kind !== 'expense')) {
        continue;
      }
      const spentPaise = getNetCategorySpendPaise(categoryId);
      const utilizationPct = Math.round((spentPaise / limitPaise) * 100);
      const status = resolveBudgetStatus(spentPaise, limitPaise, warningThresholdPct);
      categoryBudgets.push({
        categoryId,
        categoryName: catMeta?.name ?? catSpendMap.get(categoryId)?.name ?? categoryId,
        icon: catMeta?.icon ?? 'tag',
        colorToken: catMeta?.colorToken ?? 'blue',
        spentPaise,
        limitPaise,
        utilizationPct,
        status: status === 'unset' ? 'ok' : status,
      });
    }
  }
  categoryBudgets.sort((a, b) => b.utilizationPct - a.utilizationPct);

  const categoriesWithinLimitCount = categoryBudgets.filter(
    (item) => item.status !== 'exceeded',
  ).length;

  const rawCategoryNetEntries = Array.from(catSpendMap.entries())
    .map(([categoryId, data]) => {
      const refundEntry = catRefundMap.get(categoryId);
      const netAmountPaise = Math.max(0, data.amountPaise - (refundEntry?.amountPaise ?? 0));
      return {
        categoryId,
        data,
        netAmountPaise,
        transactionCount: data.count + (refundEntry?.count ?? 0),
      };
    })
    .filter((entry) => entry.netAmountPaise > 0);

  const categoryBreakdownTotalPaise = rawCategoryNetEntries.reduce(
    (sum, entry) => sum + entry.netAmountPaise,
    0,
  );

  const categoryBreakdown: CategoryBreakdownItem[] = rawCategoryNetEntries
    .map(({ categoryId, data, netAmountPaise, transactionCount }) => {
      const catMeta = categoryById.get(categoryId);
      return {
        categoryId,
        categoryName: data.name,
        icon: catMeta?.icon ?? 'tag',
        colorToken: catMeta?.colorToken ?? 'blue',
        amountPaise: netAmountPaise,
        sharePct:
          categoryBreakdownTotalPaise > 0
            ? Math.round((netAmountPaise / categoryBreakdownTotalPaise) * 100)
            : 0,
        transactionCount,
      };
    })
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const totalSourceOutflowPaise = Array.from(sourceSpendMap.values()).reduce(
    (sum, item) => sum + item.amountPaise,
    0,
  );
  const paymentSourceBreakdown: PaymentSourceBreakdownItem[] = Array.from(sourceSpendMap.entries())
    .map(([paymentSourceId, data]) => ({
      paymentSourceId,
      paymentSourceName: data.name,
      amountPaise: data.amountPaise,
      sharePct:
        totalSourceOutflowPaise > 0
          ? Math.round((data.amountPaise / totalSourceOutflowPaise) * 100)
          : 0,
      transactionCount: data.count,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const topMerchants: MerchantBreakdownItem[] = Array.from(merchantSpendMap.entries())
    .map(([merchantLabel, data]) => ({
      merchantLabel,
      amountPaise: data.amountPaise,
      transactionCount: data.count,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 8);

  return {
    grossExpensePaise,
    totalRefundPaise,
    netExpensePaise,
    regularGrossExpensePaise,
    regularRefundPaise,
    regularNetExpensePaise,
    oneTimeGrossExpensePaise,
    oneTimeRefundPaise,
    oneTimeNetExpensePaise,
    totalIncomePaise,
    investmentSentPaise,
    investmentReceivedPaise,
    totalInvestmentPaise,
    writtenOffPaise,
    totalTransferPaise,
    savingsPaise,
    transactionCount: active.length,
    monthlyLimitPaise,
    monthlyInvestmentTargetPaise,
    remainingBudgetPaise,
    budgetUtilizationPct,
    budgetStatus,
    warningThresholdPct,
    categoryBudgets,
    categoriesWithinLimitCount,
    categoryBreakdown,
    paymentSourceBreakdown,
    topMerchants,
  };
}

export function computeMonthlyTrends(
  expenses: readonly Expense[],
  windows: readonly MonthWindow[],
): MonthlyTrendPoint[] {
  const byMonth = new Map<string, { grossExpense: number; refund: number; income: number }>();
  for (const w of windows) {
    byMonth.set(w.monthKey, { grossExpense: 0, refund: 0, income: 0 });
  }

  for (const item of expenses) {
    if (item.deletedAt !== null) {
      continue;
    }
    const key = item.transactionDate.slice(0, 7);
    const bucket = byMonth.get(key);
    if (!bucket) {
      continue;
    }
    if (item.type === 'expense') {
      const personalSharePaise = item.receivable
        ? Math.max(0, item.amountPaise - item.receivable.expectedAmountPaise)
        : item.amountPaise;
      bucket.grossExpense += personalSharePaise;
    } else if (item.type === 'refund') {
      if (!item.linkedTransactionId) {
        bucket.refund += item.amountPaise;
      }
    } else if (item.type === 'income') {
      bucket.income += item.amountPaise;
    }
  }

  return windows.map((w) => {
    const bucket = byMonth.get(w.monthKey) ?? { grossExpense: 0, refund: 0, income: 0 };
    return {
      monthKey: w.monthKey,
      shortLabel: w.shortLabel,
      fullLabel: w.fullLabel,
      expensePaise: Math.max(0, bucket.grossExpense - bucket.refund),
      incomePaise: bucket.income,
    };
  });
}

export function getExpenseTimestamp(expense: Pick<Expense, 'transactionAt' | 'createdAt'>): string {
  return expense.transactionAt ?? expense.createdAt;
}

export function compareExpensesByRecency(
  a: Pick<Expense, 'transactionDate' | 'transactionAt' | 'createdAt'>,
  b: Pick<Expense, 'transactionDate' | 'transactionAt' | 'createdAt'>,
): number {
  const byDate = b.transactionDate.localeCompare(a.transactionDate);
  if (byDate !== 0) {
    return byDate;
  }
  return getExpenseTimestamp(b).localeCompare(getExpenseTimestamp(a));
}

export function groupExpensesByDate(expenses: readonly Expense[]): DateGroupedExpenses[] {
  const active = expenses.filter((item) => item.deletedAt === null);
  const byDate = new Map<string, Expense[]>();

  for (const item of active) {
    const list = byDate.get(item.transactionDate) ?? [];
    list.push(item);
    byDate.set(item.transactionDate, list);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => {
      const sortedItems = [...items].sort((a, b) =>
        getExpenseTimestamp(b).localeCompare(getExpenseTimestamp(a)),
      );
      let netFlowPaise = 0;
      for (const item of sortedItems) {
        if (item.type === 'expense') {
          const personalSharePaise = item.receivable
            ? Math.max(0, item.amountPaise - item.receivable.expectedAmountPaise)
            : item.amountPaise;
          netFlowPaise -= personalSharePaise;
        } else if (item.type === 'investment') {
          if (getTransactionInvestmentDirection(item) === 'in') {
            netFlowPaise += item.amountPaise;
          } else {
            netFlowPaise -= item.amountPaise;
          }
        } else if (item.type === 'income') {
          netFlowPaise += item.amountPaise;
        } else if (item.type === 'refund' && !item.linkedTransactionId) {
          netFlowPaise += item.amountPaise;
        }
      }
      return {
        date,
        netFlowPaise,
        items: sortedItems,
      };
    });
}

export interface PaymentSourceLatestActivity {
  source: PaymentSource;
  latestExpense: Expense;
}

/**
 * Returns the latest active transaction for each active, user-configured (non-built-in)
 * Payment Source that has at least one recorded transaction, sorted by most recent first.
 */
export function computeLatestByPaymentSource(
  paymentSources: readonly PaymentSource[],
  expenses: readonly Expense[],
): PaymentSourceLatestActivity[] {
  const customSources = paymentSources.filter(
    (s) => !s.isBuiltIn && s.isActive && s.deletedAt === null,
  );
  if (customSources.length === 0) {
    return [];
  }

  const latestBySourceId = new Map<string, Expense>();
  for (const item of expenses) {
    if (item.deletedAt !== null || !item.paymentSourceId) {
      continue;
    }
    const current = latestBySourceId.get(item.paymentSourceId);
    if (!current || compareExpensesByRecency(item, current) < 0) {
      latestBySourceId.set(item.paymentSourceId, item);
    }
  }

  const results: PaymentSourceLatestActivity[] = [];
  for (const source of customSources) {
    const latestExpense = latestBySourceId.get(source.id);
    if (latestExpense) {
      results.push({ source, latestExpense });
    }
  }

  return results.sort((a, b) => compareExpensesByRecency(a.latestExpense, b.latestExpense));
}

/**
 * Computes the remaining daily safe-to-spend budget allowance (in integer paise) for a month:
 *   - Returns `null` when no monthly budget is set or when viewing a completed past month.
 *   - For the current month, divides remaining budget across remaining days (inclusive of today).
 *   - Clamps at `0` once budget is exceeded.
 */
export function computeSafeToSpendPerDayPaise(
  remainingBudgetPaise: number | null,
  selectedMonth: MonthWindow,
  now: Date = new Date(),
): number | null {
  if (remainingBudgetPaise === null) {
    return null;
  }
  const currentMonth = buildMonthWindow(now.getFullYear(), now.getMonth() + 1);
  if (selectedMonth.monthKey < currentMonth.monthKey) {
    return null;
  }

  const daysInSelectedMonth = new Date(selectedMonth.year, selectedMonth.month, 0).getDate();
  const remainingDays =
    selectedMonth.monthKey === currentMonth.monthKey
      ? Math.max(1, daysInSelectedMonth - now.getDate() + 1)
      : daysInSelectedMonth;

  if (remainingBudgetPaise <= 0) {
    return 0;
  }
  return Math.round(remainingBudgetPaise / remainingDays);
}

/**
 * Computes total all-time pending receivables (in integer paise) across active
 * shared expenses (`type === 'expense'`) and outgoing advances (`type === 'advance' && advanceDirection === 'given'`).
 */
export function computePendingReceivablesPaise(allTransactions: readonly Expense[]): number {
  let pendingPaise = 0;
  for (const item of allTransactions) {
    if (item.deletedAt !== null) {
      continue;
    }
    const isReceivableSource =
      item.type === 'expense' || (item.type === 'advance' && item.advanceDirection === 'given');
    if (!isReceivableSource || !item.receivable || item.receivable.status === 'settled') {
      continue;
    }
    const remainingPaise = Math.max(
      0,
      item.receivable.expectedAmountPaise -
        item.receivable.receivedAmountPaise -
        item.receivable.writtenOffAmountPaise,
    );
    pendingPaise += remainingPaise;
  }
  return pendingPaise;
}

export interface RegularRolloverItem {
  categoryId: string;
  categoryName: string;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  actualPaise: number;
  budgetPaise: number | null;
  netBalancePaise: number | null;
  utilizationPct: number | null;
  status: BudgetStatus;
  sharePct: number;
  transactionCount: number;
}

export interface RegularRolloverSummary {
  totalBudgetPaise: number | null;
  totalActualPaise: number;
  netBalancePaise: number | null;
  transactionCount: number;
}

export interface InvestmentRolloverCategoryItem {
  categoryId: string;
  categoryName: string;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  sentPaise: number;
  receivedPaise: number;
  actualPaise: number;
  sharePct: number;
  transactionCount: number;
}

export interface InvestmentRolloverGroup {
  sentPaise: number;
  receivedPaise: number;
  actualPaise: number;
  budgetPaise: number | null;
  netBalancePaise: number | null;
  utilizationPct: number | null;
  transactionCount: number;
  categories: InvestmentRolloverCategoryItem[];
}

export interface OneTimeSubcategoryRolloverItem {
  subcategory: string;
  actualPaise: number;
  sharePct: number;
  transactionCount: number;
}

export interface OneTimeRolloverGroup {
  actualPaise: number;
  transactionCount: number;
  subcategories: OneTimeSubcategoryRolloverItem[];
}

export interface CategoryRolloverReport {
  regularSummary: RegularRolloverSummary;
  regularItems: RegularRolloverItem[];
  investments: InvestmentRolloverGroup;
  oneTime: OneTimeRolloverGroup;
}

/**
 * Computes the monthly Net Balance & Rollover report for Insights → Categories:
 *   - Regular: all budgeted categories (including ₹0 spend) + any unbudgeted spent categories
 *   - Investments: single group rollup against monthlyInvestmentTargetPaise + per-category drilldown
 *   - One-Time: single group rollup (Budget NA) + per-subcategory drilldown
 */
export function computeCategoryRolloverReport(
  expenses: readonly Expense[],
  budgetConfig: BudgetConfig | null,
  categories: readonly ExpenseCategory[],
  monthCount = 1,
): CategoryRolloverReport {
  const effectiveBudget = scaleBudgetConfigForMonths(budgetConfig, monthCount);
  const active = expenses.filter((item) => item.deletedAt === null);
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const warningThresholdPct = effectiveBudget?.warningThresholdPct ?? 80;

  let regularGross = 0;
  let regularRefund = 0;
  let regularTxnCount = 0;
  const regSpendMap = new Map<string, { name: string; amountPaise: number; count: number }>();
  const regRefundMap = new Map<string, { amountPaise: number; count: number }>();

  let investmentSent = 0;
  let investmentReceived = 0;
  let investmentTxnCount = 0;
  const invCatMap = new Map<
    string,
    { name: string; sentPaise: number; receivedPaise: number; count: number }
  >();

  let oneTimeGross = 0;
  let oneTimeRefund = 0;
  let oneTimeTxnCount = 0;
  const oneTimeSubSpendMap = new Map<string, { amountPaise: number; count: number }>();
  const oneTimeSubRefundMap = new Map<string, { amountPaise: number; count: number }>();

  for (const item of active) {
    if (item.type === 'expense') {
      const personalSharePaise = item.receivable
        ? Math.max(0, item.amountPaise - item.receivable.expectedAmountPaise)
        : item.amountPaise;

      if (isOneTimeCategory(item.categoryId)) {
        oneTimeGross += personalSharePaise;
        oneTimeTxnCount += 1;
        if (personalSharePaise > 0) {
          const subKey = item.subcategory?.trim() || 'Uncategorized';
          const prev = oneTimeSubSpendMap.get(subKey);
          oneTimeSubSpendMap.set(subKey, {
            amountPaise: (prev?.amountPaise ?? 0) + personalSharePaise,
            count: (prev?.count ?? 0) + 1,
          });
        }
      } else {
        regularGross += personalSharePaise;
        regularTxnCount += 1;
        if (personalSharePaise > 0) {
          const resolvedName = categoryById.get(item.categoryId)?.name ?? item.categoryName;
          const prev = regSpendMap.get(item.categoryId);
          regSpendMap.set(item.categoryId, {
            name: resolvedName,
            amountPaise: (prev?.amountPaise ?? 0) + personalSharePaise,
            count: (prev?.count ?? 0) + 1,
          });
        }
      }
    } else if (item.type === 'refund') {
      if (item.linkedTransactionId) {
        continue;
      }
      if (isOneTimeCategory(item.categoryId)) {
        oneTimeRefund += item.amountPaise;
        oneTimeTxnCount += 1;
        const subKey = item.subcategory?.trim() || 'Uncategorized';
        const prev = oneTimeSubRefundMap.get(subKey);
        oneTimeSubRefundMap.set(subKey, {
          amountPaise: (prev?.amountPaise ?? 0) + item.amountPaise,
          count: (prev?.count ?? 0) + 1,
        });
      } else {
        regularRefund += item.amountPaise;
        regularTxnCount += 1;
        const prev = regRefundMap.get(item.categoryId);
        regRefundMap.set(item.categoryId, {
          amountPaise: (prev?.amountPaise ?? 0) + item.amountPaise,
          count: (prev?.count ?? 0) + 1,
        });
      }
    } else if (item.type === 'investment') {
      const isCredit = getTransactionInvestmentDirection(item) === 'in';
      if (isCredit) {
        investmentReceived += item.amountPaise;
      } else {
        investmentSent += item.amountPaise;
      }
      investmentTxnCount += 1;
      const resolvedName = categoryById.get(item.categoryId)?.name ?? item.categoryName;
      const prev = invCatMap.get(item.categoryId);
      invCatMap.set(item.categoryId, {
        name: resolvedName,
        sentPaise: (prev?.sentPaise ?? 0) + (isCredit ? 0 : item.amountPaise),
        receivedPaise: (prev?.receivedPaise ?? 0) + (isCredit ? item.amountPaise : 0),
        count: (prev?.count ?? 0) + 1,
      });
    }
  }

  const totalActualPaise = Math.max(0, regularGross - regularRefund);
  const totalBudgetPaise = deriveExpensesMonthlyLimitPaise(effectiveBudget, categories);
  const regularSummary: RegularRolloverSummary = {
    totalBudgetPaise,
    totalActualPaise,
    netBalancePaise: totalBudgetPaise !== null ? totalBudgetPaise - totalActualPaise : null,
    transactionCount: regularTxnCount,
  };

  const regularLimitById = new Map<string, number>();
  if (effectiveBudget) {
    for (const [categoryId, limitPaise] of Object.entries(effectiveBudget.categoryLimits)) {
      if (!Number.isInteger(limitPaise) || limitPaise <= 0 || isOneTimeCategory(categoryId)) {
        continue;
      }
      const catMeta = categoryById.get(categoryId);
      if (catMeta && (!catMeta.isActive || catMeta.kind !== 'expense')) {
        continue;
      }
      regularLimitById.set(categoryId, limitPaise);
    }
  }

  const regularCategoryIds = new Set<string>(regularLimitById.keys());
  for (const [categoryId, spend] of regSpendMap.entries()) {
    const refunded = regRefundMap.get(categoryId)?.amountPaise ?? 0;
    if (Math.max(0, spend.amountPaise - refunded) > 0) {
      regularCategoryIds.add(categoryId);
    }
  }

  const regularItems: RegularRolloverItem[] = Array.from(regularCategoryIds)
    .map((categoryId) => {
      const catMeta = categoryById.get(categoryId);
      const spend = regSpendMap.get(categoryId);
      const refund = regRefundMap.get(categoryId);
      const actualPaise = Math.max(0, (spend?.amountPaise ?? 0) - (refund?.amountPaise ?? 0));
      const budgetPaise = regularLimitById.get(categoryId) ?? null;
      const netBalancePaise = budgetPaise !== null ? budgetPaise - actualPaise : null;
      const utilizationPct =
        budgetPaise !== null && budgetPaise > 0
          ? Math.round((actualPaise / budgetPaise) * 100)
          : null;
      const status = resolveBudgetStatus(actualPaise, budgetPaise, warningThresholdPct);
      const sharePct =
        totalActualPaise > 0 ? Math.round((actualPaise / totalActualPaise) * 100) : 0;

      return {
        categoryId,
        categoryName: catMeta?.name ?? spend?.name ?? categoryId,
        icon: catMeta?.icon ?? 'tag',
        colorToken: catMeta?.colorToken ?? 'blue',
        actualPaise,
        budgetPaise,
        netBalancePaise,
        utilizationPct,
        status,
        sharePct,
        transactionCount: (spend?.count ?? 0) + (refund?.count ?? 0),
      };
    })
    .sort((a, b) => {
      const aBudgeted = a.budgetPaise !== null;
      const bBudgeted = b.budgetPaise !== null;
      const aRank = aBudgeted ? (a.actualPaise > 0 ? 0 : 1) : 2;
      const bRank = bBudgeted ? (b.actualPaise > 0 ? 0 : 1) : 2;
      if (aRank !== bRank) {
        return aRank - bRank;
      }
      if (a.actualPaise !== b.actualPaise) {
        return b.actualPaise - a.actualPaise;
      }
      if ((a.budgetPaise ?? 0) !== (b.budgetPaise ?? 0)) {
        return (b.budgetPaise ?? 0) - (a.budgetPaise ?? 0);
      }
      return a.categoryName.localeCompare(b.categoryName);
    });

  const investmentTotal = investmentSent - investmentReceived;
  const invBudgetPaise = effectiveBudget?.monthlyInvestmentTargetPaise ?? null;
  const totalAbsCategoryNet = Array.from(invCatMap.values()).reduce(
    (sum, data) => sum + Math.abs(data.sentPaise - data.receivedPaise),
    0,
  );
  const invCategories: InvestmentRolloverCategoryItem[] = Array.from(invCatMap.entries())
    .map(([categoryId, data]) => {
      const catMeta = categoryById.get(categoryId);
      const actualPaise = data.sentPaise - data.receivedPaise;
      return {
        categoryId,
        categoryName: data.name,
        icon: catMeta?.icon ?? 'trending-up',
        colorToken: catMeta?.colorToken ?? 'emerald',
        sentPaise: data.sentPaise,
        receivedPaise: data.receivedPaise,
        actualPaise,
        sharePct:
          totalAbsCategoryNet > 0
            ? Math.round((Math.abs(actualPaise) / totalAbsCategoryNet) * 100)
            : 0,
        transactionCount: data.count,
      };
    })
    .sort(
      (a, b) =>
        Math.abs(b.actualPaise) - Math.abs(a.actualPaise) ||
        b.sentPaise - a.sentPaise ||
        a.categoryName.localeCompare(b.categoryName),
    );

  const investments: InvestmentRolloverGroup = {
    sentPaise: investmentSent,
    receivedPaise: investmentReceived,
    actualPaise: investmentTotal,
    budgetPaise: invBudgetPaise,
    netBalancePaise: invBudgetPaise !== null ? invBudgetPaise - investmentTotal : null,
    utilizationPct:
      invBudgetPaise !== null && invBudgetPaise > 0
        ? Math.max(0, Math.round((investmentTotal / invBudgetPaise) * 100))
        : null,
    transactionCount: investmentTxnCount,
    categories: invCategories,
  };

  const oneTimeActualPaise = Math.max(0, oneTimeGross - oneTimeRefund);
  const oneTimeSubcategories: OneTimeSubcategoryRolloverItem[] = Array.from(
    oneTimeSubSpendMap.entries(),
  )
    .map(([subcategory, data]) => {
      const refund = oneTimeSubRefundMap.get(subcategory);
      const actualPaise = Math.max(0, data.amountPaise - (refund?.amountPaise ?? 0));
      return {
        subcategory,
        actualPaise,
        sharePct:
          oneTimeActualPaise > 0 ? Math.round((actualPaise / oneTimeActualPaise) * 100) : 0,
        transactionCount: data.count + (refund?.count ?? 0),
      };
    })
    .filter((item) => item.actualPaise > 0)
    .sort((a, b) => b.actualPaise - a.actualPaise || a.subcategory.localeCompare(b.subcategory));

  const oneTime: OneTimeRolloverGroup = {
    actualPaise: oneTimeActualPaise,
    transactionCount: oneTimeTxnCount,
    subcategories: oneTimeSubcategories,
  };

  return {
    regularSummary,
    regularItems,
    investments,
    oneTime,
  };
}

export interface TransactionSearchOptions {
  categoryName?: string;
  paymentSourceName?: string;
}

/**
 * Matches a transaction against a user search query across:
 * notes/merchant/description/counterparty, expense type, category, payment source, and amount.
 */
export function matchesTransactionSearch(
  item: Expense,
  rawQuery: string,
  options?: TransactionSearchOptions,
): boolean {
  const queryLower = rawQuery.trim().toLowerCase();
  if (queryLower.length === 0) {
    return true;
  }

  const counterparty =
    item.type === 'expense' || item.type === 'advance'
      ? (item.receivable?.counterpartyName ?? '')
      : '';
  const advDir = getTransactionAdvanceDirection(item);
  const typeHints =
    advDir === 'given'
      ? 'advance sent given'
      : advDir === 'received'
        ? 'advance received'
        : item.type === 'expense' && item.receivable
          ? 'shared'
          : item.type === 'investment'
            ? getTransactionInvestmentDirection(item) === 'in'
              ? 'redeem'
              : 'invest'
            : '';

  const haystack = [
    item.merchant ?? '',
    item.notes ?? '',
    item.description ?? '',
    counterparty,
    item.type,
    typeHints,
    options?.categoryName ?? '',
    item.categoryName,
    item.subcategory ?? '',
    options?.paymentSourceName ?? '',
    item.paymentSourceName,
  ]
    .join(' ')
    .toLowerCase();

  if (haystack.includes(queryLower)) {
    return true;
  }

  const compactQuery = rawQuery.replace(/[₹,\s]/g, '');
  if (compactQuery.length > 0 && /^\d+(\.\d*)?$/.test(compactQuery)) {
    const wholeRupees = String(Math.floor(item.amountPaise / 100));
    const exactRupees = String(item.amountPaise / 100);
    const fixedRupees = (item.amountPaise / 100).toFixed(2);
    if (
      wholeRupees.includes(compactQuery) ||
      exactRupees.includes(compactQuery) ||
      fixedRupees.includes(compactQuery)
    ) {
      return true;
    }
  }

  return false;
}
