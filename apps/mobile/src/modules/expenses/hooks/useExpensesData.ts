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
  type AllocationBucket,
  type AllocationEntry,
  type BudgetConfig,
  buildMonthWindow,
  computeMonthlySummary,
  type Expense,
  type ExpenseCategory,
  type MerchantAlias,
  mergeWithBuiltInPaymentSources,
  mergeWithDefaultCategories,
  MONTH_KEY_REGEX,
  type MonthlyBalanceSnapshot,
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

export function useAllocationBuckets() {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.allocationBuckets(spaceOwnerUid),
    queryFn: () => repositories.expenses.listAllocationBuckets(spaceOwnerUid),
    enabled: canRead,
    networkMode: 'offlineFirst',
  });
}

export function useAllocationEntries() {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.allocationEntries(spaceOwnerUid),
    queryFn: () => repositories.expenses.listAllocationEntries(spaceOwnerUid),
    enabled: canRead,
    networkMode: 'offlineFirst',
  });
}

export function useMonthlySnapshot(monthKey: string) {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.monthlySnapshot(spaceOwnerUid, monthKey),
    queryFn: () => repositories.expenses.getMonthlySnapshot(spaceOwnerUid, monthKey),
    enabled: canRead && MONTH_KEY_REGEX.test(monthKey),
    networkMode: 'offlineFirst',
  });
}

export function useMonthlySnapshots() {
  const { spaceOwnerUid, canRead } = useExpenseSpace();

  return useQuery({
    queryKey: expenseQueryKeys.monthlySnapshots(spaceOwnerUid),
    queryFn: () => repositories.expenses.listMonthlySnapshots(spaceOwnerUid),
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

function upsertSortedAllocationBuckets(
  prev: AllocationBucket[] | undefined,
  item: AllocationBucket,
): AllocationBucket[] {
  const filtered = (prev ?? []).filter((b) => b.id !== item.id);
  return [...filtered, item].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

function upsertSortedMonthlySnapshots(
  prev: MonthlyBalanceSnapshot[] | undefined,
  items: readonly MonthlyBalanceSnapshot[],
): MonthlyBalanceSnapshot[] {
  const byMonth = new Map((prev ?? []).map((s) => [s.monthKey, s]));
  for (const item of items) {
    byMonth.set(item.monthKey, item);
  }
  return Array.from(byMonth.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}

export function useUpsertAllocationBucket() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (bucket: AllocationBucket) =>
      repositories.expenses.upsertAllocationBucket(spaceOwnerUid, bucket),
    networkMode: 'offlineFirst',
    onMutate: async (bucket) => {
      const key = expenseQueryKeys.allocationBuckets(spaceOwnerUid);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<AllocationBucket[]>(key);
      queryClient.setQueryData<AllocationBucket[]>(key, (prev) =>
        upsertSortedAllocationBuckets(prev, bucket),
      );
      return { previous };
    },
    onError: (_error, _bucket, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.allocationBuckets(spaceOwnerUid),
          context.previous,
        );
      }
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<AllocationBucket[]>(
        expenseQueryKeys.allocationBuckets(spaceOwnerUid),
        (prev) => upsertSortedAllocationBuckets(prev, saved),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.allocationBuckets(spaceOwnerUid),
      });
    },
  });
}

export function useSaveMonthlySnapshot() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (snapshot: MonthlyBalanceSnapshot) =>
      repositories.expenses.saveMonthlySnapshot(spaceOwnerUid, snapshot),
    networkMode: 'offlineFirst',
    onMutate: async (snapshot) => {
      const listKey = expenseQueryKeys.monthlySnapshots(spaceOwnerUid);
      const itemKey = expenseQueryKeys.monthlySnapshot(spaceOwnerUid, snapshot.monthKey);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey }),
        queryClient.cancelQueries({ queryKey: itemKey }),
      ]);
      const previousList = queryClient.getQueryData<MonthlyBalanceSnapshot[]>(listKey);
      const previousItem = queryClient.getQueryData<MonthlyBalanceSnapshot | null>(itemKey);
      queryClient.setQueryData<MonthlyBalanceSnapshot | null>(itemKey, snapshot);
      queryClient.setQueryData<MonthlyBalanceSnapshot[]>(listKey, (prev) =>
        upsertSortedMonthlySnapshots(prev, [snapshot]),
      );
      return { previousList, previousItem, monthKey: snapshot.monthKey };
    },
    onError: (_error, _snapshot, context) => {
      if (!context) {
        return;
      }
      queryClient.setQueryData(
        expenseQueryKeys.monthlySnapshot(spaceOwnerUid, context.monthKey),
        context.previousItem,
      );
      if (context.previousList !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.monthlySnapshots(spaceOwnerUid),
          context.previousList,
        );
      }
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<MonthlyBalanceSnapshot | null>(
        expenseQueryKeys.monthlySnapshot(spaceOwnerUid, saved.monthKey),
        saved,
      );
      queryClient.setQueryData<MonthlyBalanceSnapshot[]>(
        expenseQueryKeys.monthlySnapshots(spaceOwnerUid),
        (prev) => upsertSortedMonthlySnapshots(prev, [saved]),
      );
    },
    onSettled: (_data, _error, snapshot) => {
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.monthlySnapshot(spaceOwnerUid, snapshot.monthKey),
      });
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.monthlySnapshots(spaceOwnerUid),
      });
    },
  });
}

function sortAllocationEntriesDesc(items: AllocationEntry[]): AllocationEntry[] {
  return [...items].sort((a, b) => {
    const byDate = b.entryDate.localeCompare(a.entryDate);
    if (byDate !== 0) {
      return byDate;
    }
    const byCreated = b.createdAt.localeCompare(a.createdAt);
    if (byCreated !== 0) {
      return byCreated;
    }
    return b.id.localeCompare(a.id);
  });
}

function upsertSortedAllocationEntries(
  prev: AllocationEntry[] | undefined,
  items: readonly AllocationEntry[],
): AllocationEntry[] {
  const byId = new Map((prev ?? []).map((entry) => [entry.id, entry]));
  for (const item of items) {
    if (item.deletedAt !== null) {
      byId.delete(item.id);
    } else {
      byId.set(item.id, item);
    }
  }
  return sortAllocationEntriesDesc(Array.from(byId.values()));
}

function removeAllocationEntryIds(
  prev: AllocationEntry[] | undefined,
  ids: readonly string[],
): AllocationEntry[] {
  if (!prev || ids.length === 0) {
    return prev ?? [];
  }
  const removeSet = new Set(ids);
  return prev.filter((entry) => !removeSet.has(entry.id));
}

export interface SaveAllocationTransferInput {
  outEntry: AllocationEntry;
  inEntry: AllocationEntry;
}

export interface RemoveAllocationTransferInput {
  outId: string;
  inId: string;
  updatedAt?: string;
}

export function useSaveAllocationTransfer() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: ({ outEntry, inEntry }: SaveAllocationTransferInput) =>
      repositories.expenses.saveAllocationTransferPair(spaceOwnerUid, outEntry, inEntry),
    networkMode: 'offlineFirst',
    onMutate: async ({ outEntry, inEntry }) => {
      const key = expenseQueryKeys.allocationEntries(spaceOwnerUid);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<AllocationEntry[]>(key);
      queryClient.setQueryData<AllocationEntry[]>(key, (prev) =>
        upsertSortedAllocationEntries(prev, [outEntry, inEntry]),
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.allocationEntries(spaceOwnerUid),
          context.previous,
        );
      }
    },
    onSuccess: ({ out, in: inLeg }) => {
      queryClient.setQueryData<AllocationEntry[]>(
        expenseQueryKeys.allocationEntries(spaceOwnerUid),
        (prev) => upsertSortedAllocationEntries(prev, [out, inLeg]),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.allocationEntries(spaceOwnerUid),
      });
    },
  });
}

export function useRemoveAllocationTransfer() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: ({ outId, inId, updatedAt }: RemoveAllocationTransferInput) =>
      repositories.expenses.removeAllocationTransferPair(
        spaceOwnerUid,
        outId,
        inId,
        updatedAt ?? new Date().toISOString(),
      ),
    networkMode: 'offlineFirst',
    onMutate: async ({ outId, inId }) => {
      const key = expenseQueryKeys.allocationEntries(spaceOwnerUid);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<AllocationEntry[]>(key);
      queryClient.setQueryData<AllocationEntry[]>(key, (prev) =>
        removeAllocationEntryIds(prev, [outId, inId]),
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.allocationEntries(spaceOwnerUid),
          context.previous,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.allocationEntries(spaceOwnerUid),
      });
    },
  });
}

export function useUpsertAllocationEntry() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (entry: AllocationEntry) =>
      repositories.expenses.upsertAllocationEntry(spaceOwnerUid, entry),
    networkMode: 'offlineFirst',
    onMutate: async (entry) => {
      const key = expenseQueryKeys.allocationEntries(spaceOwnerUid);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<AllocationEntry[]>(key);
      queryClient.setQueryData<AllocationEntry[]>(key, (prev) =>
        upsertSortedAllocationEntries(prev, [entry]),
      );
      return { previous };
    },
    onError: (_error, _entry, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.allocationEntries(spaceOwnerUid),
          context.previous,
        );
      }
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<AllocationEntry[]>(
        expenseQueryKeys.allocationEntries(spaceOwnerUid),
        (prev) => upsertSortedAllocationEntries(prev, [saved]),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.allocationEntries(spaceOwnerUid),
      });
    },
  });
}

export function useRemoveAllocationEntry() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: (id: string) =>
      repositories.expenses.removeAllocationEntry(spaceOwnerUid, id, new Date().toISOString()),
    networkMode: 'offlineFirst',
    onMutate: async (id) => {
      const key = expenseQueryKeys.allocationEntries(spaceOwnerUid);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<AllocationEntry[]>(key);
      queryClient.setQueryData<AllocationEntry[]>(key, (prev) =>
        removeAllocationEntryIds(prev, [id]),
      );
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.allocationEntries(spaceOwnerUid),
          context.previous,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.allocationEntries(spaceOwnerUid),
      });
    },
  });
}

export interface CloseMonthCarryForwardInput {
  currentMonthSnapshot: MonthlyBalanceSnapshot;
  nextMonthSnapshot: MonthlyBalanceSnapshot;
  upsertEntries?: readonly AllocationEntry[];
  obsoleteEntryIds?: readonly string[];
}

export function useCloseMonthCarryForward() {
  const queryClient = useQueryClient();
  const { spaceOwnerUid } = useExpenseSpace();

  return useMutation({
    mutationFn: ({
      currentMonthSnapshot,
      nextMonthSnapshot,
      upsertEntries,
      obsoleteEntryIds,
    }: CloseMonthCarryForwardInput) =>
      repositories.expenses.closeMonthAndCarryForward(
        spaceOwnerUid,
        currentMonthSnapshot,
        nextMonthSnapshot,
        upsertEntries || obsoleteEntryIds ? { upsertEntries, obsoleteEntryIds } : undefined,
      ),
    networkMode: 'offlineFirst',
    onMutate: async ({
      currentMonthSnapshot,
      nextMonthSnapshot,
      upsertEntries,
      obsoleteEntryIds,
    }) => {
      const listKey = expenseQueryKeys.monthlySnapshots(spaceOwnerUid);
      const currentKey = expenseQueryKeys.monthlySnapshot(
        spaceOwnerUid,
        currentMonthSnapshot.monthKey,
      );
      const nextKey = expenseQueryKeys.monthlySnapshot(spaceOwnerUid, nextMonthSnapshot.monthKey);
      const entriesKey = expenseQueryKeys.allocationEntries(spaceOwnerUid);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey }),
        queryClient.cancelQueries({ queryKey: currentKey }),
        queryClient.cancelQueries({ queryKey: nextKey }),
        queryClient.cancelQueries({ queryKey: entriesKey }),
      ]);
      const previousList = queryClient.getQueryData<MonthlyBalanceSnapshot[]>(listKey);
      const previousCurrent = queryClient.getQueryData<MonthlyBalanceSnapshot | null>(currentKey);
      const previousNext = queryClient.getQueryData<MonthlyBalanceSnapshot | null>(nextKey);
      const previousEntries = queryClient.getQueryData<AllocationEntry[]>(entriesKey);
      queryClient.setQueryData<MonthlyBalanceSnapshot | null>(currentKey, currentMonthSnapshot);
      queryClient.setQueryData<MonthlyBalanceSnapshot | null>(nextKey, nextMonthSnapshot);
      queryClient.setQueryData<MonthlyBalanceSnapshot[]>(listKey, (prev) =>
        upsertSortedMonthlySnapshots(prev, [currentMonthSnapshot, nextMonthSnapshot]),
      );
      if (upsertEntries?.length || obsoleteEntryIds?.length) {
        queryClient.setQueryData<AllocationEntry[]>(entriesKey, (prev) => {
          const withoutObsolete = removeAllocationEntryIds(prev, obsoleteEntryIds ?? []);
          return upsertSortedAllocationEntries(withoutObsolete, upsertEntries ?? []);
        });
      }
      return {
        previousList,
        previousCurrent,
        previousNext,
        previousEntries,
        currentMonthKey: currentMonthSnapshot.monthKey,
        nextMonthKey: nextMonthSnapshot.monthKey,
      };
    },
    onError: (_error, _input, context) => {
      if (!context) {
        return;
      }
      queryClient.setQueryData(
        expenseQueryKeys.monthlySnapshot(spaceOwnerUid, context.currentMonthKey),
        context.previousCurrent,
      );
      queryClient.setQueryData(
        expenseQueryKeys.monthlySnapshot(spaceOwnerUid, context.nextMonthKey),
        context.previousNext,
      );
      if (context.previousList !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.monthlySnapshots(spaceOwnerUid),
          context.previousList,
        );
      }
      if (context.previousEntries !== undefined) {
        queryClient.setQueryData(
          expenseQueryKeys.allocationEntries(spaceOwnerUid),
          context.previousEntries,
        );
      }
    },
    onSuccess: ({ current, next }) => {
      queryClient.setQueryData<MonthlyBalanceSnapshot | null>(
        expenseQueryKeys.monthlySnapshot(spaceOwnerUid, current.monthKey),
        current,
      );
      queryClient.setQueryData<MonthlyBalanceSnapshot | null>(
        expenseQueryKeys.monthlySnapshot(spaceOwnerUid, next.monthKey),
        next,
      );
      queryClient.setQueryData<MonthlyBalanceSnapshot[]>(
        expenseQueryKeys.monthlySnapshots(spaceOwnerUid),
        (prev) => upsertSortedMonthlySnapshots(prev, [current, next]),
      );
    },
    onSettled: (_data, _error, { currentMonthSnapshot, nextMonthSnapshot }) => {
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.monthlySnapshot(spaceOwnerUid, currentMonthSnapshot.monthKey),
      });
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.monthlySnapshot(spaceOwnerUid, nextMonthSnapshot.monthKey),
      });
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.monthlySnapshots(spaceOwnerUid),
      });
      void queryClient.invalidateQueries({
        queryKey: expenseQueryKeys.allocationEntries(spaceOwnerUid),
      });
    },
  });
}
