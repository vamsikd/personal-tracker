import { useRouter } from 'expo-router';
import {
  ChevronRight,
  CreditCard,
  Landmark,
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
  computeAccountLedgers,
  computeAllocationReport,
  computeLatestByPaymentSource,
  computeMonthlySummary,
  computePendingReceivablesPaise,
  computeSafeToSpendPerDayPaise,
  getTransactionAdvanceDirection,
  getTransactionInvestmentDirection,
  getTransactionTransferDirection,
  isReceivableParentTransaction,
  resolveTransactionAmountSign,
  selectTopAccounts,
  selectTopAllocations,
} from '../domain';
import {
  useAllocationBuckets,
  useAllocationEntries,
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  useMonthlySnapshot,
  usePaymentSources,
  useSmsReviewQueue,
} from '../hooks';

import { BankBadge } from './BankBadge';
import { CategorySpendRow } from './CategorySpendRow';
import { CategoryBadge } from './categoryVisuals';
import { HomeKpiCarousel } from './HomeKpiCarousel';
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
  const snapshotQuery = useMonthlySnapshot(selectedMonth.monthKey);
  const bucketsQuery = useAllocationBuckets();
  const allocationEntriesQuery = useAllocationEntries();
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
        {
          allTransactions: allExpensesQuery.data ?? [],
          selectedMonthKey: selectedMonth.monthKey,
        },
      ),
    [
      allExpensesQuery.data,
      budgetsQuery.data,
      categories,
      expensesQuery.data,
      selectedMonth.monthKey,
    ],
  );

  const pendingReceivablesPaise = useMemo(
    () => computePendingReceivablesPaise(allExpensesQuery.data ?? []),
    [allExpensesQuery.data],
  );

  const ledgers = useMemo(
    () =>
      computeAccountLedgers({
        paymentSources,
        transactions: expensesQuery.data ?? [],
        snapshot: snapshotQuery.data ?? null,
      }),
    [expensesQuery.data, paymentSources, snapshotQuery.data],
  );

  const allocationReport = useMemo(
    () =>
      computeAllocationReport({
        buckets: bucketsQuery.data ?? [],
        transactions: expensesQuery.data ?? [],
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
      expensesQuery.data,
      selectedMonth.monthKey,
      snapshotQuery.data,
    ],
  );

  const recentTransactions = useMemo(
    () => (expensesQuery.data ?? []).slice(0, 5),
    [expensesQuery.data],
  );

  const settledReceivableParentIds = useMemo(
    () =>
      new Set(
        (allExpensesQuery.data ?? [])
          .filter(
            (tx) =>
              tx.deletedAt === null &&
              isReceivableParentTransaction(tx) &&
              tx.receivable.status === 'settled',
          )
          .map((tx) => tx.id),
      ),
    [allExpensesQuery.data],
  );

  const latestBySource = useMemo(
    () => computeLatestByPaymentSource(paymentSources, allExpensesQuery.data ?? []),
    [allExpensesQuery.data, paymentSources],
  );

  const topAccounts = useMemo(
    () => selectTopAccounts(ledgers.allAccounts, 5),
    [ledgers.allAccounts],
  );

  const topAllocations = useMemo(
    () => selectTopAllocations(allocationReport, 5),
    [allocationReport],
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
      <View className="flex-row items-center justify-between gap-2 border-b border-border bg-card px-4 py-1">
        <MonthSwitcher
          value={selectedMonth}
          onChange={setSelectedMonth}
          isCurrentMonth={isCurrentMonth}
          onResetCurrent={() => setSelectedMonth(currentMonth)}
        />
        {!canWrite ? <Badge label="Read-only" variant="warning" /> : null}
      </View>

      <ScrollView
        contentContainerClassName="gap-3 px-4 pb-24 pt-2.5"
        refreshControl={
          <RefreshControl
            refreshing={
              expensesQuery.isRefetching ||
              snapshotQuery.isRefetching ||
              bucketsQuery.isRefetching ||
              allocationEntriesQuery.isRefetching ||
              smsQueue.isRefetching
            }
            onRefresh={() => {
              void expensesQuery.refetch();
              void allExpensesQuery.refetch();
              void snapshotQuery.refetch();
              void bucketsQuery.refetch();
              void allocationEntriesQuery.refetch();
              void budgetsQuery.refetch();
              void smsQueue.refetch();
              void refreshAccess();
            }}
            tintColor={palette.primary}
          />
        }
      >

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
            <HomeKpiCarousel
              summary={summary}
              selectedMonthLabel={selectedMonth.fullLabel}
              pendingReceivablesPaise={pendingReceivablesPaise}
              safeToSpendPerDayPaise={safeToSpendPerDayPaise}
              canWrite={canWrite}
              onPressBudget={() => router.push('/expenses/budgets')}
              onPressReceivables={() => router.push('/expenses/receivables')}
              onPressCategory={(categoryId) =>
                router.navigate({
                  pathname: '/(tabs)/transactions',
                  params: { tab: 'categories', categoryId, ts: String(Date.now()) },
                })
              }
              onPressInvestments={() =>
                router.navigate({
                  pathname: '/(tabs)/transactions',
                  params: { tab: 'categories', categoryId: 'investments', ts: String(Date.now()) },
                })
              }
            />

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
                        isMutedReceivable={
                          ((expense.type === 'advance' &&
                            expense.advanceDirection === 'received') ||
                            expense.type === 'refund') &&
                          Boolean(
                            expense.linkedTransactionId &&
                              settledReceivableParentIds.has(expense.linkedTransactionId),
                          )
                        }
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
                        pathname: '/(tabs)/transactions',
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
                            pathname: '/(tabs)/transactions',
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
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View all spend by payment source"
                    onPress={() =>
                      router.navigate({
                        pathname: '/(tabs)/insights',
                        params: { tab: 'spend', ts: String(Date.now()) },
                      })
                    }
                    className="py-1 active:opacity-75"
                  >
                    <Text variant="caption" className="font-medium text-primary">
                      View All
                    </Text>
                  </Pressable>
                }
              >
                <View>
                  {latestBySource.map(({ source, latestExpense }, index) => {
                    const invDir = getTransactionInvestmentDirection(latestExpense);
                    const isIncoming =
                      latestExpense.type === 'income' ||
                      latestExpense.type === 'refund' ||
                      (latestExpense.type === 'investment' && invDir === 'in') ||
                      (latestExpense.type === 'advance' &&
                        latestExpense.advanceDirection === 'received');
                    const isTransfer = latestExpense.type === 'transfer';
                    const isSettledReceivable =
                      (latestExpense.type === 'advance' &&
                        latestExpense.advanceDirection === 'given' &&
                        latestExpense.receivable?.status === 'settled') ||
                      (((latestExpense.type === 'advance' &&
                        latestExpense.advanceDirection === 'received') ||
                        latestExpense.type === 'refund') &&
                        Boolean(
                          latestExpense.linkedTransactionId &&
                            settledReceivableParentIds.has(latestExpense.linkedTransactionId),
                        ));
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
                                  getTransactionAdvanceDirection(latestExpense),
                                  invDir,
                                )}
                                tone={
                                  isTransfer || isSettledReceivable
                                    ? 'muted'
                                    : isIncoming
                                      ? 'income'
                                      : latestExpense.type === 'investment'
                                        ? 'default'
                                        : 'expense'
                                }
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

            {topAccounts.length > 0 ? (
              <SectionCard
                title="Accounts"
                subtitle="Top balances"
                icon={<Landmark size={16} color={palette.primary} />}
                compact
                rightSlot={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View all accounts"
                    onPress={() =>
                      router.navigate({
                        pathname: '/(tabs)/insights',
                        params: { tab: 'accounts', ts: String(Date.now()) },
                      })
                    }
                    className="py-1 active:opacity-75"
                  >
                    <Text variant="caption" className="font-medium text-primary">
                      View All
                    </Text>
                  </Pressable>
                }
              >
                <View>
                  {topAccounts.map((acc, index) => {
                    const isCreditCard = acc.sourceType === 'credit_card';
                    const txnLabel = `${acc.transactionCount} ${acc.transactionCount === 1 ? 'txn' : 'txns'}`;
                    const subtitle = isCreditCard
                      ? `${
                          acc.closingBalancePaise < 0
                            ? `Due ${formatPaise(Math.abs(acc.closingBalancePaise), { round: true })}`
                            : acc.closingBalancePaise > 0
                              ? `Cr ${formatPaise(acc.closingBalancePaise, { round: true })}`
                              : 'Settled'
                        } · ${txnLabel}`
                      : `Open ${formatPaise(acc.openingBalancePaise, { round: true })} · ${txnLabel}`;

                    return (
                      <React.Fragment key={acc.sourceId}>
                        {index > 0 ? <Separator /> : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Open ${acc.sourceName} statement`}
                          onPress={() =>
                            router.navigate({
                              pathname: '/(tabs)/insights',
                              params: {
                                tab: 'accounts',
                                accountId: acc.sourceId,
                                ts: String(Date.now()),
                              },
                            })
                          }
                          className="min-h-[54px] flex-row items-center gap-3 py-2 active:opacity-75"
                        >
                          <BankBadge
                            name={acc.sourceName}
                            institutionName={acc.institutionName}
                            sourceType={acc.sourceType}
                            size="sm"
                          />
                          <View className="flex-1 gap-0.5">
                            <View className="flex-row items-center gap-1.5">
                              <Text
                                variant="body"
                                numberOfLines={1}
                                className="shrink font-medium"
                              >
                                {acc.sourceName}
                              </Text>
                              {acc.lastFourDigits ? (
                                <Text
                                  variant="caption"
                                  tabular
                                  className="text-muted-foreground"
                                >
                                  {`··${acc.lastFourDigits}`}
                                </Text>
                              ) : null}
                            </View>
                            <Text variant="caption" tabular numberOfLines={1}>
                              {subtitle}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-1">
                            <AmountText
                              paise={
                                isCreditCard
                                  ? Math.abs(acc.closingBalancePaise)
                                  : acc.closingBalancePaise
                              }
                              round
                              sign={
                                isCreditCard
                                  ? acc.closingBalancePaise > 0
                                    ? 'plus'
                                    : 'none'
                                  : 'auto'
                              }
                              tone={
                                isCreditCard
                                  ? acc.closingBalancePaise < 0
                                    ? 'destructive'
                                    : acc.closingBalancePaise > 0
                                      ? 'income'
                                      : 'muted'
                                  : acc.closingBalancePaise < 0
                                    ? 'destructive'
                                    : 'default'
                              }
                            />
                            <ChevronRight size={16} color={palette.mutedForeground} />
                          </View>
                        </Pressable>
                      </React.Fragment>
                    );
                  })}
                </View>
              </SectionCard>
            ) : null}

            {topAllocations.length > 0 ? (
              <SectionCard
                title="Allocations"
                subtitle="Top balances"
                icon={<PiggyBank size={16} color={palette.primary} />}
                compact
                rightSlot={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View all allocations"
                    onPress={() =>
                      router.navigate({
                        pathname: '/(tabs)/insights',
                        params: { tab: 'allocations', ts: String(Date.now()) },
                      })
                    }
                    className="py-1 active:opacity-75"
                  >
                    <Text variant="caption" className="font-medium text-primary">
                      View All
                    </Text>
                  </Pressable>
                }
              >
                <View>
                  {topAllocations.map((entry, index) => (
                    <React.Fragment key={entry.id}>
                      {index > 0 ? <Separator /> : null}
                      {entry.kind === 'bucket' ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Open ${entry.item.bucket.name} allocation statement`}
                          onPress={() =>
                            router.navigate({
                              pathname: '/(tabs)/insights',
                              params: {
                                tab: 'allocations',
                                bucketId: entry.id,
                                ts: String(Date.now()),
                              },
                            })
                          }
                          className="min-h-[54px] flex-row items-center gap-3 py-2 active:opacity-75"
                        >
                          <CategoryBadge
                            icon={entry.item.bucket.icon}
                            colorToken={entry.item.bucket.colorToken}
                            size="sm"
                          />
                          <View className="flex-1 gap-0.5">
                            <View className="flex-row items-center gap-1.5">
                              <Text
                                variant="body"
                                numberOfLines={1}
                                className="shrink font-medium"
                              >
                                {entry.item.bucket.name}
                              </Text>
                              {!entry.item.bucket.isActive ? (
                                <Badge label="Inactive" variant="default" />
                              ) : null}
                            </View>
                            <Text variant="caption" tabular numberOfLines={1}>
                              {[
                                `Open ${formatPaise(entry.item.openingPaise, { round: true })}`,
                                `+${formatPaise(entry.item.contributionPaise, { round: true })}`,
                                entry.item.actualUsedPaise < 0
                                  ? `+${formatPaise(Math.abs(entry.item.actualUsedPaise), { round: true })}`
                                  : `−${formatPaise(entry.item.actualUsedPaise, { round: true })}`,
                              ].join(' · ')}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-1">
                            <AmountText
                              paise={entry.item.closingPaise}
                              round
                              sign="auto"
                              tone={entry.item.closingPaise < 0 ? 'destructive' : 'default'}
                            />
                            <ChevronRight size={16} color={palette.mutedForeground} />
                          </View>
                        </Pressable>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Open Savings breakdown"
                          onPress={() =>
                            router.navigate({
                              pathname: '/(tabs)/insights',
                              params: {
                                tab: 'allocations',
                                bucketId: entry.id,
                                ts: String(Date.now()),
                              },
                            })
                          }
                          className="min-h-[54px] flex-row items-center gap-3 py-2 active:opacity-75"
                        >
                          <CategoryBadge icon="sparkles" colorToken="emerald" size="sm" />
                          <View className="flex-1 gap-0.5">
                            <View className="flex-row items-center gap-1.5">
                              <Text
                                variant="body"
                                numberOfLines={1}
                                className="shrink font-medium"
                              >
                                Savings
                              </Text>
                              <Badge label="Auto" variant="primary" />
                            </View>
                            <Text variant="caption" tabular numberOfLines={1}>
                              {`Auto-calculated · Inc ${formatPaise(entry.savings.incomePaise, { round: true })}`}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-1">
                            <AmountText
                              paise={entry.closingPaise}
                              round
                              sign="auto"
                              tone={
                                entry.closingPaise < 0
                                  ? 'destructive'
                                  : entry.closingPaise > 0
                                    ? 'income'
                                    : 'default'
                              }
                            />
                            <ChevronRight size={16} color={palette.mutedForeground} />
                          </View>
                        </Pressable>
                      )}
                    </React.Fragment>
                  ))}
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
