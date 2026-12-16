import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Layers,
  PieChart,
  PiggyBank,
  Store,
  TrendingUp,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import { useResetOnTabPress } from '@/components/shell';
import {
  AmountText,
  Card,
  SectionCard,
  Separator,
  TabBar,
  TabContent,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import {
  buildMonthWindow,
  buildTrailingMonthWindows,
  compareExpensesByRecency,
  computeCategoryRolloverReport,
  computeMonthDeltaPct,
  computeMonthlySummary,
  computeMonthlyTrends,
  isOneTimeCategory,
  ONE_TIME_CATEGORY_ID,
  shiftMonthWindow,
} from '../domain';
import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  usePaymentSources,
} from '../hooks';

import { BankBadge } from './BankBadge';
import { CategoryDonutChart } from './CategoryDonutChart';
import { CategoryBadge, getBudgetStatusColor, getCategorySwatch } from './categoryVisuals';
import { MonthSwitcher } from './MonthSwitcher';
import {
  BreakdownDrilldownView,
  BreakdownListRow,
  BreakdownSummaryRow,
  RolloverListRow,
} from './SpendBreakdownRow';

type InsightsTab = 'overview' | 'categories' | 'trends';
const TAB_ORDER: readonly InsightsTab[] = ['overview', 'categories', 'trends'];

type CategoryDrilldown =
  | { kind: 'regular'; categoryId: string }
  | { kind: 'investments'; categoryId?: string | null }
  | { kind: 'one_time'; subcategory?: string | null }
  | null;

function resolveInitialCategoryDrilldown(categoryId: string | undefined): CategoryDrilldown {
  if (!categoryId) {
    return null;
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
    text: `${signPrefix}${formatPaise(Math.abs(paise), { round: true, spaced: true })}`,
    toneClass: isNegative ? 'text-destructive' : 'text-success',
  };
}

function parseInitialInsightsTab(raw: string | string[] | undefined): InsightsTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'categories' || val === 'trends') {
    return val;
  }
  return 'overview';
}

export function ExpenseInsightsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; categoryId?: string; ts?: string }>();
  const { palette, resolvedTheme } = useTheme();
  const { canRead, canWrite } = useExpenseSpace();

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
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);

  if (paramTab && paramTabKey !== lastParamTabKey) {
    setLastParamTabKey(paramTabKey);
    setActiveTab(parseInitialInsightsTab(paramTab));
    setCategoryDrilldown(resolveInitialCategoryDrilldown(paramCategoryId));
    setSelectedSourceId(null);
  }

  useResetOnTabPress(() => {
    setActiveTab('overview');
    setCategoryDrilldown(null);
    setSelectedSourceId(null);
  });

  const trailingWindows = useMemo(
    () => buildTrailingMonthWindows(selectedMonth.year, selectedMonth.month, 5),
    [selectedMonth.month, selectedMonth.year],
  );
  const previousMonth = useMemo(() => shiftMonthWindow(selectedMonth, -1), [selectedMonth]);

  const rangeStart = trailingWindows[0]?.startDate ?? selectedMonth.startDate;
  const rangeEnd = selectedMonth.endDate;

  const rangeQuery = useExpensesRange(rangeStart, rangeEnd);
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
      (rangeQuery.data ?? []).filter(
        (item) =>
          item.transactionDate >= selectedMonth.startDate &&
          item.transactionDate <= selectedMonth.endDate,
      ),
    [rangeQuery.data, selectedMonth.endDate, selectedMonth.startDate],
  );

  const previousMonthExpenses = useMemo(
    () =>
      (rangeQuery.data ?? []).filter(
        (item) =>
          item.transactionDate >= previousMonth.startDate &&
          item.transactionDate <= previousMonth.endDate,
      ),
    [previousMonth.endDate, previousMonth.startDate, rangeQuery.data],
  );

  const summary = useMemo(
    () => computeMonthlySummary(currentMonthExpenses, budgetsQuery.data ?? null, categories),
    [budgetsQuery.data, categories, currentMonthExpenses],
  );

  const prevSummary = useMemo(
    () => computeMonthlySummary(previousMonthExpenses, null, categories),
    [categories, previousMonthExpenses],
  );

  const deltaPct = useMemo(
    () => computeMonthDeltaPct(summary.netExpensePaise, prevSummary.netExpensePaise),
    [prevSummary.netExpensePaise, summary.netExpensePaise],
  );

  const trends = useMemo(
    () => computeMonthlyTrends(rangeQuery.data ?? [], trailingWindows),
    [rangeQuery.data, trailingWindows],
  );

  const maxTrendExpense = useMemo(
    () => Math.max(1, ...trends.map((t) => t.expensePaise)),
    [trends],
  );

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

  const selectedSourceSummary = useMemo(
    () =>
      selectedSourceId
        ? (summary.paymentSourceBreakdown.find((s) => s.paymentSourceId === selectedSourceId) ??
          null)
        : null,
    [selectedSourceId, summary.paymentSourceBreakdown],
  );

  const totalSourceOutflowPaise = useMemo(
    () => summary.paymentSourceBreakdown.reduce((sum, src) => sum + src.amountPaise, 0),
    [summary.paymentSourceBreakdown],
  );

  const selectedSourceTransactions = useMemo(
    () =>
      selectedSourceId
        ? currentMonthExpenses
            .filter(
              (item) =>
                (item.type === 'expense' ||
                  (item.type === 'advance' && item.advanceDirection === 'given')) &&
                (item.paymentSourceId ?? 'src_other') === selectedSourceId,
            )
            .sort(compareExpensesByRecency)
        : [],
    [currentMonthExpenses, selectedSourceId],
  );

  useEffect(() => {
    const canPopCategory = activeTab === 'categories' && Boolean(categoryDrilldown);
    const canPopSource = activeTab === 'trends' && Boolean(selectedSourceId);
    if (!canPopCategory && !canPopSource) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canPopCategory) {
        setCategoryDrilldown(null);
      } else if (canPopSource) {
        setSelectedSourceId(null);
      }
      return true;
    });
    return () => sub.remove();
  }, [activeTab, categoryDrilldown, selectedSourceId]);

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

  return (
    <View className="flex-1 bg-background">
      <View className="border-b border-border bg-card px-4 py-2.5">
        <MonthSwitcher
          value={selectedMonth}
          onChange={(nextMonth) => {
            setSelectedMonth(nextMonth);
            setCategoryDrilldown(null);
            setSelectedSourceId(null);
          }}
          isCurrentMonth={isCurrentMonth}
          onResetCurrent={() => {
            setSelectedMonth(currentMonth);
            setCategoryDrilldown(null);
            setSelectedSourceId(null);
          }}
        />
      </View>

      <TabBar
        accessibilityLabel="Insights sections"
        value={activeTab}
        onChange={(nextTab) => {
          setActiveTab(nextTab);
          if (nextTab !== 'categories') {
            setCategoryDrilldown(null);
          }
          if (nextTab !== 'trends') {
            setSelectedSourceId(null);
          }
        }}
        options={[
          { value: 'overview', label: 'Overview', Icon: PieChart },
          { value: 'categories', label: 'Categories', Icon: Layers },
          { value: 'trends', label: 'Trends', Icon: TrendingUp },
        ]}
      />

      <ScrollView
        contentContainerClassName="gap-3 px-4 pb-10 pt-3"
        refreshControl={
          <RefreshControl
            refreshing={rangeQuery.isRefetching}
            onRefresh={() => {
              void rangeQuery.refetch();
              void budgetsQuery.refetch();
            }}
            tintColor={palette.primary}
          />
        }
      >
        {rangeQuery.error ? (
          <ErrorBanner
            message={
              rangeQuery.error instanceof Error
                ? rangeQuery.error.message
                : 'Unable to load analytics.'
            }
            onRetry={() => void rangeQuery.refetch()}
          />
        ) : null}

        {rangeQuery.isLoading ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : (
          <TabContent activeIndex={TAB_ORDER.indexOf(activeTab)}>
            {activeTab === 'overview' ? (
              <View className="gap-3">
                <View className="flex-row gap-2.5">
                  <Card className="flex-1 justify-between gap-2">
                    <Text variant="caption">Total Spent</Text>
                    <AmountText paise={summary.netExpensePaise} round size="hero" sign="none" />
                    {deltaPct !== null ? (
                      <View className="flex-row items-center gap-1">
                        {deltaPct <= 0 ? (
                          <ArrowDownRight size={14} color={palette.success} />
                        ) : (
                          <ArrowUpRight size={14} color={palette.destructive} />
                        )}
                        <Text
                          variant="caption"
                          tabular
                          className={`font-medium ${
                            deltaPct <= 0 ? 'text-success' : 'text-destructive'
                          }`}
                        >
                          {`${Math.abs(deltaPct)}% vs ${previousMonth.shortLabel}`}
                        </Text>
                      </View>
                    ) : (
                      <Text variant="caption">{`No spend in ${previousMonth.shortLabel}`}</Text>
                    )}
                  </Card>

                  <View className="flex-1 gap-2.5">
                    <Card className="gap-1 py-3">
                      <View className="flex-row items-center gap-1.5">
                        <ArrowDownLeft size={13} color={palette.success} />
                        <Text variant="caption">Income</Text>
                      </View>
                      <AmountText paise={summary.totalIncomePaise} round size="lg" sign="none" />
                    </Card>

                    <Card className="gap-1 py-3">
                      <View className="flex-row items-center gap-1.5">
                        <PiggyBank size={13} color={palette.primary} />
                        <Text variant="caption">Savings</Text>
                      </View>
                      <AmountText
                        paise={summary.savingsPaise}
                        round
                        size="lg"
                        tone={summary.savingsPaise < 0 ? 'destructive' : 'default'}
                      />
                    </Card>
                  </View>
                </View>

                <SectionCard
                  title="Spending by Category"
                  icon={<PieChart size={16} color={palette.primary} />}
                  compact
                >
                  {summary.categoryBreakdown.length === 0 ? (
                    <EmptyState
                      icon={<PieChart size={20} color={palette.primary} />}
                      title={`No expenses in ${selectedMonth.fullLabel}`}
                      description="Add expenses to see your category breakdown donut chart."
                    />
                  ) : (
                    <View className="pt-1">
                      <CategoryDonutChart
                        items={summary.categoryBreakdown}
                        totalPaise={summary.netExpensePaise}
                      />
                    </View>
                  )}
                </SectionCard>

                <SectionCard
                  title="Monthly Trend (Expenses)"
                  icon={<BarChart3 size={16} color={palette.primary} />}
                  compact
                >
                  <View className="flex-row items-end justify-between gap-2 pt-3">
                    {trends.map((point) => {
                      const ratio = point.expensePaise / maxTrendExpense;
                      const barHeight = point.expensePaise > 0 ? Math.max(10, Math.round(ratio * 84)) : 4;
                      const isActive = point.monthKey === selectedMonth.monthKey;
                      return (
                        <View key={point.monthKey} className="flex-1 items-center gap-1.5">
                          <Text variant="caption" tabular className="text-[10px]">
                            {point.expensePaise > 0
                              ? formatPaise(point.expensePaise, { round: true }).replace('₹', '')
                              : '0'}
                          </Text>
                          <View className="h-[88px] w-full items-center justify-end">
                            <View
                              style={{
                                height: barHeight,
                                backgroundColor: isActive ? palette.primary : palette.muted,
                              }}
                              className="w-8 rounded-t-lg"
                            />
                          </View>
                          <Text
                            variant="caption"
                            className={isActive ? 'font-semibold text-primary' : undefined}
                          >
                            {point.shortLabel}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </SectionCard>

                {summary.categoryBudgets.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={!canWrite}
                    onPress={() => router.push('/expenses/budgets')}
                    className="active:opacity-80"
                  >
                    <Card className="flex-row items-center gap-3">
                      <CheckCircle2
                        size={20}
                        color={
                          summary.categoriesWithinLimitCount === summary.categoryBudgets.length
                            ? palette.success
                            : palette.warning
                        }
                      />
                      <View className="flex-1">
                        <Text variant="body" className="font-semibold">
                          Budget Health
                        </Text>
                        <Text variant="caption">
                          {`${summary.categoriesWithinLimitCount} of ${summary.categoryBudgets.length} budgeted categories within limit`}
                        </Text>
                      </View>
                      {canWrite ? <ChevronRight size={17} color={palette.mutedForeground} /> : null}
                    </Card>
                  </Pressable>
                ) : null}
              </View>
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
                              ? `${formatTxnCount(selectedRegularItem.transactionCount)} · Budget ${formatPaise(selectedRegularItem.budgetPaise ?? 0, { round: true, spaced: true })}`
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
                              ? `Budget ${formatPaise(rollover.investments.budgetPaise, { round: true, spaced: true })}`
                              : 'Budget NA',
                            ...(rollover.investments.receivedPaise > 0
                              ? [
                                  `Sent ${formatPaise(rollover.investments.sentPaise, { round: true, spaced: true })} · Recv ${formatPaise(rollover.investments.receivedPaise, { round: true, spaced: true })}`,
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
                            <Text variant="caption">Sent (Debit)</Text>
                            <AmountText
                              paise={rollover.investments.sentPaise}
                              round
                              size="sm"
                              sign="none"
                            />
                          </View>
                          <View className="mx-2 h-7 w-px bg-border" />
                          <View className="flex-1 items-center gap-0.5">
                            <Text variant="caption">Received (Credit)</Text>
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
                            <Text variant="caption">Net</Text>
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
                                        ? `${formatTxnCount(invCat.transactionCount)} · Sent ${formatPaise(invCat.sentPaise, { round: true, spaced: true })} · Recv ${formatPaise(invCat.receivedPaise, { round: true, spaced: true })}`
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
                                            ? `${formatTxnCount(item.transactionCount)} · Budget ${formatPaise(item.budgetPaise ?? 0, { round: true, spaced: true })}`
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
                              ? `Budget ${formatPaise(rollover.investments.budgetPaise, { round: true, spaced: true })}`
                              : 'Budget NA',
                            ...(rollover.investments.receivedPaise > 0
                              ? [
                                  `Sent ${formatPaise(rollover.investments.sentPaise, { round: true, spaced: true })} · Recv ${formatPaise(rollover.investments.receivedPaise, { round: true, spaced: true })}`,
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
              <TabContent activeIndex={selectedSourceSummary ? 1 : 0}>
                {selectedSourceSummary ? (
                  <BreakdownDrilldownView
                    backLabel="All Trends"
                    onBack={() => setSelectedSourceId(null)}
                    summary={(() => {
                      const meta = sourceById.get(selectedSourceSummary.paymentSourceId);
                      return (
                        <BreakdownSummaryRow
                          icon={
                            <BankBadge
                              name={selectedSourceSummary.paymentSourceName}
                              institutionName={meta?.institutionName}
                              sourceType={meta?.sourceType}
                              size="sm"
                            />
                          }
                          title={selectedSourceSummary.paymentSourceName}
                          amountPaise={selectedSourceSummary.amountPaise}
                          percentage={selectedSourceSummary.sharePct}
                          denominatorPaise={totalSourceOutflowPaise}
                          barColor={palette.primary}
                        />
                      );
                    })()}
                    transactions={selectedSourceTransactions}
                    categoryById={categoryById}
                    onSelectTransaction={(id) =>
                      router.push({ pathname: '/expenses/entry', params: { id } })
                    }
                  />
                ) : (
                  <View className="gap-3">
                    <SectionCard
                      title="By Payment Source"
                      icon={<CreditCard size={16} color={palette.primary} />}
                      count={summary.paymentSourceBreakdown.length}
                      compact
                    >
                      {summary.paymentSourceBreakdown.length === 0 ? (
                        <Text variant="caption">
                          No expenses recorded for {selectedMonth.fullLabel}.
                        </Text>
                      ) : (
                        <View className="gap-3 pt-1">
                          {summary.paymentSourceBreakdown.map((src, idx) => {
                            const meta = sourceById.get(src.paymentSourceId);
                            return (
                              <React.Fragment key={src.paymentSourceId}>
                                {idx > 0 ? <Separator /> : null}
                                <BreakdownListRow
                                  icon={
                                    <BankBadge
                                      name={src.paymentSourceName}
                                      institutionName={meta?.institutionName}
                                      sourceType={meta?.sourceType}
                                      size="sm"
                                    />
                                  }
                                  title={src.paymentSourceName}
                                  transactionCount={src.transactionCount}
                                  amountPaise={src.amountPaise}
                                  percentage={src.sharePct}
                                  denominatorPaise={totalSourceOutflowPaise}
                                  barColor={palette.primary}
                                  onPress={() => setSelectedSourceId(src.paymentSourceId)}
                                />
                              </React.Fragment>
                            );
                          })}
                        </View>
                      )}
                    </SectionCard>

                    <SectionCard
                      title="Top Merchants"
                      icon={<Store size={16} color={palette.primary} />}
                      count={summary.topMerchants.length}
                      compact
                    >
                      {summary.topMerchants.length === 0 ? (
                        <Text variant="caption">No merchants recorded this month.</Text>
                      ) : (
                        <View className="gap-2.5 pt-1">
                          {summary.topMerchants.map((m, idx) => (
                            <React.Fragment key={m.merchantLabel}>
                              {idx > 0 ? <Separator /> : null}
                              <View className="flex-row items-center justify-between gap-2">
                                <View className="flex-1">
                                  <Text
                                    variant="body"
                                    numberOfLines={1}
                                    className="font-medium uppercase"
                                  >
                                    {m.merchantLabel}
                                  </Text>
                                  <Text variant="caption">
                                    {`${m.transactionCount} ${m.transactionCount === 1 ? 'transaction' : 'transactions'}`}
                                  </Text>
                                </View>
                                <AmountText paise={m.amountPaise} round sign="none" />
                              </View>
                            </React.Fragment>
                          ))}
                        </View>
                      )}
                    </SectionCard>
                  </View>
                )}
              </TabContent>
            )}
          </TabContent>
        )}
      </ScrollView>
    </View>
  );
}
