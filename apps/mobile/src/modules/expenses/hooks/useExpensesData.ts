import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';
import { repositories } from '@/core/di';
import {
  DEFAULT_NOTIFICATION_CHANNEL_ID,
  getNotificationsEnabled,
  sendLocalNotification,
} from '@/core/notifications';
import { formatPaise } from '@/core/utils';

import {
  type BudgetConfig,
  buildMonthWindow,
  computeMonthlySummary,
  type Expense,
  type ExpenseCategory,
  type MerchantAlias,
  mergeWithBuiltInPaymentSources,
  mergeWithDefaultCategories,
  type PaymentSource,
} from '../domain';

import { expenseQueryKeys } from './expenseQueryKeys';

export function useExpenseSpace() {
  const { user } = useAuth();
  const { getModuleAccess } = useAccess();
  const access = getModuleAccess('expenses');
  const canWrite = access.permission === 'owner' || access.permission === 'editor';
  const canRead = access.permission !== 'none' && Boolean(access.spaceOwnerUid);

  return {
    userUid: user?.uid ?? '',
    spaceOwnerUid: access.spaceOwnerUid,
    permission: access.permission,
    isSharedSpace: access.isSharedSpace,
    spaceName: access.spaceName,
    canWrite,
    canRead,
  };
}

export function useExpensesRange(startDate?: string, endDate?: string) {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.list(spaceOwnerUid, startDate, endDate),
    queryFn: () => repositories.expenses.listExpenses(spaceOwnerUid, { startDate, endDate }),
    enabled: canRead,
    networkMode: 'offlineFirst',
  });
}

export function useExpenseById(id: string | null) {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.detail(spaceOwnerUid, id ?? ''),
    queryFn: () => (id ? repositories.expenses.getExpenseById(spaceOwnerUid, id) : null),
    enabled: canRead && Boolean(id),
    networkMode: 'offlineFirst',
  });
}

export function useExpenseCategories() {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  const query = useQuery({
    queryKey: expenseQueryKeys.categories(spaceOwnerUid),
    queryFn: () => repositories.expenses.listCategories(spaceOwnerUid),
    enabled: canRead,
    networkMode: 'offlineFirst',
  });

  const categories = useMemo(
    () => mergeWithDefaultCategories(query.data ?? [], 'system'),
    [query.data],
  );

  return {
    ...query,
    categories,
  };
}

export function usePaymentSources() {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  const query = useQuery({
    queryKey: expenseQueryKeys.paymentSources(spaceOwnerUid),
    queryFn: () => repositories.expenses.listPaymentSources(spaceOwnerUid),
    enabled: canRead,
    networkMode: 'offlineFirst',
  });

  const paymentSources = useMemo(
    () => mergeWithBuiltInPaymentSources(query.data ?? [], 'system'),
    [query.data],
  );

  return {
    ...query,
    paymentSources,
  };
}

export function useMerchantAliases() {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.aliases(spaceOwnerUid),
    queryFn: () => repositories.expenses.listMerchantAliases(spaceOwnerUid),
    enabled: canRead,
    networkMode: 'offlineFirst',
  });
}

export function useBudgetConfig() {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.budgets(spaceOwnerUid),
    queryFn: () => repositories.expenses.getBudgetConfig(spaceOwnerUid),
    enabled: canRead,
    networkMode: 'offlineFirst',
  });
}

async function notifyIfBudgetThresholdCrossed(params: {
  spaceOwnerUid: string;
  created: Expense;
  categories: ExpenseCategory[];
  budgetConfig: BudgetConfig | null;
}): Promise<void> {
  if (params.created.type !== 'expense' || !params.budgetConfig) {
    return;
  }
  const notificationsAllowed = await getNotificationsEnabled();
  if (!notificationsAllowed) {
    return;
  }

  const [yearStr, monthStr] = params.created.transactionDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return;
  }
  const win = buildMonthWindow(year, month);
  const monthExpenses = await repositories.expenses.listExpenses(params.spaceOwnerUid, {
    startDate: win.startDate,
    endDate: win.endDate,
  });
  const summary = computeMonthlySummary(monthExpenses, params.budgetConfig, params.categories);
  const priorExpenses = monthExpenses.filter((e) => e.id !== params.created.id);
  const priorSummary = computeMonthlySummary(priorExpenses, params.budgetConfig, params.categories);

  if (
    summary.monthlyLimitPaise &&
    summary.budgetStatus !== 'ok' &&
    summary.budgetStatus !== 'unset' &&
    summary.budgetStatus !== priorSummary.budgetStatus
  ) {
    await sendLocalNotification({
      title:
        summary.budgetStatus === 'exceeded'
          ? 'Monthly budget limit reached'
          : `Monthly budget at ${summary.budgetUtilizationPct ?? 0}%`,
      body: `Spent ${formatPaise(summary.regularNetExpensePaise, { compact: true })} of ${formatPaise(summary.monthlyLimitPaise, { compact: true })} in ${win.fullLabel}.`,
      channelId: DEFAULT_NOTIFICATION_CHANNEL_ID,
    });
    return;
  }

  const catBudget = summary.categoryBudgets.find((c) => c.categoryId === params.created.categoryId);
  const priorCat = priorSummary.categoryBudgets.find(
    (c) => c.categoryId === params.created.categoryId,
  );
  if (catBudget && catBudget.status !== 'ok' && catBudget.status !== priorCat?.status) {
    await sendLocalNotification({
      title:
        catBudget.status === 'exceeded'
          ? `${catBudget.categoryName} budget exceeded`
          : `${catBudget.categoryName} budget at ${catBudget.utilizationPct}%`,
      body: `Spent ${formatPaise(catBudget.spentPaise, { compact: true })} of ${formatPaise(catBudget.limitPaise, { compact: true })}.`,
      channelId: DEFAULT_NOTIFICATION_CHANNEL_ID,
    });
  }
}

export function useCreateExpense() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { data: budgetConfig } = useBudgetConfig();

  return useMutation({
    mutationFn: (expense: Expense) => repositories.expenses.createExpense(spaceOwnerUid, expense),
    networkMode: 'offlineFirst',
    onSuccess: (created) => {
      queryClient.setQueryData(expenseQueryKeys.detail(spaceOwnerUid, created.id), created);
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.all(spaceOwnerUid) });
      void notifyIfBudgetThresholdCrossed({
        spaceOwnerUid,
        created,
        categories,
        budgetConfig: budgetConfig ?? null,
      }).catch(() => undefined);
    },
  });
}

export function useUpdateExpense() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (expense: Expense) => repositories.expenses.updateExpense(spaceOwnerUid, expense),
    networkMode: 'offlineFirst',
    onSuccess: (updated) => {
      queryClient.setQueryData(expenseQueryKeys.detail(spaceOwnerUid, updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.all(spaceOwnerUid) });
    },
  });
}

export function useRemoveExpense() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (id: string) =>
      repositories.expenses.removeExpense(spaceOwnerUid, id, new Date().toISOString()),
    networkMode: 'offlineFirst',
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.all(spaceOwnerUid) });
    },
  });
}

export function useWriteOffReceivable() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid, userUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (parentId: string) =>
      repositories.expenses.writeOffReceivable(
        spaceOwnerUid,
        parentId,
        userUid,
        new Date().toISOString(),
      ),
    networkMode: 'offlineFirst',
    onSuccess: (updated) => {
      queryClient.setQueryData(expenseQueryKeys.detail(spaceOwnerUid, updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.all(spaceOwnerUid) });
    },
  });
}

export function useUpsertCategory() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (category: ExpenseCategory) =>
      repositories.expenses.upsertCategory(spaceOwnerUid, category),
    networkMode: 'offlineFirst',
    onSuccess: (saved) => {
      queryClient.setQueryData<ExpenseCategory[]>(
        expenseQueryKeys.categories(spaceOwnerUid),
        (prev = []) => {
          const filtered = prev.filter((item) => item.id !== saved.id);
          return [...filtered, saved].sort((a, b) => a.name.localeCompare(b.name));
        },
      );
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.categories(spaceOwnerUid),
      });
    },
  });
}

export function useUpsertPaymentSource() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (source: PaymentSource) =>
      repositories.expenses.upsertPaymentSource(spaceOwnerUid, source),
    networkMode: 'offlineFirst',
    onSuccess: (saved) => {
      queryClient.setQueryData<PaymentSource[]>(
        expenseQueryKeys.paymentSources(spaceOwnerUid),
        (prev = []) => {
          const filtered = prev.filter((item) => item.id !== saved.id);
          return [...filtered, saved].sort((a, b) =>
            a.friendlyName.localeCompare(b.friendlyName),
          );
        },
      );
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.paymentSources(spaceOwnerUid),
      });
    },
  });
}

export function useUpsertMerchantAlias() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (alias: MerchantAlias) =>
      repositories.expenses.upsertMerchantAlias(spaceOwnerUid, alias),
    networkMode: 'offlineFirst',
    onSuccess: (saved) => {
      queryClient.setQueryData<MerchantAlias[]>(
        expenseQueryKeys.aliases(spaceOwnerUid),
        (prev = []) => {
          const filtered = prev.filter((item) => item.normalizedAlias !== saved.normalizedAlias);
          return [...filtered, saved].sort(
            (a, b) => b.usageCount - a.usageCount || a.alias.localeCompare(b.alias),
          );
        },
      );
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.aliases(spaceOwnerUid),
      });
    },
  });
}

export function useRemoveMerchantAlias() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (normalizedAlias: string) =>
      repositories.expenses.removeMerchantAlias(
        spaceOwnerUid,
        normalizedAlias,
        new Date().toISOString(),
      ),
    networkMode: 'offlineFirst',
    onSuccess: (_data, normalizedAlias) => {
      queryClient.setQueryData<MerchantAlias[]>(
        expenseQueryKeys.aliases(spaceOwnerUid),
        (prev = []) => prev.filter((item) => item.normalizedAlias !== normalizedAlias),
      );
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.aliases(spaceOwnerUid),
      });
    },
  });
}

export function useSaveBudgetConfig() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (config: BudgetConfig) =>
      repositories.expenses.saveBudgetConfig(spaceOwnerUid, config),
    networkMode: 'offlineFirst',
    onSuccess: (saved) => {
      queryClient.setQueryData(expenseQueryKeys.budgets(spaceOwnerUid), saved);
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.budgets(spaceOwnerUid),
      });
    },
  });
}
