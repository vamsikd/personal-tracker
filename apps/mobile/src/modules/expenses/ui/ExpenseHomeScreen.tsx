import { useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ChevronRight,
  CreditCard,
  Gauge,
  PieChart,
  PiggyBank,
  Receipt,
  Wallet,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  AmountText,
  Badge,
  Card,
  FloatingActionButton,
  SectionCard,
  Separator,
  Text,
} from '@/components/ui';
import { useAccess } from '@/core/access';
import { useTheme } from '@/core/theme';
import { formatDisplayDateTime, formatPaise } from '@/core/utils';

import {
  buildMonthWindow,
  computeLatestByPaymentSource,
  computeMonthlySummary,
  computeSafeToSpendPerDayPaise,
  getTransactionTransferDirection,
  resolveTransactionAmountSign,
} from '../domain';
import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  usePaymentSources,
  useSmsReviewQueue,
} from '../hooks';

import { BankBadge } from './BankBadge';
import { BudgetRing } from './BudgetRing';
import { CategorySpendRow } from './CategorySpendRow';
import { MonthSwitcher } from './MonthSwitcher';
import { TransactionRow } from './TransactionRow';

export function ExpenseHomeScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { refreshAccess } = useAccess();
  const { canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  const expensesQuery = useExpensesRange(selectedMonth.startDate, selectedMonth.endDate);
  const allExpensesQuery = useExpensesRange();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const budgetsQuery = useBudgetConfig();
  const smsQueue = useSmsReviewQueue({ enableAutoScan: true });

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories],
  );

  const summary = useMemo(
    () =>
      computeMonthlySummary(
        expensesQuery.data ?? [],
        budgetsQuery.data ?? null,
        categories,
      ),
    [budgetsQuery.data, categories, expensesQuery.data],
  );

  const recentTransactions = useMemo(
    () => (expensesQuery.data ?? []).slice(0, 5),
    [expensesQuery.data],
  );

  const latestBySource = useMemo(
    () => computeLatestByPaymentSource(paymentSources, allExpensesQuery.data ?? []),
    [allExpensesQuery.data, paymentSources],
  );

  const safeToSpendPerDayPaise = useMemo(
    () => computeSafeToSpendPerDayPaise(summary.remainingBudgetPaise, selectedMonth, now),
    [now, selectedMonth, summary.remainingBudgetPaise],
  );

  const categoryBudgetById = useMemo(
    () => new Map(summary.categoryBudgets.map((b) => [b.categoryId, b])),
    [summary.categoryBudgets],
  );

  if (!canRead) {
    return (
      <View className="flex-1 justify-center bg-background px-4">
        <EmptyState
          icon={<Wallet size={24} color={palette.primary} />}
          title="No access to Expense Tracker"
          description="Ask the app administrator to verify your account access."
        />
      </View>
    );
  }

  const isLoading = expensesQuery.isLoading || budgetsQuery.isLoading;
  const isCurrentMonth = selectedMonth.monthKey === currentMonth.monthKey;

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        contentContainerClassName="gap-3 px-4 pb-24 pt-3"
        refreshControl={
          <RefreshControl
            refreshing={expensesQuery.isRefetching || smsQueue.isRefetching}
            onRefresh={() => {
              void expensesQuery.refetch();
              void allExpensesQuery.refetch();
              void budgetsQuery.refetch();
              void smsQueue.refetch();
              void refreshAccess();
            }}
            tintColor={palette.primary}
          />
        }
      >
        <View className="flex-row items-center justify-between gap-2">
          <MonthSwitcher
            value={selectedMonth}
            onChange={setSelectedMonth}
            isCurrentMonth={isCurrentMonth}
            onResetCurrent={() => setSelectedMonth(currentMonth)}
          />
          {!canWrite ? <Badge label="Read-only" variant="warning" /> : null}
        </View>

        {smsQueue.pendingCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Review detected SMS expenses"
            onPress={() =>
              router.navigate({
                pathname: '/(tabs)/transactions',
                params: { tab: 'review', ts: String(Date.now()) },
              })
            }
            className="flex-row items-center gap-3 rounded-2xl border border-primary-soft-border bg-primary-soft px-3.5 py-3 active:opacity-80"
          >
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                backgroundColor: palette.primary,
              }}
              className="items-center justify-center"
            >
              <Text
                tabular
                style={{ color: palette.primaryForeground }}
                className="text-[18px] font-bold leading-5"
              >
                {smsQueue.pendingCount > 99 ? '99+' : smsQueue.pendingCount}
              </Text>
            </View>
            <View className="flex-1 gap-0.5">
              <Text variant="body" numberOfLines={1} className="font-semibold text-foreground">
                {smsQueue.pendingCount === 1 ? 'Transaction to Review' : 'Transactions to Review'}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {canWrite
                  ? 'Tap to approve, edit, or dismiss'
                  : 'Tap to view pending transactions'}
              </Text>
            </View>
            <ChevronRight size={18} color={palette.primary} />
          </Pressable>
        ) : null}

        {expensesQuery.error ? (
          <ErrorBanner
            message={
              expensesQuery.error instanceof Error
                ? expensesQuery.error.message
                : 'Unable to load expenses.'
            }
            onRetry={() => void expensesQuery.refetch()}
          />
        ) : null}

        {isLoading ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : (
          <>
            <Card className="gap-2.5 p-3.5">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Monthly budget overview"
                disabled={!canWrite}
                onPress={() => router.push('/expenses/budgets')}
                className="flex-row items-center gap-4 active:opacity-85"
              >
                <BudgetRing
                  percentage={summary.budgetUtilizationPct}
                  status={summary.budgetStatus}
                  size={78}
                />

                <View className="flex-1 gap-1">
                  <View className="flex-row items-center justify-between">
                    <Text variant="caption" className="font-medium">
                      Monthly Budget
                    </Text>
                    {canWrite ? <ChevronRight size={15} color={palette.mutedForeground} /> : null}
                  </View>

                  {summary.monthlyLimitPaise !== null ? (
                    <>
                      <View className="flex-row flex-wrap items-baseline gap-1.5">
                        <AmountText
                          paise={summary.regularNetExpensePaise}
                          round
                          size="hero"
                          sign="none"
                        />
                        <Text
                          tabular
                          className="text-[15px] font-medium leading-6 text-muted-foreground"
                        >
                          / {formatPaise(summary.monthlyLimitPaise, { round: true, spaced: true })}
                        </Text>
                      </View>
                      <Text
                        variant="caption"
                        tabular
                        className={
                          (summary.remainingBudgetPaise ?? 0) < 0
                            ? 'font-medium text-destructive'
                            : 'font-medium text-success'
                        }
                      >
                        {(summary.remainingBudgetPaise ?? 0) < 0
                          ? `Over by ${formatPaise(Math.abs(summary.remainingBudgetPaise ?? 0), { round: true, spaced: true })}`
                          : `Remaining: ${formatPaise(summary.remainingBudgetPaise ?? 0, { round: true, spaced: true })}`}
                      </Text>
                    </>
                  ) : (
                    <>
                      <AmountText
                        paise={summary.regularNetExpensePaise}
                        round
                        size="hero"
                        sign="none"
                      />
                      <Text variant="caption">
                        {canWrite ? 'Tap to set a monthly budget limit' : 'No monthly budget set'}
                      </Text>
                    </>
                  )}
                </View>
              </Pressable>

              <View className="flex-row gap-2">
                <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                  <View className="flex-row items-center gap-1">
                    <ArrowDownLeft size={13} color={palette.success} />
                    <Text variant="caption" numberOfLines={1}>
                      Income
                    </Text>
                  </View>
                  <AmountText paise={summary.totalIncomePaise} abbreviate size="md" sign="none" />
                </View>

                <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                  <View className="flex-row items-center gap-1">
                    <PiggyBank size={13} color={palette.primary} />
                    <Text variant="caption" numberOfLines={1}>
                      Savings
                    </Text>
                  </View>
                  <AmountText
                    paise={summary.savingsPaise}
                    abbreviate
                    size="md"
                    tone={summary.savingsPaise < 0 ? 'destructive' : 'default'}
                  />
                </View>

                <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                  <View className="flex-row items-center gap-1">
                    <Gauge size={13} color={palette.warning} />
                    <Text variant="caption" numberOfLines={1}>
                      Safe Spend
                    </Text>
                  </View>
                  {safeToSpendPerDayPaise !== null ? (
                    <View className="flex-row items-baseline gap-0.5">
                      <AmountText
                        paise={safeToSpendPerDayPaise}
                        abbreviate
                        size="md"
                        sign="none"
                        tone={(summary.remainingBudgetPaise ?? 0) < 0 ? 'destructive' : 'default'}
                      />
                      <Text className="text-[12px] font-medium leading-5 text-muted-foreground">
                        /day
                      </Text>
                    </View>
                  ) : (
                    <Text variant="caption" className="text-[15px] leading-6">
                      —
                    </Text>
                  )}
                </View>
              </View>
            </Card>

            <SectionCard
              title="Recent Transactions"
              icon={<Receipt size={16} color={palette.primary} />}
              compact
              rightSlot={
                recentTransactions.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      router.navigate({
                        pathname: '/(tabs)/transactions',
                        params: { tab: 'transactions', ts: String(Date.now()) },
                      })
                    }
                    className="py-1 active:opacity-75"
                  >
                    <Text variant="caption" className="font-medium text-primary">
                      View All
                    </Text>
                  </Pressable>
                ) : undefined
              }
            >
              {recentTransactions.length === 0 ? (
                <EmptyState
                  icon={<Wallet size={22} color={palette.primary} />}
                  title={`No expenses in ${selectedMonth.fullLabel}`}
                  description={
                    canWrite
                      ? 'Tap + Add Expense below or paste/scan a bank SMS to record your first entry.'
                      : 'Expenses added to this space will appear here.'
                  }
                />
              ) : (
                <View>
                  {recentTransactions.map((expense, index) => (
                    <React.Fragment key={expense.id}>
                      {index > 0 ? <Separator /> : null}
                      <TransactionRow
                        expense={expense}
                        category={categoryById.get(expense.categoryId)}
                        showDate
                        onPress={() =>
                          router.push({
                            pathname: '/expenses/entry',
                            params: { id: expense.id },
                          })
                        }
                      />
                    </React.Fragment>
                  ))}
                </View>
              )}
            </SectionCard>

            <SectionCard
              title="Top Categories"
              icon={<PieChart size={16} color={palette.primary} />}
              compact
              rightSlot={
                summary.categoryBreakdown.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      router.navigate({
                        pathname: '/(tabs)/insights',
                        params: { tab: 'categories', ts: String(Date.now()) },
                      })
                    }
                    className="py-1 active:opacity-75"
                  >
                    <Text variant="caption" className="font-medium text-primary">
                      View All
                    </Text>
                  </Pressable>
                ) : undefined
              }
            >
              {summary.categoryBreakdown.length === 0 ? (
                <Text variant="caption">
                  No spending recorded in {selectedMonth.fullLabel} yet.
                </Text>
              ) : (
                <View className="gap-3 pt-1">
                  {summary.categoryBreakdown.slice(0, 5).map((item) => {
                    const budget = categoryBudgetById.get(item.categoryId);
                    return (
                      <Pressable
                        key={item.categoryId}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${item.categoryName} breakdown`}
                        onPress={() =>
                          router.navigate({
                            pathname: '/(tabs)/insights',
                            params: {
                              tab: 'categories',
                              categoryId: item.categoryId,
                              ts: String(Date.now()),
                            },
                          })
                        }
                        className="active:opacity-75"
                      >
                        <CategorySpendRow
                          item={item}
                          budget={budget}
                          totalSpendPaise={summary.netExpensePaise}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </SectionCard>

            {latestBySource.length > 0 ? (
              <SectionCard
                title="Payment Sources"
                subtitle="Latest transaction"
                icon={<CreditCard size={16} color={palette.primary} />}
                compact
                rightSlot={
                  canWrite ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push('/expenses/payment-sources')}
                      className="py-1 active:opacity-75"
                    >
                      <Text variant="caption" className="font-medium text-primary">
                        Manage
                      </Text>
                    </Pressable>
                  ) : undefined
                }
              >
                <View>
                  {latestBySource.map(({ source, latestExpense }, index) => {
                    const isIncoming =
                      latestExpense.type === 'income' || latestExpense.type === 'refund';
                    const isTransfer = latestExpense.type === 'transfer';
                    const latestLabel =
                      latestExpense.merchant?.trim() ||
                      latestExpense.notes?.trim() ||
                      categoryById.get(latestExpense.categoryId)?.name ||
                      latestExpense.categoryName;

                    return (
                      <React.Fragment key={source.id}>
                        {index > 0 ? <Separator /> : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Open latest ${source.friendlyName} transaction`}
                          onPress={() =>
                            router.push({
                              pathname: '/expenses/entry',
                              params: { id: latestExpense.id },
                            })
                          }
                          className="active:opacity-75"
                        >
                          <View className="min-h-[54px] flex-row items-center gap-3 py-2">
                            <BankBadge
                              name={source.friendlyName}
                              institutionName={source.institutionName}
                              sourceType={source.sourceType}
                              size="md"
                            />
                            <View className="flex-1 gap-0.5">
                              <View className="flex-row items-center gap-1.5">
                                <Text
                                  variant="body"
                                  numberOfLines={1}
                                  className="shrink font-medium"
                                >
                                  {source.friendlyName}
                                </Text>
                                {source.lastFourDigits ? (
                                  <Text
                                    variant="caption"
                                    tabular
                                    className="text-muted-foreground"
                                  >
                                    {`··${source.lastFourDigits}`}
                                  </Text>
                                ) : null}
                              </View>
                              <Text variant="caption" numberOfLines={1} className="uppercase">
                                {latestLabel}
                              </Text>
                            </View>
                            <View className="items-end gap-0.5">
                              <AmountText
                                paise={latestExpense.amountPaise}
                                sign={resolveTransactionAmountSign(
                                  latestExpense.type,
                                  getTransactionTransferDirection(latestExpense),
                                )}
                                tone={isIncoming ? 'income' : isTransfer ? 'muted' : 'expense'}
                              />
                              <Text variant="caption" tabular>
                                {formatDisplayDateTime(
                                  latestExpense.transactionDate,
                                  latestExpense.transactionAt ?? latestExpense.createdAt,
                                )}
                              </Text>
                            </View>
                          </View>
                        </Pressable>
                      </React.Fragment>
                    );
                  })}
                </View>
              </SectionCard>
            ) : null}
          </>
        )}
      </ScrollView>

      {canWrite ? (
        <FloatingActionButton
          accessibilityLabel="Add expense"
          onPress={() => router.push('/expenses/entry')}
        />
      ) : null}
    </View>
  );
}
