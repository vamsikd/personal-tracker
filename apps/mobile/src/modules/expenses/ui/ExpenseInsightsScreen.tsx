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
  computeMonthDeltaPct,
  computeMonthlySummary,
  computeMonthlyTrends,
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
import { CategorySpendRow } from './CategorySpendRow';
import { CategoryBadge, getBudgetStatusColor, getCategorySwatch } from './categoryVisuals';
import { MonthSwitcher } from './MonthSwitcher';
import {
  BreakdownDrilldownView,
  BreakdownListRow,
  BreakdownSummaryRow,
} from './SpendBreakdownRow';

type InsightsTab = 'overview' | 'categories' | 'trends';
const TAB_ORDER: readonly InsightsTab[] = ['overview', 'categories', 'trends'];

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
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    paramCategoryId ?? null,
  );
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);

  if (paramTab && paramTabKey !== lastParamTabKey) {
    setLastParamTabKey(paramTabKey);
    setActiveTab(parseInitialInsightsTab(paramTab));
    setSelectedCategoryId(paramCategoryId ?? null);
    setSelectedSourceId(null);
  }

  useResetOnTabPress(() => {
    setActiveTab('overview');
    setSelectedCategoryId(null);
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

  const selectedCategorySummary = useMemo(
    () =>
      selectedCategoryId
        ? (summary.categoryBreakdown.find((c) => c.categoryId === selectedCategoryId) ?? null)
        : null,
    [selectedCategoryId, summary.categoryBreakdown],
  );

  const selectedCategoryTransactions = useMemo(
    () =>
      selectedCategoryId
        ? currentMonthExpenses
            .filter(
              (item) =>
                (item.type === 'expense' || item.type === 'refund') &&
                item.categoryId === selectedCategoryId,
            )
            .sort(compareExpensesByRecency)
        : [],
    [currentMonthExpenses, selectedCategoryId],
  );

  const selectedSourceSummary = useMemo(
    () =>
      selectedSourceId
        ? (summary.paymentSourceBreakdown.find((s) => s.paymentSourceId === selectedSourceId) ??
          null)
        : null,
    [selectedSourceId, summary.paymentSourceBreakdown],
  );

  const selectedSourceTransactions = useMemo(
    () =>
      selectedSourceId
        ? currentMonthExpenses
            .filter(
              (item) =>
                item.type === 'expense' && (item.paymentSourceId ?? 'src_other') === selectedSourceId,
            )
            .sort(compareExpensesByRecency)
        : [],
    [currentMonthExpenses, selectedSourceId],
  );

  useEffect(() => {
    const canPopCategory = activeTab === 'categories' && Boolean(selectedCategoryId);
    const canPopSource = activeTab === 'trends' && Boolean(selectedSourceId);
    if (!canPopCategory && !canPopSource) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canPopCategory) {
        setSelectedCategoryId(null);
      } else if (canPopSource) {
        setSelectedSourceId(null);
      }
      return true;
    });
    return () => sub.remove();
  }, [activeTab, selectedCategoryId, selectedSourceId]);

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
            setSelectedCategoryId(null);
            setSelectedSourceId(null);
          }}
          isCurrentMonth={isCurrentMonth}
          onResetCurrent={() => {
            setSelectedMonth(currentMonth);
            setSelectedCategoryId(null);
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
            setSelectedCategoryId(null);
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
              <TabContent activeIndex={selectedCategorySummary ? 1 : 0}>
                {selectedCategorySummary ? (
                  <BreakdownDrilldownView
                    backLabel="All Categories"
                    onBack={() => setSelectedCategoryId(null)}
                    summary={
                      <CategorySpendRow
                        item={selectedCategorySummary}
                        budget={summary.categoryBudgets.find(
                          (b) => b.categoryId === selectedCategorySummary.categoryId,
                        )}
                        totalSpendPaise={summary.netExpensePaise}
                      />
                    }
                    transactions={selectedCategoryTransactions}
                    categoryById={categoryById}
                    onSelectTransaction={(id) =>
                      router.push({ pathname: '/expenses/entry', params: { id } })
                    }
                  />
                ) : (
                  <SectionCard
                    title="Categories"
                    icon={<Layers size={16} color={palette.primary} />}
                    count={summary.categoryBreakdown.length}
                    compact
                  >
                    {summary.categoryBreakdown.length === 0 ? (
                      <EmptyState
                        icon={<Layers size={20} color={palette.primary} />}
                        title="No category spend yet"
                        description={`Log expenses in ${selectedMonth.fullLabel} to rank spending by category.`}
                      />
                    ) : (
                      <View className="gap-3 pt-1">
                        {summary.categoryBreakdown.map((item, idx) => {
                          const budget = summary.categoryBudgets.find(
                            (b) => b.categoryId === item.categoryId,
                          );
                          const swatch = getCategorySwatch(item.colorToken, resolvedTheme);
                          const barColor = budget
                            ? getBudgetStatusColor(budget.status, palette)
                            : swatch.fg;

                          return (
                            <React.Fragment key={item.categoryId}>
                              {idx > 0 ? <Separator /> : null}
                              <BreakdownListRow
                                icon={
                                  <CategoryBadge
                                    icon={item.icon}
                                    colorToken={item.colorToken}
                                    size="sm"
                                  />
                                }
                                title={item.categoryName}
                                transactionCount={item.transactionCount}
                                amountPaise={item.amountPaise}
                                percentage={budget ? budget.utilizationPct : item.sharePct}
                                denominatorPaise={
                                  budget ? budget.limitPaise : summary.netExpensePaise
                                }
                                highlightPercentage={Boolean(budget)}
                                barColor={barColor}
                                onPress={() => setSelectedCategoryId(item.categoryId)}
                              />
                            </React.Fragment>
                          );
                        })}
                      </View>
                    )}
                  </SectionCard>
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
                          denominatorPaise={summary.grossExpensePaise}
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
                                  denominatorPaise={summary.grossExpensePaise}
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
