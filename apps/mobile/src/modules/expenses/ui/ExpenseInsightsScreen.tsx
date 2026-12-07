import { useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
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
import { CategoryBadge, getCategorySwatch } from './categoryVisuals';
import { MonthSwitcher } from './MonthSwitcher';
import { TransactionRow } from './TransactionRow';

type InsightsTab = 'overview' | 'categories' | 'trends';
const TAB_ORDER: readonly InsightsTab[] = ['overview', 'categories', 'trends'];

export function ExpenseInsightsScreen() {
  const router = useRouter();
  const { palette, resolvedTheme } = useTheme();
  const { canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [activeTab, setActiveTab] = useState<InsightsTab>('overview');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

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
            .filter((item) => item.type === 'expense' && item.categoryId === selectedCategoryId)
            .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate))
        : [],
    [currentMonthExpenses, selectedCategoryId],
  );

  useEffect(() => {
    if (activeTab !== 'categories' || !selectedCategoryId) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedCategoryId(null);
      return true;
    });
    return () => sub.remove();
  }, [activeTab, selectedCategoryId]);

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
          }}
          isCurrentMonth={isCurrentMonth}
          onResetCurrent={() => {
            setSelectedMonth(currentMonth);
            setSelectedCategoryId(null);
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
                        totalPaise={summary.grossExpensePaise}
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
                  <View className="gap-2.5">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Back to all categories"
                      onPress={() => setSelectedCategoryId(null)}
                      className="flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
                    >
                      <ChevronLeft size={16} color={palette.primary} />
                      <Text variant="caption" className="font-semibold text-primary">
                        All Categories
                      </Text>
                    </Pressable>

                    <SectionCard
                      title={selectedCategorySummary.categoryName}
                      subtitle={`${selectedCategoryTransactions.length} ${selectedCategoryTransactions.length === 1 ? 'transaction' : 'transactions'} · ${selectedCategorySummary.sharePct}% of spend`}
                      icon={
                        <CategoryBadge
                          icon={selectedCategorySummary.icon}
                          colorToken={selectedCategorySummary.colorToken}
                          size="sm"
                        />
                      }
                      rightSlot={
                        <AmountText paise={selectedCategorySummary.amountPaise} round sign="none" />
                      }
                      compact
                    >
                      <View>
                        {selectedCategoryTransactions.map((item, idx) => (
                          <React.Fragment key={item.id}>
                            {idx > 0 ? <Separator /> : null}
                            <TransactionRow
                              expense={item}
                              category={categoryById.get(item.categoryId)}
                              showDate
                              onPress={() =>
                                router.push({
                                  pathname: '/expenses/entry',
                                  params: { id: item.id },
                                })
                              }
                            />
                          </React.Fragment>
                        ))}
                      </View>
                    </SectionCard>
                  </View>
                ) : (
                  <SectionCard
                    title={`Categories · ${selectedMonth.fullLabel}`}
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
                          const swatch = getCategorySwatch(item.colorToken, resolvedTheme);
                          return (
                            <React.Fragment key={item.categoryId}>
                              {idx > 0 ? <Separator /> : null}
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`View ${item.categoryName} transactions`}
                                onPress={() => setSelectedCategoryId(item.categoryId)}
                                className="gap-1.5 py-0.5 active:opacity-75"
                              >
                                <View className="flex-row items-center gap-3">
                                  <CategoryBadge
                                    icon={item.icon}
                                    colorToken={item.colorToken}
                                    size="sm"
                                  />
                                  <View className="flex-1">
                                    <Text variant="body" className="font-medium">
                                      {item.categoryName}
                                    </Text>
                                    <Text variant="caption">
                                      {`${item.transactionCount} ${item.transactionCount === 1 ? 'transaction' : 'transactions'}`}
                                    </Text>
                                  </View>
                                  <View className="flex-row items-center gap-1.5">
                                    <View className="items-end">
                                      <AmountText paise={item.amountPaise} round sign="none" />
                                      <Text variant="caption" tabular>
                                        {`${item.sharePct}%`}
                                      </Text>
                                    </View>
                                    <ChevronRight size={16} color={palette.mutedForeground} />
                                  </View>
                                </View>
                                <View className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                  <View
                                    style={{
                                      width: `${Math.max(3, item.sharePct)}%`,
                                      backgroundColor: swatch.fg,
                                    }}
                                    className="h-full rounded-full"
                                  />
                                </View>
                              </Pressable>
                            </React.Fragment>
                          );
                        })}
                      </View>
                    )}
                  </SectionCard>
                )}
              </TabContent>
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
                    <View className="gap-2.5 pt-1">
                      {summary.paymentSourceBreakdown.map((src, idx) => {
                        const meta = sourceById.get(src.paymentSourceId);
                        return (
                          <React.Fragment key={src.paymentSourceId}>
                            {idx > 0 ? <Separator /> : null}
                            <View className="flex-row items-center gap-3">
                              <BankBadge
                                name={src.paymentSourceName}
                                institutionName={meta?.institutionName}
                                sourceType={meta?.sourceType}
                                size="sm"
                              />
                              <View className="flex-1">
                                <Text variant="body" className="font-medium">
                                  {src.paymentSourceName}
                                </Text>
                                <Text variant="caption">
                                  {`${src.transactionCount} ${src.transactionCount === 1 ? 'txn' : 'txns'} · ${src.sharePct}%`}
                                </Text>
                              </View>
                              <AmountText paise={src.amountPaise} round sign="none" />
                            </View>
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
                              <Text variant="body" numberOfLines={1} className="font-medium uppercase">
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
      </ScrollView>
    </View>
  );
}
