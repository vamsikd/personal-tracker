import { useRouter } from 'expo-router';
import { useMemo } from 'react';

import type { AppNotificationItem } from '@/core/notifications';
import { formatPaise } from '@/core/utils';

import { buildMonthWindow, computeMonthlySummary } from '../domain';

import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
} from './useExpensesData';
import { useSmsReviewQueue } from './useSmsReviewQueue';

/**
 * Produces real-time, dismissible Expense Tracker alerts for the top-right Notification Center:
 *   - Pending SMS drafts ready to review
 *   - Monthly budget warning / exceeded alerts
 *   - Category budget warning / exceeded alerts
 */
export function useExpenseNotifications(): AppNotificationItem[] {
  const router = useRouter();
  const { canRead, canWrite } = useExpenseSpace();

  const currentMonth = useMemo(() => {
    const now = new Date();
    return buildMonthWindow(now.getFullYear(), now.getMonth() + 1);
  }, []);

  const expensesQuery = useExpensesRange(currentMonth.startDate, currentMonth.endDate);
  const { categories } = useExpenseCategories();
  const budgetsQuery = useBudgetConfig();
  const smsQueue = useSmsReviewQueue();

  return useMemo<AppNotificationItem[]>(() => {
    if (!canRead) {
      return [];
    }

    const items: AppNotificationItem[] = [];

    if (smsQueue.pendingCount > 0) {
      const count = smsQueue.pendingCount;
      const newestHash = smsQueue.pendingDrafts[0]?.smsMessageHash ?? 'none';
      items.push({
        id: `expenses-sms-review-${count}-${newestHash}`,
        highlightCount: count,
        title: count === 1 ? 'Transaction to Review' : 'Transactions to Review',
        subtitle: canWrite
          ? 'Tap to approve, edit, or dismiss'
          : 'Tap to view pending transactions',
        tone: 'primary',
        icon: 'sms',
        onPress: () => {
          router.navigate({
            pathname: '/(tabs)/transactions',
            params: { tab: 'review', ts: String(Date.now()) },
          });
        },
      });
    }

    const summary = computeMonthlySummary(
      expensesQuery.data ?? [],
      budgetsQuery.data ?? null,
      categories,
    );

    if (
      summary.monthlyLimitPaise !== null &&
      (summary.budgetStatus === 'exceeded' || summary.budgetStatus === 'warning')
    ) {
      const isExceeded = summary.budgetStatus === 'exceeded';
      const overBy = Math.abs(summary.remainingBudgetPaise ?? 0);
      items.push({
        id: `expenses-budget-monthly-${currentMonth.monthKey}-${summary.budgetStatus}`,
        title: isExceeded
          ? `Monthly budget exceeded (${summary.budgetUtilizationPct ?? 100}%)`
          : `Monthly budget at ${summary.budgetUtilizationPct ?? 0}%`,
        subtitle: isExceeded
          ? `Over your ${currentMonth.fullLabel} limit by ${formatPaise(overBy, { round: true, spaced: true })}.`
          : `${formatPaise(summary.regularNetExpensePaise, { round: true, spaced: true })} spent of ${formatPaise(summary.monthlyLimitPaise, { round: true, spaced: true })}.`,
        tone: isExceeded ? 'destructive' : 'warning',
        icon: 'budget',
        onPress: () => {
          router.push(canWrite ? '/expenses/budgets' : '/(tabs)');
        },
      });
    }

    for (const catBudget of summary.categoryBudgets) {
      if (catBudget.status !== 'exceeded' && catBudget.status !== 'warning') {
        continue;
      }
      const isExceeded = catBudget.status === 'exceeded';
      items.push({
        id: `expenses-budget-cat-${currentMonth.monthKey}-${catBudget.categoryId}-${catBudget.status}`,
        title: isExceeded
          ? `${catBudget.categoryName} budget exceeded (${catBudget.utilizationPct}%)`
          : `${catBudget.categoryName} budget at ${catBudget.utilizationPct}%`,
        subtitle: `${formatPaise(catBudget.spentPaise, { round: true, spaced: true })} of ${formatPaise(catBudget.limitPaise, { round: true, spaced: true })} in ${currentMonth.shortLabel}.`,
        tone: isExceeded ? 'destructive' : 'warning',
        icon: 'budget',
        onPress: () => {
          router.push(canWrite ? '/expenses/budgets' : '/(tabs)');
        },
      });
    }

    return items;
  }, [
    budgetsQuery.data,
    canRead,
    canWrite,
    categories,
    currentMonth.fullLabel,
    currentMonth.monthKey,
    currentMonth.shortLabel,
    expensesQuery.data,
    router,
    smsQueue.pendingCount,
    smsQueue.pendingDrafts,
  ]);
}
