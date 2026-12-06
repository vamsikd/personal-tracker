import { useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  MessageSquareText,
  PiggyBank,
  Plus,
  Receipt,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import { Badge, Card, SectionCard, Separator, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import { buildMonthWindow, computeMonthlySummary } from '../domain';
import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  useSmsReviewQueue,
} from '../hooks';

import { BudgetRing } from './BudgetRing';
import { CategoryBadge, getBudgetStatusColor } from './categoryVisuals';
import { MonthSwitcher } from './MonthSwitcher';
import { TransactionRow } from './TransactionRow';

export function ExpenseHomeScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  const expensesQuery = useExpensesRange(selectedMonth.startDate, selectedMonth.endDate);
  const { categories } = useExpenseCategories();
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
            refreshing={expensesQuery.isRefetching}
            onRefresh={() => {
              void expensesQuery.refetch();
              void budgetsQuery.refetch();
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

        {canWrite && smsQueue.pendingCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Review detected SMS expenses"
            onPress={() =>
              router.push({
                pathname: '/expenses/entry',
                params: { mode: 'sms' },
              })
            }
            className="flex-row items-center gap-3 rounded-2xl border border-primary-soft-border bg-primary-soft px-3.5 py-3 active:opacity-80"
          >
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-primary">
              <MessageSquareText size={17} color={palette.primaryForeground} />
            </View>
            <View className="flex-1 gap-0.5">
              <Text variant="body" className="font-semibold text-foreground">
                {`${smsQueue.pendingCount} bank ${smsQueue.pendingCount === 1 ? 'SMS' : 'SMS messages'} to review`}
              </Text>
              <Text variant="caption">Tap to approve, edit, or dismiss on-device drafts</Text>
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
            <Card className="gap-3.5">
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
                      <Text variant="heading" tabular className="text-[18px] font-bold">
                        {formatPaise(summary.netExpensePaise, { compact: true })}{' '}
                        <Text variant="caption" tabular className="font-normal">
                          / {formatPaise(summary.monthlyLimitPaise, { compact: true })}
                        </Text>
                      </Text>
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
                          ? `Over by ${formatPaise(Math.abs(summary.remainingBudgetPaise ?? 0), { compact: true })}`
                          : `Remaining: ${formatPaise(summary.remainingBudgetPaise ?? 0, { compact: true })}`}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Text variant="heading" tabular className="text-[20px] font-bold">
                        {formatPaise(summary.netExpensePaise, { compact: true })}
                      </Text>
                      <Text variant="caption">
                        {canWrite ? 'Tap to set a monthly budget limit' : 'No monthly budget set'}
                      </Text>
                    </>
                  )}
                </View>
              </Pressable>

              <Separator />

              <View className="flex-row gap-2">
                <View className="flex-1 gap-1 rounded-xl bg-muted px-2.5 py-2">
                  <View className="flex-row items-center gap-1">
                    <ArrowUpRight size={13} color={palette.destructive} />
                    <Text variant="caption">Expenses</Text>
                  </View>
                  <Text variant="body" tabular numberOfLines={1} className="font-semibold">
                    {formatPaise(summary.netExpensePaise, { compact: true })}
                  </Text>
                </View>

                <View className="flex-1 gap-1 rounded-xl bg-muted px-2.5 py-2">
                  <View className="flex-row items-center gap-1">
                    <ArrowDownLeft size={13} color={palette.success} />
                    <Text variant="caption">Income</Text>
                  </View>
                  <Text variant="body" tabular numberOfLines={1} className="font-semibold">
                    {formatPaise(summary.totalIncomePaise, { compact: true })}
                  </Text>
                </View>

                <View className="flex-1 gap-1 rounded-xl bg-muted px-2.5 py-2">
                  <View className="flex-row items-center gap-1">
                    <PiggyBank size={13} color={palette.primary} />
                    <Text variant="caption">Savings</Text>
                  </View>
                  <Text
                    variant="body"
                    tabular
                    numberOfLines={1}
                    className={`font-semibold ${summary.savingsPaise < 0 ? 'text-destructive' : 'text-foreground'}`}
                  >
                    {formatPaise(summary.savingsPaise, { compact: true })}
                  </Text>
                </View>
              </View>
            </Card>

            <SectionCard
              title="Category Budgets"
              icon={<SlidersHorizontal size={16} color={palette.primary} />}
              compact
              rightSlot={
                canWrite ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/expenses/budgets')}
                    className="py-1 active:opacity-75"
                  >
                    <Text variant="caption" className="font-medium text-primary">
                      {summary.categoryBudgets.length > 0 ? 'Manage' : 'Set limits'}
                    </Text>
                  </Pressable>
                ) : undefined
              }
            >
              {summary.categoryBudgets.length === 0 ? (
                <Text variant="caption">
                  No category limits configured yet. Set monthly category budgets to track spending
                  warnings here.
                </Text>
              ) : (
                <View className="gap-3 pt-1">
                  {summary.categoryBudgets.slice(0, 5).map((item) => {
                    const barPct = Math.min(100, Math.max(0, item.utilizationPct));
                    const barColor = getBudgetStatusColor(item.status, palette);
                    return (
                      <View key={item.categoryId} className="gap-1.5">
                        <View className="flex-row items-center gap-2.5">
                          <CategoryBadge
                            icon={item.icon}
                            colorToken={item.colorToken}
                            size="sm"
                          />
                          <View className="flex-1">
                            <View className="flex-row items-center justify-between gap-2">
                              <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                                {item.categoryName}
                              </Text>
                              <Text variant="caption" tabular className="font-medium text-foreground">
                                {formatPaise(item.spentPaise, { compact: true })}{' '}
                                <Text variant="caption" tabular>
                                  / {formatPaise(item.limitPaise, { compact: true })}
                                </Text>
                              </Text>
                              <Text
                                variant="caption"
                                tabular
                                className="w-10 text-right font-semibold"
                                style={{ color: barColor }}
                              >
                                {`${item.utilizationPct}%`}
                              </Text>
                            </View>
                            <View className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                              <View
                                style={{
                                  width: `${barPct}%`,
                                  backgroundColor: barColor,
                                }}
                                className="h-full rounded-full"
                              />
                            </View>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </SectionCard>

            <SectionCard
              title="Recent Transactions"
              icon={<Receipt size={16} color={palette.primary} />}
              compact
              rightSlot={
                recentTransactions.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/(tabs)/transactions')}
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
          </>
        )}
      </ScrollView>

      {canWrite ? (
        <View className="absolute bottom-4 left-0 right-0 items-center" pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add expense"
            onPress={() => router.push('/expenses/entry')}
            className="h-12 flex-row items-center gap-2 rounded-full bg-primary px-5 shadow-md active:opacity-85"
          >
            <Plus size={18} color={palette.primaryForeground} strokeWidth={2.5} />
            <Text variant="body" className="font-semibold text-primary-foreground">
              Add Expense
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
