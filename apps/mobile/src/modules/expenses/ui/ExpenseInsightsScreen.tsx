import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Landmark,
  Layers,
  PieChart,
  PiggyBank,
  TrendingUp,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import { useResetOnTabPress } from '@/components/shell';
import {
  AmountText,
  Badge,
  FloatingActionButton,
  SectionCard,
  Separator,
  TabBar,
  TabContent,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise, generateId } from '@/core/utils';

import {
  type AllocationBucket,
  bucketIncludesInvestments,
  buildMonthWindow,
  compareExpensesByRecency,
  computeAccountLedgers,
  computeAllocationReport,
  computeCategoryRolloverReport,
  computeMonthlySummary,
  computeMonthReconciliation,
  computePendingReceivablesAsOfPaise,
  EXPENSE_SCHEMA_VERSION,
  formatLocalDateIso,
  getAllocationBucketCategoryIds,
  isOneTimeCategory,
  type MonthlyBalanceSnapshot,
  ONE_TIME_CATEGORY_ID,
  shiftMonthWindow,
} from '../domain';
import {
  useAllocationBuckets,
  useBudgetConfig,
  useCloseMonthCarryForward,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  useMonthlySnapshot,
  usePaymentSources,
  useSaveMonthlySnapshot,
  useUpsertAllocationBucket,
} from '../hooks';

import { AccountsLedgerTab, type AccountsTabMode } from './AccountsLedgerTab';
import { AllocationsTab } from './AllocationsTab';
import { CategoryBadge, getBudgetStatusColor, getCategorySwatch } from './categoryVisuals';
import { CloseMonthCarryForwardSheet } from './CloseMonthCarryForwardSheet';
import { ManageAllocationBucketsSheet } from './ManageAllocationBucketsSheet';
import { MonthSwitcher } from './MonthSwitcher';
import { OpeningBalancesSheet } from './OpeningBalancesSheet';
import { BreakdownDrilldownView, RolloverListRow } from './SpendBreakdownRow';

type InsightsTab = 'accounts' | 'categories' | 'allocations';
const TAB_ORDER: readonly InsightsTab[] = ['accounts', 'categories', 'allocations'];

type CategoryDrilldown =
  | { kind: 'regular'; categoryId: string }
  | { kind: 'investments'; categoryId?: string | null }
  | { kind: 'one_time'; subcategory?: string | null }
  | null;

function resolveInitialCategoryDrilldown(categoryId: string | undefined): CategoryDrilldown {
  if (!categoryId) {
    return null;
  }
  if (categoryId === 'investments') {
    return { kind: 'investments', categoryId: null };
  }
  return categoryId === ONE_TIME_CATEGORY_ID
    ? { kind: 'one_time', subcategory: null }
    : { kind: 'regular', categoryId };
}

function formatTxnCount(count: number): string {
  return `${count} ${count === 1 ? 'txn' : 'txns'}`;
}

function formatSignedNetPaise(paise: number | null): { text: string; toneClass: string } {
  if (paise === null) {
    return { text: 'NA', toneClass: 'text-muted-foreground' };
  }
  const isNegative = paise < 0;
  const signPrefix = isNegative ? '−' : '+';
  return {
    text: `${signPrefix}${formatPaise(Math.abs(paise), { round: true })}`,
    toneClass: isNegative ? 'text-destructive' : 'text-success',
  };
}

function parseInitialInsightsTab(raw: string | string[] | undefined): InsightsTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'categories' || val === 'allocations') {
    return val;
  }
  return 'accounts';
}

export function ExpenseInsightsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; categoryId?: string; ts?: string }>();
  const { palette, resolvedTheme } = useTheme();
  const { userUid, canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const paramTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const paramCategoryId = Array.isArray(params.categoryId)
    ? params.categoryId[0]
    : params.categoryId;
  const paramTs = Array.isArray(params.ts) ? params.ts[0] : params.ts;
  const paramTabKey = paramTab ? `${paramTab}:${paramCategoryId ?? ''}:${paramTs ?? ''}` : undefined;
  const [activeTab, setActiveTab] = useState<InsightsTab>(() => parseInitialInsightsTab(paramTab));
  const [lastParamTabKey, setLastParamTabKey] = useState<string | undefined>(paramTabKey);
  const [categoryDrilldown, setCategoryDrilldown] = useState<CategoryDrilldown>(() =>
    resolveInitialCategoryDrilldown(paramCategoryId),
  );
  const [accountsMode, setAccountsMode] = useState<AccountsTabMode>('ledger');
  const [selectedLedgerAccountId, setSelectedLedgerAccountId] = useState<string | null>(null);
  const [selectedSpendSourceId, setSelectedSpendSourceId] = useState<string | null>(null);
  const [openingSheetOpen, setOpeningSheetOpen] = useState(false);
  const [openingFocusSourceId, setOpeningFocusSourceId] = useState<string | null>(null);
  const [selectedAllocationBucketId, setSelectedAllocationBucketId] = useState<string | null>(null);
  const [manageEditBucket, setManageEditBucket] = useState<AllocationBucket | null>(null);
  const [manageBucketsOpen, setManageBucketsOpen] = useState(false);
  const [manageBucketsMode, setManageBucketsMode] = useState<'list' | 'create'>('list');
  const [isCreatingStarters, setIsCreatingStarters] = useState(false);
  const [closeSheetOpen, setCloseSheetOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (paramTab && paramTabKey !== lastParamTabKey) {
    setLastParamTabKey(paramTabKey);
    setActiveTab(parseInitialInsightsTab(paramTab));
    setCategoryDrilldown(resolveInitialCategoryDrilldown(paramCategoryId));
    setSelectedLedgerAccountId(null);
    setSelectedSpendSourceId(null);
    setSelectedAllocationBucketId(null);
  }

  useResetOnTabPress(() => {
    setActiveTab('accounts');
    setCategoryDrilldown(null);
    setSelectedLedgerAccountId(null);
    setSelectedSpendSourceId(null);
    setSelectedAllocationBucketId(null);
  });

  const nextMonth = useMemo(() => shiftMonthWindow(selectedMonth, 1), [selectedMonth]);

  const allExpensesQuery = useExpensesRange();
  const snapshotQuery = useMonthlySnapshot(selectedMonth.monthKey);
  const nextMonthSnapshotQuery = useMonthlySnapshot(nextMonth.monthKey);
  const bucketsQuery = useAllocationBuckets();
  const saveSnapshotMutation = useSaveMonthlySnapshot();
  const closeMonthMutation = useCloseMonthCarryForward();
  const upsertBucketMutation = useUpsertAllocationBucket();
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
    () => computeMonthlySummary(currentMonthExpenses, budgetsQuery.data ?? null, categories),
    [budgetsQuery.data, categories, currentMonthExpenses],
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
      }),
    [bucketsQuery.data, budgetsQuery.data, categories, currentMonthExpenses, snapshotQuery.data],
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

  const rollover = useMemo(
    () =>
      computeCategoryRolloverReport(currentMonthExpenses, budgetsQuery.data ?? null, categories),
    [budgetsQuery.data, categories, currentMonthExpenses],
  );

  const selectedRegularItem = useMemo(
    () =>
      categoryDrilldown?.kind === 'regular'
        ? (rollover.regularItems.find((item) => item.categoryId === categoryDrilldown.categoryId) ??
          null)
        : null,
    [categoryDrilldown, rollover.regularItems],
  );

  const selectedRegularTransactions = useMemo(() => {
    if (categoryDrilldown?.kind !== 'regular') {
      return [];
    }
    return currentMonthExpenses
      .filter(
        (item) =>
          (item.type === 'expense' || (item.type === 'refund' && !item.linkedTransactionId)) &&
          item.categoryId === categoryDrilldown.categoryId,
      )
      .sort(compareExpensesByRecency);
  }, [categoryDrilldown, currentMonthExpenses]);

  const selectedInvestmentTransactions = useMemo(() => {
    if (categoryDrilldown?.kind !== 'investments') {
      return [];
    }
    const filterCatId = categoryDrilldown.categoryId ?? null;
    return currentMonthExpenses
      .filter(
        (item) =>
          item.type === 'investment' && (!filterCatId || item.categoryId === filterCatId),
      )
      .sort(compareExpensesByRecency);
  }, [categoryDrilldown, currentMonthExpenses]);

  const selectedOneTimeTransactions = useMemo(() => {
    if (categoryDrilldown?.kind !== 'one_time') {
      return [];
    }
    const filterSub = categoryDrilldown.subcategory ?? null;
    return currentMonthExpenses
      .filter((item) => {
        if (
          !(item.type === 'expense' || (item.type === 'refund' && !item.linkedTransactionId)) ||
          !isOneTimeCategory(item.categoryId)
        ) {
          return false;
        }
        if (!filterSub) {
          return true;
        }
        return (item.subcategory?.trim() || 'Uncategorized') === filterSub;
      })
      .sort(compareExpensesByRecency);
  }, [categoryDrilldown, currentMonthExpenses]);

  useEffect(() => {
    const canPopLedger =
      activeTab === 'accounts' && accountsMode === 'ledger' && Boolean(selectedLedgerAccountId);
    const canPopSpend =
      activeTab === 'accounts' && accountsMode === 'spend_only' && Boolean(selectedSpendSourceId);
    const canPopCategory = activeTab === 'categories' && Boolean(categoryDrilldown);
    const canPopAllocation = activeTab === 'allocations' && Boolean(selectedAllocationBucketId);
    if (!canPopLedger && !canPopSpend && !canPopCategory && !canPopAllocation) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canPopLedger) {
        setSelectedLedgerAccountId(null);
      } else if (canPopSpend) {
        setSelectedSpendSourceId(null);
      } else if (canPopCategory) {
        setCategoryDrilldown(null);
      } else if (canPopAllocation) {
        setSelectedAllocationBucketId(null);
      }
      return true;
    });
    return () => sub.remove();
  }, [
    activeTab,
    accountsMode,
    categoryDrilldown,
    selectedAllocationBucketId,
    selectedLedgerAccountId,
    selectedSpendSourceId,
  ]);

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
    allExpensesQuery.isLoading || snapshotQuery.isLoading || bucketsQuery.isLoading;
  const error =
    allExpensesQuery.error ?? snapshotQuery.error ?? bucketsQuery.error;

  const clearDrilldowns = () => {
    setCategoryDrilldown(null);
    setSelectedLedgerAccountId(null);
    setSelectedSpendSourceId(null);
    setSelectedAllocationBucketId(null);
  };

  const isMonthClosed = Boolean(snapshotQuery.data?.closedAt);

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5">
        <MonthSwitcher
          value={selectedMonth}
          onChange={(next) => {
            setSelectedMonth(next);
            clearDrilldowns();
          }}
          isCurrentMonth={isCurrentMonth}
          onResetCurrent={() => {
            setSelectedMonth(currentMonth);
            clearDrilldowns();
          }}
        />
        {isMonthClosed ? <Badge label="Closed" variant="success" /> : null}
      </View>

      <TabBar
        accessibilityLabel="Insights sections"
        value={activeTab}
        onChange={(nextTab) => {
          setActiveTab(nextTab);
          if (nextTab !== 'categories') {
            setCategoryDrilldown(null);
          }
          if (nextTab !== 'accounts') {
            setSelectedLedgerAccountId(null);
            setSelectedSpendSourceId(null);
          }
          if (nextTab !== 'allocations') {
            setSelectedAllocationBucketId(null);
          }
        }}
        options={[
          { value: 'accounts', label: 'Accounts', Icon: Landmark },
          { value: 'categories', label: 'Categories', Icon: Layers },
          { value: 'allocations', label: 'Allocations', Icon: PiggyBank },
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
              bucketsQuery.isRefetching
            }
            onRefresh={() => {
              void allExpensesQuery.refetch();
              void snapshotQuery.refetch();
              void bucketsQuery.refetch();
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
              void bucketsQuery.refetch();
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
            {activeTab === 'accounts' ? (
              <TabContent
                activeIndex={
                  (accountsMode === 'ledger' && Boolean(selectedLedgerAccountId)) ||
                  (accountsMode === 'spend_only' && Boolean(selectedSpendSourceId))
                    ? 1
                    : 0
                }
              >
                <AccountsLedgerTab
                  selectedMonth={selectedMonth}
                  ledgers={ledgers}
                  spendBreakdown={summary.paymentSourceBreakdown}
                  monthExpenses={currentMonthExpenses}
                  categoryById={categoryById}
                  sourceById={sourceById}
                  canWrite={canWrite}
                  mode={accountsMode}
                  onModeChange={setAccountsMode}
                  selectedLedgerAccountId={selectedLedgerAccountId}
                  onSelectLedgerAccount={setSelectedLedgerAccountId}
                  selectedSpendSourceId={selectedSpendSourceId}
                  onSelectSpendSource={setSelectedSpendSourceId}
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
            ) : activeTab === 'categories' ? (
              <TabContent
                activeIndex={
                  (categoryDrilldown?.kind === 'regular' && selectedRegularItem) ||
                  categoryDrilldown?.kind === 'investments' ||
                  categoryDrilldown?.kind === 'one_time'
                    ? 1
                    : 0
                }
              >
                {categoryDrilldown?.kind === 'regular' && selectedRegularItem ? (
                  <BreakdownDrilldownView
                    backLabel="All Categories"
                    onBack={() => setCategoryDrilldown(null)}
                    summary={(() => {
                      const swatch = getCategorySwatch(
                        selectedRegularItem.colorToken,
                        resolvedTheme,
                      );
                      const isBudgeted = selectedRegularItem.budgetPaise !== null;
                      const barColor = isBudgeted
                        ? getBudgetStatusColor(selectedRegularItem.status, palette)
                        : swatch.fg;
                      return (
                        <RolloverListRow
                          icon={
                            <CategoryBadge
                              icon={selectedRegularItem.icon}
                              colorToken={selectedRegularItem.colorToken}
                              size="sm"
                            />
                          }
                          title={selectedRegularItem.categoryName}
                          subtitle={
                            isBudgeted
                              ? `${formatTxnCount(selectedRegularItem.transactionCount)} · Budget ${formatPaise(selectedRegularItem.budgetPaise ?? 0, { round: true })}`
                              : `${formatTxnCount(selectedRegularItem.transactionCount)} · Unbudgeted`
                          }
                          actualPaise={selectedRegularItem.actualPaise}
                          netBalancePaise={selectedRegularItem.netBalancePaise}
                          netFallbackLabel="Unbudgeted"
                          progressPct={
                            isBudgeted
                              ? (selectedRegularItem.utilizationPct ?? 0)
                              : selectedRegularItem.sharePct
                          }
                          barColor={barColor}
                        />
                      );
                    })()}
                    transactions={selectedRegularTransactions}
                    categoryById={categoryById}
                    emptyTransactionsMessage={`No ${selectedRegularItem.categoryName} spend in ${selectedMonth.fullLabel}.`}
                    onSelectTransaction={(id) =>
                      router.push({ pathname: '/expenses/entry', params: { id } })
                    }
                  />
                ) : categoryDrilldown?.kind === 'investments' ? (
                  <BreakdownDrilldownView
                    backLabel="All Categories"
                    onBack={() => setCategoryDrilldown(null)}
                    summary={
                      <View className="gap-2.5">
                        <RolloverListRow
                          icon={
                            <CategoryBadge
                              icon="trending-up"
                              colorToken="emerald"
                              size="sm"
                            />
                          }
                          title="Investments"
                          subtitle={[
                            formatTxnCount(rollover.investments.transactionCount),
                            rollover.investments.budgetPaise !== null
                              ? `Budget ${formatPaise(rollover.investments.budgetPaise, { round: true })}`
                              : 'Budget NA',
                            ...(rollover.investments.receivedPaise > 0
                              ? [
                                  `Sent ${formatPaise(rollover.investments.sentPaise, { round: true })} · Recv ${formatPaise(rollover.investments.receivedPaise, { round: true })}`,
                                ]
                              : []),
                          ].join(' · ')}
                          actualPaise={rollover.investments.actualPaise}
                          netBalancePaise={rollover.investments.netBalancePaise}
                          netToneMode="neutral"
                          progressPct={
                            rollover.investments.budgetPaise !== null
                              ? (rollover.investments.utilizationPct ?? 0)
                              : null
                          }
                          barColor={palette.primary}
                        />
                        <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
                          <View className="flex-1 items-center gap-0.5">
                            <Text variant="caption" numberOfLines={1}>Sent</Text>
                            <AmountText
                              paise={rollover.investments.sentPaise}
                              round
                              size="sm"
                              sign="none"
                            />
                          </View>
                          <View className="mx-2 h-7 w-px bg-border" />
                          <View className="flex-1 items-center gap-0.5">
                            <Text variant="caption" numberOfLines={1}>Received</Text>
                            <AmountText
                              paise={rollover.investments.receivedPaise}
                              round
                              size="sm"
                              sign="none"
                              tone={rollover.investments.receivedPaise > 0 ? 'income' : 'muted'}
                            />
                          </View>
                          <View className="mx-2 h-7 w-px bg-border" />
                          <View className="flex-1 items-center gap-0.5">
                            <Text variant="caption" numberOfLines={1}>Net</Text>
                            <AmountText
                              paise={rollover.investments.actualPaise}
                              round
                              size="sm"
                              sign="auto"
                              tone={rollover.investments.actualPaise < 0 ? 'income' : 'default'}
                            />
                          </View>
                        </View>
                      </View>
                    }
                    middleContent={
                      rollover.investments.categories.length > 0 ? (
                        <SectionCard
                          title="By Category"
                          icon={<TrendingUp size={16} color={palette.primary} />}
                          count={rollover.investments.categories.length}
                          rightSlot={
                            categoryDrilldown.categoryId ? (
                              <Pressable
                                accessibilityRole="button"
                                onPress={() =>
                                  setCategoryDrilldown({ kind: 'investments', categoryId: null })
                                }
                                className="py-1 active:opacity-75"
                              >
                                <Text variant="caption" className="font-medium text-primary">
                                  Show All
                                </Text>
                              </Pressable>
                            ) : undefined
                          }
                          compact
                        >
                          <View className="gap-2.5 pt-1">
                            {rollover.investments.categories.map((invCat, idx) => {
                              const swatch = getCategorySwatch(invCat.colorToken, resolvedTheme);
                              const isSelected = categoryDrilldown.categoryId === invCat.categoryId;
                              return (
                                <React.Fragment key={invCat.categoryId}>
                                  {idx > 0 ? <Separator /> : null}
                                  <RolloverListRow
                                    icon={
                                      <CategoryBadge
                                        icon={invCat.icon}
                                        colorToken={invCat.colorToken}
                                        size="sm"
                                      />
                                    }
                                    title={invCat.categoryName}
                                    subtitle={
                                      invCat.receivedPaise > 0
                                        ? `${formatTxnCount(invCat.transactionCount)} · Sent ${formatPaise(invCat.sentPaise, { round: true })} · Recv ${formatPaise(invCat.receivedPaise, { round: true })}`
                                        : `${formatTxnCount(invCat.transactionCount)} · ${invCat.sharePct}% of investments`
                                    }
                                    actualPaise={invCat.actualPaise}
                                    netFallbackLabel={isSelected ? 'Filtered' : ''}
                                    progressPct={invCat.sharePct}
                                    barColor={isSelected ? palette.primary : swatch.fg}
                                    onPress={() =>
                                      setCategoryDrilldown({
                                        kind: 'investments',
                                        categoryId: isSelected ? null : invCat.categoryId,
                                      })
                                    }
                                  />
                                </React.Fragment>
                              );
                            })}
                          </View>
                        </SectionCard>
                      ) : undefined
                    }
                    transactions={selectedInvestmentTransactions}
                    categoryById={categoryById}
                    emptyTransactionsMessage={`No investments recorded in ${selectedMonth.fullLabel}.`}
                    onSelectTransaction={(id) =>
                      router.push({ pathname: '/expenses/entry', params: { id } })
                    }
                  />
                ) : categoryDrilldown?.kind === 'one_time' ? (
                  <BreakdownDrilldownView
                    backLabel="All Categories"
                    onBack={() => setCategoryDrilldown(null)}
                    summary={
                      <RolloverListRow
                        icon={<CategoryBadge icon="sparkles" colorToken="violet" size="sm" />}
                        title="One-Time"
                        subtitle={`${formatTxnCount(rollover.oneTime.transactionCount)} · Budget NA`}
                        actualPaise={rollover.oneTime.actualPaise}
                        netBalancePaise={null}
                        progressPct={null}
                      />
                    }
                    middleContent={
                      rollover.oneTime.subcategories.length > 0 ? (
                        <SectionCard
                          title="By Subcategory"
                          icon={<Layers size={16} color={palette.primary} />}
                          count={rollover.oneTime.subcategories.length}
                          rightSlot={
                            categoryDrilldown.subcategory ? (
                              <Pressable
                                accessibilityRole="button"
                                onPress={() =>
                                  setCategoryDrilldown({ kind: 'one_time', subcategory: null })
                                }
                                className="py-1 active:opacity-75"
                              >
                                <Text variant="caption" className="font-medium text-primary">
                                  Show All
                                </Text>
                              </Pressable>
                            ) : undefined
                          }
                          compact
                        >
                          <View className="gap-2.5 pt-1">
                            {rollover.oneTime.subcategories.map((sub, idx) => {
                              const isSelected = categoryDrilldown.subcategory === sub.subcategory;
                              return (
                                <React.Fragment key={sub.subcategory}>
                                  {idx > 0 ? <Separator /> : null}
                                  <RolloverListRow
                                    icon={
                                      <CategoryBadge icon="sparkles" colorToken="violet" size="sm" />
                                    }
                                    title={sub.subcategory}
                                    subtitle={`${formatTxnCount(sub.transactionCount)} · ${sub.sharePct}% of One-Time`}
                                    actualPaise={sub.actualPaise}
                                    netFallbackLabel={isSelected ? 'Filtered' : ''}
                                    progressPct={sub.sharePct}
                                    barColor={palette.primary}
                                    onPress={() =>
                                      setCategoryDrilldown({
                                        kind: 'one_time',
                                        subcategory: isSelected ? null : sub.subcategory,
                                      })
                                    }
                                  />
                                </React.Fragment>
                              );
                            })}
                          </View>
                        </SectionCard>
                      ) : undefined
                    }
                    transactions={selectedOneTimeTransactions}
                    categoryById={categoryById}
                    emptyTransactionsMessage={`No One-Time spend recorded in ${selectedMonth.fullLabel}.`}
                    onSelectTransaction={(id) =>
                      router.push({ pathname: '/expenses/entry', params: { id } })
                    }
                  />
                ) : (
                  <View className="gap-3">
                    <SectionCard
                      title="Regular"
                      icon={<Layers size={16} color={palette.primary} />}
                      count={rollover.regularItems.length}
                      compact
                    >
                      {(() => {
                        const netFormatted = formatSignedNetPaise(
                          rollover.regularSummary.netBalancePaise,
                        );
                        return (
                          <View className="gap-3 pt-1">
                            <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
                              <View className="flex-1 items-center gap-0.5">
                                <Text variant="caption">Budget</Text>
                                {rollover.regularSummary.totalBudgetPaise !== null ? (
                                  <AmountText
                                    paise={rollover.regularSummary.totalBudgetPaise}
                                    round
                                    size="sm"
                                    sign="none"
                                  />
                                ) : (
                                  <Text variant="caption" className="text-[13px] font-semibold">
                                    NA
                                  </Text>
                                )}
                              </View>
                              <View className="mx-2 h-7 w-px bg-border" />
                              <View className="flex-1 items-center gap-0.5">
                                <Text variant="caption">Actual</Text>
                                <AmountText
                                  paise={rollover.regularSummary.totalActualPaise}
                                  round
                                  size="sm"
                                  sign="none"
                                />
                              </View>
                              <View className="mx-2 h-7 w-px bg-border" />
                              <View className="flex-1 items-center gap-0.5">
                                <Text variant="caption">Net Balance</Text>
                                <Text
                                  tabular
                                  numberOfLines={1}
                                  className={`text-[13px] font-semibold leading-5 ${netFormatted.toneClass}`}
                                >
                                  {netFormatted.text}
                                </Text>
                              </View>
                            </View>

                            {rollover.regularItems.length === 0 ? (
                              <EmptyState
                                icon={<Layers size={20} color={palette.primary} />}
                                title="No Regular category spend yet"
                                description={`Add expenses or set category budgets to inspect rollover balances for ${selectedMonth.fullLabel}.`}
                              />
                            ) : (
                              <View className="gap-3">
                                {rollover.regularItems.map((item, idx) => {
                                  const isBudgeted = item.budgetPaise !== null;
                                  const swatch = getCategorySwatch(item.colorToken, resolvedTheme);
                                  const barColor = isBudgeted
                                    ? getBudgetStatusColor(item.status, palette)
                                    : swatch.fg;

                                  return (
                                    <React.Fragment key={item.categoryId}>
                                      {idx > 0 ? <Separator /> : null}
                                      <RolloverListRow
                                        icon={
                                          <CategoryBadge
                                            icon={item.icon}
                                            colorToken={item.colorToken}
                                            size="sm"
                                          />
                                        }
                                        title={item.categoryName}
                                        subtitle={
                                          isBudgeted
                                            ? `${formatTxnCount(item.transactionCount)} · Budget ${formatPaise(item.budgetPaise ?? 0, { round: true })}`
                                            : `${formatTxnCount(item.transactionCount)} · Unbudgeted`
                                        }
                                        actualPaise={item.actualPaise}
                                        netBalancePaise={item.netBalancePaise}
                                        netFallbackLabel="Unbudgeted"
                                        progressPct={
                                          isBudgeted ? (item.utilizationPct ?? 0) : item.sharePct
                                        }
                                        barColor={barColor}
                                        onPress={() =>
                                          setCategoryDrilldown({
                                            kind: 'regular',
                                            categoryId: item.categoryId,
                                          })
                                        }
                                      />
                                    </React.Fragment>
                                  );
                                })}
                              </View>
                            )}
                          </View>
                        );
                      })()}
                    </SectionCard>

                    <SectionCard
                      title="Investments & One-Time"
                      icon={<PieChart size={16} color={palette.primary} />}
                      compact
                    >
                      <View className="gap-3 pt-1">
                        <RolloverListRow
                          icon={
                            <CategoryBadge
                              icon="trending-up"
                              colorToken="emerald"
                              size="sm"
                            />
                          }
                          title="Investments"
                          subtitle={[
                            formatTxnCount(rollover.investments.transactionCount),
                            rollover.investments.budgetPaise !== null
                              ? `Budget ${formatPaise(rollover.investments.budgetPaise, { round: true })}`
                              : 'Budget NA',
                            ...(rollover.investments.receivedPaise > 0
                              ? [
                                  `Sent ${formatPaise(rollover.investments.sentPaise, { round: true })} · Recv ${formatPaise(rollover.investments.receivedPaise, { round: true })}`,
                                ]
                              : []),
                          ].join(' · ')}
                          actualPaise={rollover.investments.actualPaise}
                          netBalancePaise={rollover.investments.netBalancePaise}
                          netToneMode="neutral"
                          progressPct={
                            rollover.investments.budgetPaise !== null
                              ? (rollover.investments.utilizationPct ?? 0)
                              : null
                          }
                          barColor={palette.primary}
                          onPress={() =>
                            setCategoryDrilldown({ kind: 'investments', categoryId: null })
                          }
                        />

                        <Separator />

                        <RolloverListRow
                          icon={<CategoryBadge icon="sparkles" colorToken="violet" size="sm" />}
                          title="One-Time"
                          subtitle={`${formatTxnCount(rollover.oneTime.transactionCount)} · Budget NA`}
                          actualPaise={rollover.oneTime.actualPaise}
                          netBalancePaise={null}
                          progressPct={null}
                          onPress={() =>
                            setCategoryDrilldown({ kind: 'one_time', subcategory: null })
                          }
                        />
                      </View>
                    </SectionCard>
                  </View>
                )}
              </TabContent>
            ) : (
              <TabContent activeIndex={selectedAllocationBucketId ? 1 : 0}>
                <AllocationsTab
                  selectedMonth={selectedMonth}
                  allocationReport={allocationReport}
                  reconciliation={reconciliation}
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
            userUid={userUid}
            isSaving={closeMonthMutation.isPending}
            onConfirmClose={async (currentMonthSnapshot, nextMonthSnapshot) => {
              await closeMonthMutation.mutateAsync({
                currentMonthSnapshot,
                nextMonthSnapshot,
              });
            }}
            onClose={() => setCloseSheetOpen(false)}
          />
        </>
      ) : null}
    </View>
  );
}
