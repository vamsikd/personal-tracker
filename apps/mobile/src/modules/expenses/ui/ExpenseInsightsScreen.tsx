import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CreditCard,
  Landmark,
  LayoutDashboard,
  PieChart,
  PiggyBank,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, RefreshControl, ScrollView, View } from 'react-native';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import { useResetOnTabPress } from '@/components/shell';
import {
  Badge,
  FloatingActionButton,
  TabBar,
  TabContent,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { generateId } from '@/core/utils';

import {
  type AllocationBucket,
  type AllocationBucketReportItem,
  type AllocationEntry,
  bucketIncludesInvestments,
  buildMonthRange,
  buildMonthWindow,
  buildTrailingMonthWindows,
  computeAccountLedgers,
  computeAllocationReport,
  computeMonthDeltaPct,
  computeMonthlySummary,
  computeMonthlyTrends,
  computeMonthReconciliation,
  computePendingReceivablesAsOfPaise,
  EXPENSE_SCHEMA_VERSION,
  formatLocalDateIso,
  getAllocationBucketCategoryIds,
  type MonthlyBalanceSnapshot,
  type MonthRange,
  ONE_TIME_CATEGORY_ID,
  shiftMonthWindow,
} from '../domain';
import {
  useAllocationBuckets,
  useAllocationEntries,
  useBudgetConfig,
  useCloseMonthCarryForward,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  useMonthlySnapshot,
  useMonthlySnapshots,
  usePaymentSources,
  useRemoveAllocationEntry,
  useRemoveAllocationTransfer,
  useSaveAllocationTransfer,
  useSaveMonthlySnapshot,
  useUpsertAllocationBucket,
  useUpsertAllocationEntry,
} from '../hooks';

import { AccountsLedgerTab } from './AccountsLedgerTab';
import { AllocationsTab } from './AllocationsTab';
import {
  AllocationTransferSheet,
  type AllocationTransferSheetMode,
} from './AllocationTransferSheet';
import { CloseMonthCarryForwardSheet } from './CloseMonthCarryForwardSheet';
import { InsightsOverviewTab } from './InsightsOverviewTab';
import { ManageAllocationBucketsSheet } from './ManageAllocationBucketsSheet';
import { MonthRangeSwitcher, MonthSwitcher } from './MonthSwitcher';
import { OpeningBalancesSheet } from './OpeningBalancesSheet';
import { SpendBySourceTab } from './SpendBySourceTab';

type InsightsTab = 'overview' | 'accounts' | 'allocations' | 'spend';
const TAB_ORDER: readonly InsightsTab[] = ['overview', 'accounts', 'allocations', 'spend'];

function parseInitialInsightsTab(raw: string | string[] | undefined): InsightsTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'accounts' || val === 'allocations' || val === 'spend') {
    return val;
  }
  return 'overview';
}

export function ExpenseInsightsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    tab?: string;
    accountId?: string;
    bucketId?: string;
    ts?: string;
  }>();
  const { palette } = useTheme();
  const { userUid, canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [spendRange, setSpendRange] = useState<MonthRange>(() => buildMonthRange(currentMonth));
  const paramTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const paramAccountId = Array.isArray(params.accountId) ? params.accountId[0] : params.accountId;
  const paramBucketId = Array.isArray(params.bucketId) ? params.bucketId[0] : params.bucketId;
  const paramTs = Array.isArray(params.ts) ? params.ts[0] : params.ts;
  const paramTabKey = paramTab
    ? `${paramTab}:${paramAccountId ?? ''}:${paramBucketId ?? ''}:${paramTs ?? ''}`
    : undefined;
  const [activeTab, setActiveTab] = useState<InsightsTab>(() => parseInitialInsightsTab(paramTab));
  const [lastParamTabKey, setLastParamTabKey] = useState<string | undefined>(paramTabKey);
  const [selectedLedgerAccountId, setSelectedLedgerAccountId] = useState<string | null>(() =>
    parseInitialInsightsTab(paramTab) === 'accounts' ? (paramAccountId ?? null) : null,
  );
  const [selectedSpendSourceId, setSelectedSpendSourceId] = useState<string | null>(null);
  const [openingSheetOpen, setOpeningSheetOpen] = useState(false);
  const [openingFocusSourceId, setOpeningFocusSourceId] = useState<string | null>(null);
  const [selectedAllocationBucketId, setSelectedAllocationBucketId] = useState<string | null>(() =>
    parseInitialInsightsTab(paramTab) === 'allocations' ? (paramBucketId ?? null) : null,
  );
  const [manageEditBucket, setManageEditBucket] = useState<AllocationBucket | null>(null);
  const [manageBucketsOpen, setManageBucketsOpen] = useState(false);
  const [manageBucketsMode, setManageBucketsMode] = useState<'list' | 'create'>('list');
  const [isCreatingStarters, setIsCreatingStarters] = useState(false);
  const [closeSheetOpen, setCloseSheetOpen] = useState(false);
  const [transferSheetOpen, setTransferSheetOpen] = useState(false);
  const [transferSheetState, setTransferSheetState] = useState<{
    mode: AllocationTransferSheetMode;
    fromBucketId: string | null;
    toBucketId: string | null;
    amountPaise: number | null;
    editEntry: AllocationEntry | null;
  }>({
    mode: 'transfer',
    fromBucketId: null,
    toBucketId: null,
    amountPaise: null,
    editEntry: null,
  });
  const [actionError, setActionError] = useState<string | null>(null);

  if (paramTab && paramTabKey !== lastParamTabKey) {
    const nextTab = parseInitialInsightsTab(paramTab);
    setLastParamTabKey(paramTabKey);
    setActiveTab(nextTab);
    if (nextTab === 'accounts') {
      setSelectedLedgerAccountId(paramAccountId ?? null);
      setSelectedSpendSourceId(null);
      setSelectedAllocationBucketId(null);
    } else if (nextTab === 'allocations') {
      setSelectedAllocationBucketId(paramBucketId ?? null);
      setSelectedLedgerAccountId(null);
      setSelectedSpendSourceId(null);
    } else {
      setSelectedLedgerAccountId(null);
      setSelectedSpendSourceId(null);
      setSelectedAllocationBucketId(null);
    }
  }

  useResetOnTabPress(() => {
    setActiveTab('overview');
    setSelectedLedgerAccountId(null);
    setSelectedSpendSourceId(null);
    setSelectedAllocationBucketId(null);
  });

  const nextMonth = useMemo(() => shiftMonthWindow(selectedMonth, 1), [selectedMonth]);

  const allExpensesQuery = useExpensesRange();
  const snapshotQuery = useMonthlySnapshot(selectedMonth.monthKey);
  const nextMonthSnapshotQuery = useMonthlySnapshot(nextMonth.monthKey);
  const allSnapshotsQuery = useMonthlySnapshots();
  const bucketsQuery = useAllocationBuckets();
  const allocationEntriesQuery = useAllocationEntries();
  const saveSnapshotMutation = useSaveMonthlySnapshot();
  const closeMonthMutation = useCloseMonthCarryForward();
  const upsertBucketMutation = useUpsertAllocationBucket();
  const saveTransferMutation = useSaveAllocationTransfer();
  const removeTransferMutation = useRemoveAllocationTransfer();
  const upsertEntryMutation = useUpsertAllocationEntry();
  const removeEntryMutation = useRemoveAllocationEntry();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const budgetsQuery = useBudgetConfig();

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories],
  );
  const sourceById = useMemo(
    () => new Map(paymentSources.map((src) => [src.id, src])),
    [paymentSources],
  );

  const currentMonthExpenses = useMemo(
    () =>
      (allExpensesQuery.data ?? []).filter(
        (item) =>
          item.transactionDate >= selectedMonth.startDate &&
          item.transactionDate <= selectedMonth.endDate,
      ),
    [allExpensesQuery.data, selectedMonth.endDate, selectedMonth.startDate],
  );

  const summary = useMemo(
    () =>
      computeMonthlySummary(currentMonthExpenses, budgetsQuery.data ?? null, categories, {
        allTransactions: allExpensesQuery.data ?? [],
        selectedMonthKey: selectedMonth.monthKey,
      }),
    [
      allExpensesQuery.data,
      budgetsQuery.data,
      categories,
      currentMonthExpenses,
      selectedMonth.monthKey,
    ],
  );

  const isSpendSameSingleMonth =
    spendRange.isSingleMonth && spendRange.start.monthKey === selectedMonth.monthKey;

  const spendRangeExpenses = useMemo(
    () =>
      isSpendSameSingleMonth
        ? currentMonthExpenses
        : (allExpensesQuery.data ?? []).filter(
            (item) =>
              item.transactionDate >= spendRange.startDate &&
              item.transactionDate <= spendRange.endDate,
          ),
    [
      allExpensesQuery.data,
      currentMonthExpenses,
      isSpendSameSingleMonth,
      spendRange.endDate,
      spendRange.startDate,
    ],
  );

  const spendRangeBreakdown = useMemo(
    () =>
      isSpendSameSingleMonth
        ? summary.paymentSourceBreakdown
        : computeMonthlySummary(spendRangeExpenses, null, categories).paymentSourceBreakdown,
    [categories, isSpendSameSingleMonth, spendRangeExpenses, summary.paymentSourceBreakdown],
  );

  const ledgers = useMemo(
    () =>
      computeAccountLedgers({
        paymentSources,
        transactions: currentMonthExpenses,
        snapshot: snapshotQuery.data ?? null,
      }),
    [currentMonthExpenses, paymentSources, snapshotQuery.data],
  );

  const pendingReceivablesPaise = useMemo(
    () => computePendingReceivablesAsOfPaise(allExpensesQuery.data ?? [], selectedMonth.endDate),
    [allExpensesQuery.data, selectedMonth.endDate],
  );

  const allocationReport = useMemo(
    () =>
      computeAllocationReport({
        buckets: bucketsQuery.data ?? [],
        transactions: currentMonthExpenses,
        budgetConfig: budgetsQuery.data ?? null,
        snapshot: snapshotQuery.data ?? null,
        categories,
        allocationEntries: allocationEntriesQuery.data ?? [],
        monthKey: selectedMonth.monthKey,
      }),
    [
      allocationEntriesQuery.data,
      bucketsQuery.data,
      budgetsQuery.data,
      categories,
      currentMonthExpenses,
      selectedMonth.monthKey,
      snapshotQuery.data,
    ],
  );

  const reconciliation = useMemo(
    () =>
      computeMonthReconciliation({
        bankAndCashClosingPaise: ledgers.totalBankAndCashClosingPaise,
        creditCardsSignedClosingPaise: ledgers.totalCreditCardClosingPaise,
        pendingReceivablesPaise,
        totalAllocationsClosingPaise: allocationReport.totalWithSavingsClosingPaise,
      }),
    [
      allocationReport.totalWithSavingsClosingPaise,
      ledgers.totalBankAndCashClosingPaise,
      ledgers.totalCreditCardClosingPaise,
      pendingReceivablesPaise,
    ],
  );

  const handleCreateStarterBuckets = async () => {
    setActionError(null);
    setIsCreatingStarters(true);
    try {
      const existingBuckets = bucketsQuery.data ?? [];
      const existingLinkedCats = new Set<string>();
      for (const b of existingBuckets) {
        if (b.deletedAt === null && b.isActive) {
          for (const catId of getAllocationBucketCategoryIds(b)) {
            existingLinkedCats.add(catId);
          }
        }
      }
      const hasStandaloneBuffer = existingBuckets.some(
        (b) =>
          b.deletedAt === null &&
          getAllocationBucketCategoryIds(b).length === 0 &&
          !bucketIncludesInvestments(b),
      );
      const hasInvestment = existingBuckets.some(
        (b) => b.deletedAt === null && bucketIncludesInvestments(b),
      );
      const nowIso = new Date().toISOString();
      let sortOrder = existingBuckets.reduce((max, b) => Math.max(max, b.sortOrder), -1) + 1;

      const toCreate: AllocationBucket[] = [];
      if (!hasStandaloneBuffer) {
        toCreate.push({
          id: `bkt_${generateId().slice(0, 8)}`,
          name: 'Buffer',
          kind: 'standalone',
          linkedCategoryId: null,
          linkedCategoryIds: [],
          includesInvestments: false,
          defaultMonthlyAllocationPaise: null,
          icon: 'wallet',
          colorToken: 'blue',
          isActive: true,
          sortOrder: sortOrder++,
          createdByUid: userUid,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
        });
      }
      if (!hasInvestment) {
        toCreate.push({
          id: `bkt_${generateId().slice(0, 8)}`,
          name: 'Investments',
          kind: 'investment',
          linkedCategoryId: null,
          linkedCategoryIds: [],
          includesInvestments: true,
          defaultMonthlyAllocationPaise: null,
          icon: 'trending-up',
          colorToken: 'emerald',
          isActive: true,
          sortOrder: sortOrder++,
          createdByUid: userUid,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
        });
      }

      const activeExpenseCats = categories.filter(
        (c) => c.deletedAt === null && c.isActive && c.kind === 'expense',
      );
      const budgetedIds = Object.keys(budgetsQuery.data?.categoryLimits ?? {}).filter(
        (catId) => (budgetsQuery.data?.categoryLimits[catId] ?? 0) > 0,
      );
      const candidateCats =
        budgetedIds.length > 0
          ? activeExpenseCats.filter((c) => budgetedIds.includes(c.id)).slice(0, 3)
          : activeExpenseCats.filter(
              (c) => c.id === 'cat_groceries' || c.id === ONE_TIME_CATEGORY_ID,
            );

      for (const cat of candidateCats) {
        if (existingLinkedCats.has(cat.id)) {
          continue;
        }
        toCreate.push({
          id: `bkt_${generateId().slice(0, 8)}`,
          name: cat.name,
          kind: 'category',
          linkedCategoryId: cat.id,
          linkedCategoryIds: [cat.id],
          includesInvestments: false,
          defaultMonthlyAllocationPaise: null,
          icon: cat.icon,
          colorToken: cat.colorToken,
          isActive: true,
          sortOrder: sortOrder++,
          createdByUid: userUid,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
        });
      }

      for (const bucket of toCreate) {
        await upsertBucketMutation.mutateAsync(bucket);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to create starter buckets.');
    } finally {
      setIsCreatingStarters(false);
    }
  };

  const { investmentAllocationsPaise, expenseAndBufferAllocationsPaise } = useMemo(() => {
    let invPaise = 0;
    let otherPaise = 0;
    for (const item of allocationReport.items) {
      if (
        bucketIncludesInvestments(item.bucket) &&
        getAllocationBucketCategoryIds(item.bucket).length === 0
      ) {
        invPaise += item.closingPaise;
      } else {
        otherPaise += item.closingPaise;
      }
    }
    return { investmentAllocationsPaise: invPaise, expenseAndBufferAllocationsPaise: otherPaise };
  }, [allocationReport.items]);

  const trailingWindows = useMemo(
    () => buildTrailingMonthWindows(selectedMonth.year, selectedMonth.month, 6),
    [selectedMonth.month, selectedMonth.year],
  );

  const trendPoints = useMemo(
    () => computeMonthlyTrends(allExpensesQuery.data ?? [], trailingWindows),
    [allExpensesQuery.data, trailingWindows],
  );

  const prevMonthExpenseDeltaPct = useMemo(
    () =>
      computeMonthDeltaPct(
        trendPoints[5]?.expensePaise ?? 0,
        trendPoints[4]?.expensePaise ?? 0,
      ),
    [trendPoints],
  );

  useEffect(() => {
    const canPopLedger = activeTab === 'accounts' && Boolean(selectedLedgerAccountId);
    const canPopSpend = activeTab === 'spend' && Boolean(selectedSpendSourceId);
    const canPopAllocation = activeTab === 'allocations' && Boolean(selectedAllocationBucketId);
    if (!canPopLedger && !canPopSpend && !canPopAllocation) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canPopLedger) {
        setSelectedLedgerAccountId(null);
      } else if (canPopSpend) {
        setSelectedSpendSourceId(null);
      } else if (canPopAllocation) {
        setSelectedAllocationBucketId(null);
      }
      return true;
    });
    return () => sub.remove();
  }, [activeTab, selectedAllocationBucketId, selectedLedgerAccountId, selectedSpendSourceId]);

  if (!canRead) {
    return (
      <View className="flex-1 justify-center bg-background px-4">
        <EmptyState
          icon={<PieChart size={24} color={palette.primary} />}
          title="No access to Insights"
          description="Ask the app administrator to verify your account access."
        />
      </View>
    );
  }

  const isCurrentMonth = selectedMonth.monthKey === currentMonth.monthKey;
  const prefillDateForSelectedMonth = isCurrentMonth
    ? formatLocalDateIso(new Date())
    : selectedMonth.endDate;

  const isLoading =
    allExpensesQuery.isLoading ||
    snapshotQuery.isLoading ||
    bucketsQuery.isLoading ||
    allocationEntriesQuery.isLoading;
  const error =
    allExpensesQuery.error ??
    snapshotQuery.error ??
    bucketsQuery.error ??
    allocationEntriesQuery.error;

  const openNewTransfer = () => {
    setTransferSheetState({
      mode: 'transfer',
      fromBucketId: null,
      toBucketId: null,
      amountPaise: null,
      editEntry: null,
    });
    setTransferSheetOpen(true);
  };

  const openTransferForBucket = (item: AllocationBucketReportItem) => {
    if (item.closingPaise < 0) {
      const bufferCandidate =
        allocationReport.items.find(
          (i) => i.bucket.kind === 'standalone' && i.bucket.isActive && i.bucket.id !== item.bucket.id,
        ) ??
        allocationReport.items.find(
          (i) => i.bucket.id !== item.bucket.id && i.closingPaise > 0,
        ) ??
        null;
      setTransferSheetState({
        mode: 'transfer',
        fromBucketId: bufferCandidate?.bucket.id ?? null,
        toBucketId: item.bucket.id,
        amountPaise: Math.abs(item.closingPaise),
        editEntry: null,
      });
    } else {
      setTransferSheetState({
        mode: 'transfer',
        fromBucketId: item.bucket.id,
        toBucketId: null,
        amountPaise: null,
        editEntry: null,
      });
    }
    setTransferSheetOpen(true);
  };

  const openEditLedgerEntry = (entry: AllocationEntry) => {
    setTransferSheetState({
      mode:
        entry.entryKind === 'transfer_out' || entry.entryKind === 'transfer_in'
          ? 'transfer'
          : 'adjustment',
      fromBucketId: null,
      toBucketId: null,
      amountPaise: null,
      editEntry: entry,
    });
    setTransferSheetOpen(true);
  };

  const clearDrilldowns = () => {
    setSelectedLedgerAccountId(null);
    setSelectedSpendSourceId(null);
    setSelectedAllocationBucketId(null);
  };

  const isMonthClosed = Boolean(snapshotQuery.data?.closedAt);

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center justify-between gap-2 border-b border-border bg-card px-4 py-1">
        {activeTab === 'spend' ? (
          <MonthRangeSwitcher
            value={spendRange}
            currentMonth={currentMonth}
            onChange={(next) => {
              setSpendRange(next);
              setSelectedSpendSourceId(null);
            }}
          />
        ) : (
          <>
            <MonthSwitcher
              value={selectedMonth}
              onChange={(next) => {
                if (isSpendSameSingleMonth) {
                  setSpendRange(buildMonthRange(next));
                }
                setSelectedMonth(next);
                clearDrilldowns();
              }}
              isCurrentMonth={isCurrentMonth}
              onResetCurrent={() => {
                if (isSpendSameSingleMonth) {
                  setSpendRange(buildMonthRange(currentMonth));
                }
                setSelectedMonth(currentMonth);
                clearDrilldowns();
              }}
            />
            {isMonthClosed ? <Badge label="Closed" variant="success" /> : null}
          </>
        )}
      </View>

      <TabBar
        accessibilityLabel="Insights sections"
        value={activeTab}
        scrollable
        onChange={(nextTab) => {
          setActiveTab(nextTab);
          if (nextTab !== 'accounts') {
            setSelectedLedgerAccountId(null);
          }
          if (nextTab !== 'spend') {
            setSelectedSpendSourceId(null);
          }
          if (nextTab !== 'allocations') {
            setSelectedAllocationBucketId(null);
          }
        }}
        options={[
          { value: 'overview', label: 'Overview', Icon: LayoutDashboard },
          { value: 'accounts', label: 'Accounts', Icon: Landmark },
          { value: 'allocations', label: 'Allocations', Icon: PiggyBank },
          { value: 'spend', label: 'Spend', Icon: CreditCard },
        ]}
      />

      <ScrollView
        contentContainerClassName={
          canWrite && activeTab === 'allocations' && !selectedAllocationBucketId
            ? 'gap-3 px-4 pb-24 pt-3'
            : 'gap-3 px-4 pb-10 pt-3'
        }
        refreshControl={
          <RefreshControl
            refreshing={
              allExpensesQuery.isRefetching ||
              snapshotQuery.isRefetching ||
              bucketsQuery.isRefetching ||
              allocationEntriesQuery.isRefetching ||
              allSnapshotsQuery.isRefetching
            }
            onRefresh={() => {
              void allExpensesQuery.refetch();
              void snapshotQuery.refetch();
              void allSnapshotsQuery.refetch();
              void bucketsQuery.refetch();
              void allocationEntriesQuery.refetch();
              void budgetsQuery.refetch();
            }}
            tintColor={palette.primary}
          />
        }
      >
        {actionError ? <ErrorBanner message={actionError} /> : null}
        {error ? (
          <ErrorBanner
            message={error instanceof Error ? error.message : 'Unable to load analytics.'}
            onRetry={() => {
              void allExpensesQuery.refetch();
              void snapshotQuery.refetch();
              void allSnapshotsQuery.refetch();
              void bucketsQuery.refetch();
              void allocationEntriesQuery.refetch();
            }}
          />
        ) : null}

        {isLoading ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : (
          <TabContent activeIndex={TAB_ORDER.indexOf(activeTab)}>
            {activeTab === 'overview' ? (
              <InsightsOverviewTab
                selectedMonth={selectedMonth}
                summary={summary}
                ledgers={ledgers}
                allocationReport={allocationReport}
                reconciliation={reconciliation}
                trendPoints={trendPoints}
                prevMonthExpenseDeltaPct={prevMonthExpenseDeltaPct}
                investmentAllocationsPaise={investmentAllocationsPaise}
                expenseAndBufferAllocationsPaise={expenseAndBufferAllocationsPaise}
                canWrite={canWrite}
                isMonthClosed={isMonthClosed}
                nextMonthShortLabel={nextMonth.shortLabel}
                onOpenAccounts={() => {
                  setActiveTab('accounts');
                  setSelectedLedgerAccountId(null);
                  setSelectedSpendSourceId(null);
                }}
                onSelectLedgerAccount={(sourceId) => {
                  setActiveTab('accounts');
                  setSelectedLedgerAccountId(sourceId);
                  setSelectedSpendSourceId(null);
                }}
                onOpenAllocations={() => {
                  setActiveTab('allocations');
                  setSelectedAllocationBucketId(null);
                }}
                onOpenReceivables={() => router.push('/expenses/receivables')}
                onOpenBudgets={() => router.push('/expenses/budgets')}
                onSelectTransaction={(id) =>
                  router.push({ pathname: '/expenses/entry', params: { id } })
                }
                onOpenCloseMonth={() => setCloseSheetOpen(true)}
              />
            ) : activeTab === 'accounts' ? (
              <TabContent activeIndex={selectedLedgerAccountId ? 1 : 0}>
                <AccountsLedgerTab
                  selectedMonth={selectedMonth}
                  ledgers={ledgers}
                  categoryById={categoryById}
                  canWrite={canWrite}
                  selectedLedgerAccountId={selectedLedgerAccountId}
                  onSelectLedgerAccount={setSelectedLedgerAccountId}
                  onOpenOpeningBalances={(focusSourceId) => {
                    setOpeningFocusSourceId(focusSourceId ?? null);
                    setOpeningSheetOpen(true);
                  }}
                  onAddMissingTransaction={(sourceId) => {
                    router.push({
                      pathname: '/expenses/entry',
                      params: {
                        prefillSourceId: sourceId,
                        prefillDate: prefillDateForSelectedMonth,
                      },
                    });
                  }}
                  onSelectTransaction={(id) =>
                    router.push({ pathname: '/expenses/entry', params: { id } })
                  }
                  isMonthClosed={isMonthClosed}
                  nextMonthShortLabel={nextMonth.shortLabel}
                  onOpenCloseMonth={() => setCloseSheetOpen(true)}
                />
              </TabContent>
            ) : activeTab === 'spend' ? (
              <TabContent activeIndex={selectedSpendSourceId ? 1 : 0}>
                <SpendBySourceTab
                  periodLabel={spendRange.label}
                  spendBreakdown={spendRangeBreakdown}
                  monthExpenses={spendRangeExpenses}
                  categoryById={categoryById}
                  sourceById={sourceById}
                  selectedSpendSourceId={selectedSpendSourceId}
                  onSelectSpendSource={setSelectedSpendSourceId}
                  onSelectTransaction={(id) =>
                    router.push({ pathname: '/expenses/entry', params: { id } })
                  }
                />
              </TabContent>
            ) : (
              <TabContent activeIndex={selectedAllocationBucketId ? 1 : 0}>
                <AllocationsTab
                  selectedMonth={selectedMonth}
                  allocationReport={allocationReport}
                  reconciliation={reconciliation}
                  allAllocationEntries={allocationEntriesQuery.data ?? []}
                  allSnapshots={allSnapshotsQuery.data ?? []}
                  monthExpenses={currentMonthExpenses}
                  categoryById={categoryById}
                  canWrite={canWrite}
                  isCreatingStarters={isCreatingStarters}
                  selectedAllocationBucketId={selectedAllocationBucketId}
                  onSelectAllocationBucket={setSelectedAllocationBucketId}
                  onEditBucket={(bucket) => {
                    setManageEditBucket(bucket);
                    setManageBucketsMode('list');
                    setManageBucketsOpen(true);
                  }}
                  onOpenTransfer={openNewTransfer}
                  onTransferForBucket={openTransferForBucket}
                  onEditLedgerEntry={openEditLedgerEntry}
                  onAddMissingForBucket={(bucket) => {
                    const linkedCatIds = getAllocationBucketCategoryIds(bucket);
                    if (linkedCatIds.length > 0) {
                      router.push({
                        pathname: '/expenses/entry',
                        params: {
                          prefillType: 'expense',
                          prefillCategoryId: linkedCatIds[0],
                          prefillDate: prefillDateForSelectedMonth,
                        },
                      });
                    } else if (bucketIncludesInvestments(bucket)) {
                      const firstInvCat = categories.find(
                        (c) => c.deletedAt === null && c.isActive && c.kind === 'investment',
                      );
                      router.push({
                        pathname: '/expenses/entry',
                        params: {
                          prefillType: 'investment',
                          prefillCategoryId: firstInvCat?.id ?? 'cat_inv_mutual_funds',
                          prefillDate: prefillDateForSelectedMonth,
                        },
                      });
                    }
                  }}
                  onSelectTransaction={(id) =>
                    router.push({ pathname: '/expenses/entry', params: { id } })
                  }
                  onOpenManageBuckets={(initialMode) => {
                    setManageEditBucket(null);
                    setManageBucketsMode(initialMode);
                    setManageBucketsOpen(true);
                  }}
                  onCreateStarterBuckets={() => void handleCreateStarterBuckets()}
                  isMonthClosed={isMonthClosed}
                  nextMonthShortLabel={nextMonth.shortLabel}
                  onOpenCloseMonth={() => setCloseSheetOpen(true)}
                />
              </TabContent>
            )}
          </TabContent>
        )}
      </ScrollView>

      {canWrite && activeTab === 'allocations' && !selectedAllocationBucketId ? (
        <FloatingActionButton
          accessibilityLabel="New allocation bucket"
          onPress={() => {
            setManageEditBucket(null);
            setManageBucketsMode('create');
            setManageBucketsOpen(true);
          }}
        />
      ) : null}

      {canWrite ? (
        <>
          <OpeningBalancesSheet
            visible={openingSheetOpen}
            monthLabel={selectedMonth.fullLabel}
            monthKey={selectedMonth.monthKey}
            accounts={ledgers.allAccounts}
            existingSnapshot={snapshotQuery.data ?? null}
            focusSourceId={openingFocusSourceId}
            userUid={userUid}
            isSaving={saveSnapshotMutation.isPending}
            onSave={async (nextSnapshot) => {
              await saveSnapshotMutation.mutateAsync(nextSnapshot);
            }}
            onClose={() => {
              setOpeningSheetOpen(false);
              setOpeningFocusSourceId(null);
            }}
          />

          <ManageAllocationBucketsSheet
            visible={manageBucketsOpen}
            initialMode={manageBucketsMode}
            initialEditBucket={manageEditBucket}
            monthLabel={selectedMonth.fullLabel}
            buckets={bucketsQuery.data ?? []}
            categories={categories}
            existingSnapshot={snapshotQuery.data ?? null}
            budgetConfig={budgetsQuery.data ?? null}
            userUid={userUid}
            isSaving={upsertBucketMutation.isPending || saveSnapshotMutation.isPending}
            onSaveBucket={async (bucket, openingBalancePaise) => {
              await upsertBucketMutation.mutateAsync(bucket);
              if (openingBalancePaise !== undefined) {
                const existingSnapshot = snapshotQuery.data ?? null;
                const hadKey =
                  existingSnapshot != null &&
                  Object.prototype.hasOwnProperty.call(
                    existingSnapshot.allocationOpeningsPaise,
                    bucket.id,
                  );
                const hadOverrideKey =
                  existingSnapshot != null &&
                  Object.prototype.hasOwnProperty.call(
                    existingSnapshot.allocationContributionOverridesPaise,
                    bucket.id,
                  );
                const currentOpening = existingSnapshot?.allocationOpeningsPaise[bucket.id] ?? 0;
                const openingChanged =
                  openingBalancePaise !== currentOpening || (openingBalancePaise === 0 && hadKey);
                if (openingChanged || hadOverrideKey) {
                  const nextOpenings: Record<string, number> = {
                    ...(existingSnapshot?.allocationOpeningsPaise ?? {}),
                  };
                  if (openingBalancePaise === 0) {
                    delete nextOpenings[bucket.id];
                  } else {
                    nextOpenings[bucket.id] = openingBalancePaise;
                  }
                  const nextOverrides: Record<string, number> = {
                    ...(existingSnapshot?.allocationContributionOverridesPaise ?? {}),
                  };
                  if (hadOverrideKey) {
                    delete nextOverrides[bucket.id];
                  }
                  const nowIso = new Date().toISOString();
                  const nextSnapshot: MonthlyBalanceSnapshot = {
                    id: selectedMonth.monthKey,
                    monthKey: selectedMonth.monthKey,
                    createdByUid: existingSnapshot?.createdByUid ?? userUid,
                    createdAt: existingSnapshot?.createdAt ?? nowIso,
                    updatedAt: nowIso,
                    deletedAt: null,
                    schemaVersion: existingSnapshot?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
                    accountOpeningsPaise: { ...(existingSnapshot?.accountOpeningsPaise ?? {}) },
                    allocationOpeningsPaise: nextOpenings,
                    allocationContributionOverridesPaise: nextOverrides,
                    allocationAdjustmentsPaise: {
                      ...(existingSnapshot?.allocationAdjustmentsPaise ?? {}),
                    },
                    closedAt: existingSnapshot?.closedAt ?? null,
                    closedByUid: existingSnapshot?.closedByUid ?? null,
                  };
                  await saveSnapshotMutation.mutateAsync(nextSnapshot);
                }
              }
            }}
            onClose={() => {
              setManageBucketsOpen(false);
              setManageEditBucket(null);
            }}
          />

          <CloseMonthCarryForwardSheet
            visible={closeSheetOpen}
            currentMonth={selectedMonth}
            nextMonth={nextMonth}
            ledgers={ledgers}
            allocationReport={allocationReport}
            reconciliation={reconciliation}
            existingCurrentSnapshot={snapshotQuery.data ?? null}
            existingNextSnapshot={nextMonthSnapshotQuery.data ?? null}
            existingMonthEntries={(allocationEntriesQuery.data ?? []).filter(
              (entry) => entry.monthKey === selectedMonth.monthKey,
            )}
            userUid={userUid}
            isSaving={closeMonthMutation.isPending}
            onConfirmClose={async ({
              currentSnapshot,
              nextSnapshot,
              upsertEntries,
              obsoleteEntryIds,
            }) => {
              await closeMonthMutation.mutateAsync({
                currentMonthSnapshot: currentSnapshot,
                nextMonthSnapshot: nextSnapshot,
                upsertEntries,
                obsoleteEntryIds,
              });
            }}
            onClose={() => setCloseSheetOpen(false)}
          />

          <AllocationTransferSheet
            visible={transferSheetOpen}
            selectedMonth={selectedMonth}
            isCurrentMonth={isCurrentMonth}
            items={allocationReport.items}
            allEntries={allocationEntriesQuery.data ?? []}
            userUid={userUid}
            isSaving={
              saveTransferMutation.isPending ||
              removeTransferMutation.isPending ||
              upsertEntryMutation.isPending ||
              removeEntryMutation.isPending
            }
            initialMode={transferSheetState.mode}
            initialFromBucketId={transferSheetState.fromBucketId}
            initialToBucketId={transferSheetState.toBucketId}
            initialAmountPaise={transferSheetState.amountPaise}
            initialEditEntry={transferSheetState.editEntry}
            onSaveTransfer={async (outEntry, inEntry) => {
              await saveTransferMutation.mutateAsync({ outEntry, inEntry });
            }}
            onDeleteTransfer={async (outId, inId) => {
              await removeTransferMutation.mutateAsync({ outId, inId });
            }}
            onSaveAdjustment={async (entry) => {
              await upsertEntryMutation.mutateAsync(entry);
            }}
            onDeleteAdjustment={async (id) => {
              await removeEntryMutation.mutateAsync(id);
            }}
            onClose={() => setTransferSheetOpen(false)}
          />
        </>
      ) : null}
    </View>
  );
}
