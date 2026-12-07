import {
  type BudgetConfig,
  type CategoryColorToken,
  type CategoryIconKey,
  type Expense,
  type ExpenseCategory,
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
  totalIncomePaise: number;
  totalTransferPaise: number;
  savingsPaise: number;
  transactionCount: number;
  monthlyLimitPaise: number | null;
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

export function computeMonthlySummary(
  expenses: readonly Expense[],
  budgetConfig: BudgetConfig | null,
  categories: readonly ExpenseCategory[],
): MonthlySummary {
  const active = expenses.filter((item) => item.deletedAt === null);
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const warningThresholdPct = budgetConfig?.warningThresholdPct ?? 80;

  let grossExpensePaise = 0;
  let totalRefundPaise = 0;
  let totalIncomePaise = 0;
  let totalTransferPaise = 0;

  const catSpendMap = new Map<string, { name: string; amountPaise: number; count: number }>();
  const sourceSpendMap = new Map<string, { name: string; amountPaise: number; count: number }>();
  const merchantSpendMap = new Map<string, { amountPaise: number; count: number }>();

  for (const item of active) {
    if (item.type === 'expense') {
      grossExpensePaise += item.amountPaise;

      const catEntry = catSpendMap.get(item.categoryId);
      const resolvedCatName = categoryById.get(item.categoryId)?.name ?? item.categoryName;
      catSpendMap.set(item.categoryId, {
        name: resolvedCatName,
        amountPaise: (catEntry?.amountPaise ?? 0) + item.amountPaise,
        count: (catEntry?.count ?? 0) + 1,
      });

      const sourceKey = item.paymentSourceId ?? 'src_other';
      const sourceEntry = sourceSpendMap.get(sourceKey);
      sourceSpendMap.set(sourceKey, {
        name: item.paymentSourceName,
        amountPaise: (sourceEntry?.amountPaise ?? 0) + item.amountPaise,
        count: (sourceEntry?.count ?? 0) + 1,
      });

      const merchantLabel =
        item.merchant?.trim() || item.notes?.trim() || resolvedCatName;
      const merchantEntry = merchantSpendMap.get(merchantLabel);
      merchantSpendMap.set(merchantLabel, {
        amountPaise: (merchantEntry?.amountPaise ?? 0) + item.amountPaise,
        count: (merchantEntry?.count ?? 0) + 1,
      });
    } else if (item.type === 'refund') {
      totalRefundPaise += item.amountPaise;
    } else if (item.type === 'income') {
      totalIncomePaise += item.amountPaise;
    } else if (item.type === 'transfer') {
      totalTransferPaise += item.amountPaise;
    }
  }

  const netExpensePaise = Math.max(0, grossExpensePaise - totalRefundPaise);
  const savingsPaise = totalIncomePaise - netExpensePaise;

  const monthlyLimitPaise = budgetConfig?.monthlyLimitPaise ?? null;
  const remainingBudgetPaise =
    monthlyLimitPaise !== null ? monthlyLimitPaise - netExpensePaise : null;
  const budgetUtilizationPct =
    monthlyLimitPaise !== null && monthlyLimitPaise > 0
      ? Math.round((netExpensePaise / monthlyLimitPaise) * 100)
      : null;
  const budgetStatus = resolveBudgetStatus(netExpensePaise, monthlyLimitPaise, warningThresholdPct);

  const categoryBudgets: CategoryBudgetProgress[] = [];
  if (budgetConfig) {
    for (const [categoryId, limitPaise] of Object.entries(budgetConfig.categoryLimits)) {
      if (!Number.isInteger(limitPaise) || limitPaise <= 0) {
        continue;
      }
      const catMeta = categoryById.get(categoryId);
      const spentPaise = catSpendMap.get(categoryId)?.amountPaise ?? 0;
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

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(catSpendMap.entries())
    .map(([categoryId, data]) => {
      const catMeta = categoryById.get(categoryId);
      return {
        categoryId,
        categoryName: data.name,
        icon: catMeta?.icon ?? 'tag',
        colorToken: catMeta?.colorToken ?? 'blue',
        amountPaise: data.amountPaise,
        sharePct:
          grossExpensePaise > 0 ? Math.round((data.amountPaise / grossExpensePaise) * 100) : 0,
        transactionCount: data.count,
      };
    })
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const paymentSourceBreakdown: PaymentSourceBreakdownItem[] = Array.from(sourceSpendMap.entries())
    .map(([paymentSourceId, data]) => ({
      paymentSourceId,
      paymentSourceName: data.name,
      amountPaise: data.amountPaise,
      sharePct:
        grossExpensePaise > 0 ? Math.round((data.amountPaise / grossExpensePaise) * 100) : 0,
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
    totalIncomePaise,
    totalTransferPaise,
    savingsPaise,
    transactionCount: active.length,
    monthlyLimitPaise,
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
      bucket.grossExpense += item.amountPaise;
    } else if (item.type === 'refund') {
      bucket.refund += item.amountPaise;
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
      const sortedItems = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      let netFlowPaise = 0;
      for (const item of sortedItems) {
        if (item.type === 'expense') {
          netFlowPaise -= item.amountPaise;
        } else if (item.type === 'income' || item.type === 'refund') {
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
