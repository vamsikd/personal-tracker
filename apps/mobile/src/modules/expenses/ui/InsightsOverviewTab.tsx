import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CalendarCheck2,
  ChevronRight,
  Landmark,
  PiggyBank,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import {
  AmountText,
  Badge,
  Button,
  SectionCard,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import {
  type AccountLedgersReport,
  type AllocationReport,
  getFullMonthLabel,
  getFullMonthName,
  type MonthlySummary,
  type MonthlyTrendPoint,
  type MonthReconciliation,
  type MonthWindow,
} from '../domain';

import { NetPositionKpiCard } from './NetPositionKpiCard';

const TREND_BAR_MAX_HEIGHT = 76;

export interface InsightsOverviewTabProps {
  selectedMonth: MonthWindow;
  summary: MonthlySummary;
  ledgers: AccountLedgersReport;
  allocationReport: AllocationReport;
  reconciliation: MonthReconciliation;
  trendPoints: readonly MonthlyTrendPoint[];
  prevMonthExpenseDeltaPct: number | null;
  investmentAllocationsPaise: number;
  expenseAndBufferAllocationsPaise: number;
  canWrite: boolean;
  isMonthClosed?: boolean;
  nextMonthShortLabel?: string;
  onOpenAccounts: () => void;
  onSelectLedgerAccount: (sourceId: string) => void;
  onOpenAllocations: () => void;
  onOpenReceivables: () => void;
  onOpenBudgets: () => void;
  onSelectTransaction: (expenseId: string) => void;
  onOpenCloseMonth?: () => void;
}

export function InsightsOverviewTab({
  selectedMonth,
  summary,
  ledgers,
  allocationReport,
  reconciliation,
  trendPoints,
  prevMonthExpenseDeltaPct,
  investmentAllocationsPaise,
  expenseAndBufferAllocationsPaise,
  canWrite,
  isMonthClosed = false,
  nextMonthShortLabel,
  onOpenAccounts,
  onSelectLedgerAccount,
  onOpenAllocations,
  onOpenReceivables,
  onOpenBudgets,
  onSelectTransaction,
  onOpenCloseMonth,
}: InsightsOverviewTabProps) {
  const { palette } = useTheme();
  const selectedMonthName = getFullMonthName(selectedMonth.month);
  const selectedMonthFullLabel = getFullMonthLabel(selectedMonth);

  const savingsRatePct =
    summary.totalIncomePaise > 0
      ? Math.round((summary.savingsPaise / summary.totalIncomePaise) * 100)
      : null;

  const budgetBarPct = Math.min(100, Math.max(0, summary.budgetUtilizationPct ?? 0));
  const budgetBarColor =
    summary.budgetStatus === 'exceeded'
      ? palette.destructive
      : summary.budgetStatus === 'warning'
        ? palette.warning
        : palette.primary;

  const maxTrendPaise = useMemo(() => {
    let maxVal = 0;
    for (const pt of trendPoints) {
      if (pt.incomePaise > maxVal) {
        maxVal = pt.incomePaise;
      }
      if (pt.expensePaise > maxVal) {
        maxVal = pt.expensePaise;
      }
    }
    return maxVal;
  }, [trendPoints]);

  const creditLimitAggregate = useMemo(() => {
    let totalLimitPaise = 0;
    let totalDuePaise = 0;
    for (const card of ledgers.creditCards) {
      if (card.creditLimitPaise != null && card.creditLimitPaise > 0) {
        totalLimitPaise += card.creditLimitPaise;
        totalDuePaise += Math.max(0, -card.closingBalancePaise);
      }
    }
    if (totalLimitPaise <= 0) {
      return null;
    }
    return {
      totalLimitPaise,
      totalDuePaise,
      availablePaise: totalLimitPaise - totalDuePaise,
      utilizationPct: Math.max(0, Math.round((totalDuePaise / totalLimitPaise) * 100)),
    };
  }, [ledgers.creditCards]);

  const currentMonthSavingsPaise = allocationReport.unsweptSavingsPaise;
  const invMix = Math.max(0, investmentAllocationsPaise);
  const expBufMix = Math.max(0, expenseAndBufferAllocationsPaise);
  const savMix = Math.max(0, currentMonthSavingsPaise);
  const mixTotal = invMix + expBufMix + savMix;
  const invMixPct = mixTotal > 0 ? Math.round((invMix / mixTotal) * 100) : 0;
  const expBufMixPct = mixTotal > 0 ? Math.round((expBufMix / mixTotal) * 100) : 0;
  const savMixPct = mixTotal > 0 ? Math.max(0, 100 - invMixPct - expBufMixPct) : 0;

  const hasOtherWarning = ledgers.otherSourceSummary.transactionCount > 0;
  const hasMissingDirWarning = ledgers.missingTransferDirectionCount > 0;
  const hasReconWarning = reconciliation.status !== 'balanced';

  const creditUtilBarColor =
    creditLimitAggregate && creditLimitAggregate.utilizationPct >= 90
      ? palette.destructive
      : creditLimitAggregate && creditLimitAggregate.utilizationPct >= 75
        ? palette.warning
        : palette.primary;

  return (
    <View className="gap-3">
      {/* 1. Net Position & Reconciliation Hero (shared with Home Card 3) */}
      <NetPositionKpiCard
        selectedMonthLabel={selectedMonthFullLabel}
        reconciliation={reconciliation}
        investmentAllocationsPaise={investmentAllocationsPaise}
        expenseAndBufferAllocationsPaise={expenseAndBufferAllocationsPaise}
        currentMonthSavingsPaise={currentMonthSavingsPaise}
        onPressNetPosition={onOpenAllocations}
        onPressAccounts={onOpenAccounts}
        onPressReceivables={onOpenReceivables}
      />

      {/* 2. Needs Attention Banner(s) */}
      {hasOtherWarning || hasMissingDirWarning || hasReconWarning ? (
        <View className="gap-2">
          {hasOtherWarning ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Review unassigned Other transactions"
              onPress={() => onSelectLedgerAccount('src_other')}
              className="flex-row items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 active:opacity-80"
            >
              <AlertTriangle size={16} color={palette.warning} />
              <Text variant="caption" className="flex-1 text-foreground">
                {`${ledgers.otherSourceSummary.transactionCount} ${ledgers.otherSourceSummary.transactionCount === 1 ? 'entry' : 'entries'} under "Other" excluded from Bank & Cash totals. Tap to assign.`}
              </Text>
              <ChevronRight size={16} color={palette.warning} />
            </Pressable>
          ) : null}

          {hasMissingDirWarning ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fix transfers missing direction"
              onPress={() => {
                const first = ledgers.missingTransferDirectionTransactions[0];
                if (first) {
                  onSelectTransaction(first.id);
                }
              }}
              className="flex-row items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 active:opacity-80"
            >
              <AlertTriangle size={16} color={palette.warning} />
              <Text variant="caption" className="flex-1 text-foreground">
                {`${ledgers.missingTransferDirectionCount} ${ledgers.missingTransferDirectionCount === 1 ? 'transfer is' : 'transfers are'} missing an In/Out direction (₹0 impact). Tap to fix.`}
              </Text>
              <ChevronRight size={16} color={palette.warning} />
            </Pressable>
          ) : null}

          {hasReconWarning ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Inspect reconciliation gap"
              onPress={onOpenAllocations}
              className="flex-row items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 active:opacity-80"
            >
              <AlertTriangle size={16} color={palette.warning} />
              <Text variant="caption" tabular className="flex-1 text-foreground">
                {`${formatPaise(Math.abs(reconciliation.gapPaise), { round: true })} ${reconciliation.status === 'unallocated' ? 'unallocated vs Net Position' : 'over Net Position'}`}
              </Text>
              <ChevronRight size={16} color={palette.warning} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* 3. Monthly Cash Flow & Budget Summary */}
      <SectionCard
        title="Monthly Cash Flow"
        subtitle={selectedMonthFullLabel}
        icon={<BarChart3 size={16} color={palette.primary} />}
        compact
      >
        <View className="gap-2 pt-1">
          <View className="flex-row gap-2">
            <View className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-3 py-2.5">
              <View className="flex-row items-center gap-1">
                <ArrowDownLeft size={12} color={palette.success} />
                <Text variant="caption" numberOfLines={1}>
                  Income
                </Text>
              </View>
              <AmountText
                paise={summary.totalIncomePaise}
                round
                size="md"
                sign={summary.totalIncomePaise > 0 ? 'plus' : 'none'}
                tone={summary.totalIncomePaise > 0 ? 'income' : 'muted'}
              />
            </View>

            <View className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-3 py-2.5">
              <View className="flex-row items-center gap-1">
                <ArrowUpRight size={12} color={palette.destructive} />
                <Text variant="caption" numberOfLines={1}>
                  Total Spend
                </Text>
              </View>
              <AmountText
                paise={summary.netExpensePaise}
                round
                size="md"
                sign="none"
                tone={summary.netExpensePaise > 0 ? 'expense' : 'muted'}
              />
              <Text variant="caption" tabular numberOfLines={1} className="text-[11px]">
                {`Reg ${formatPaise(summary.regularNetExpensePaise, { abbreviate: true })} · OT ${formatPaise(summary.oneTimeNetExpensePaise, { abbreviate: true })}`}
              </Text>
            </View>
          </View>

          <View className="flex-row gap-2">
            <View className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-3 py-2.5">
              <View className="flex-row items-center gap-1">
                <TrendingUp size={12} color={palette.primary} />
                <Text variant="caption" numberOfLines={1}>
                  Investments
                </Text>
              </View>
              <AmountText
                paise={summary.totalInvestmentPaise}
                round
                size="md"
                sign="auto"
                tone={summary.totalInvestmentPaise < 0 ? 'income' : 'default'}
              />
            </View>

            <View className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-3 py-2.5">
              <View className="flex-row items-center gap-1">
                <Sparkles
                  size={12}
                  color={summary.savingsPaise < 0 ? palette.destructive : palette.success}
                />
                <Text variant="caption" numberOfLines={1}>
                  Net Savings
                </Text>
              </View>
              <AmountText
                paise={summary.savingsPaise}
                round
                size="md"
                sign="auto"
                tone={
                  summary.savingsPaise < 0
                    ? 'destructive'
                    : summary.savingsPaise > 0
                      ? 'income'
                      : 'muted'
                }
              />
              {savingsRatePct !== null ? (
                <Text variant="caption" tabular numberOfLines={1} className="text-[11px]">
                  {`${savingsRatePct}% savings rate`}
                </Text>
              ) : null}
            </View>
          </View>

          {summary.monthlyLimitPaise !== null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Configure monthly budgets"
              disabled={!canWrite}
              onPress={onOpenBudgets}
              className="mt-1 gap-1.5 rounded-xl border border-border bg-muted/40 px-3 py-2.5 active:opacity-80"
            >
              <View className="flex-row items-center justify-between gap-2">
                <Text variant="caption" className="font-medium text-foreground">
                  Operating Budget
                </Text>
                <View className="flex-row items-center gap-1">
                  <Text variant="caption" tabular className="font-semibold text-foreground">
                    {formatPaise(summary.monthlyLimitPaise, { round: true })}
                  </Text>
                  {canWrite ? <ChevronRight size={13} color={palette.mutedForeground} /> : null}
                </View>
              </View>
              <View className="h-2 w-full overflow-hidden rounded-full bg-muted">
                {budgetBarPct > 0 ? (
                  <View
                    style={{
                      width: `${Math.max(3, budgetBarPct)}%`,
                      backgroundColor: budgetBarColor,
                    }}
                    className="h-full rounded-full"
                  />
                ) : null}
              </View>
              <View className="flex-row items-center justify-between gap-2">
                <Text variant="caption" tabular>
                  {`${formatPaise(summary.regularNetExpensePaise, { round: true })} used (${summary.budgetUtilizationPct ?? 0}%)`}
                </Text>
                <Text
                  variant="caption"
                  tabular
                  className={
                    (summary.remainingBudgetPaise ?? 0) < 0
                      ? 'font-medium text-destructive'
                      : undefined
                  }
                >
                  {(summary.remainingBudgetPaise ?? 0) < 0
                    ? `Over ${formatPaise(Math.abs(summary.remainingBudgetPaise ?? 0), { round: true })}`
                    : `${formatPaise(summary.remainingBudgetPaise ?? 0, { round: true })} left`}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      </SectionCard>

      {/* 4. 6-Month Cash Flow Trend */}
      <SectionCard
        title="6-Month Trend"
        subtitle="Income vs expense"
        icon={<TrendingUp size={16} color={palette.primary} />}
        compact
        rightSlot={
          prevMonthExpenseDeltaPct !== null ? (
            <Badge
              label={`${prevMonthExpenseDeltaPct > 0 ? '+' : ''}${prevMonthExpenseDeltaPct}% MoM`}
              variant={
                prevMonthExpenseDeltaPct > 10
                  ? 'destructive'
                  : prevMonthExpenseDeltaPct < 0
                    ? 'success'
                    : 'default'
              }
            />
          ) : undefined
        }
      >
        {maxTrendPaise === 0 ? (
          <Text variant="caption" className="py-2">
            No income or expense history in the last 6 months yet.
          </Text>
        ) : (
          <View className="gap-3 pt-1">
            <View className="flex-row items-center gap-4">
              <View className="flex-row items-center gap-1.5">
                <View className="h-2.5 w-2.5 rounded-sm bg-success" />
                <Text variant="caption">Income</Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                <View className="h-2.5 w-2.5 rounded-sm bg-destructive" />
                <Text variant="caption">Expense</Text>
              </View>
            </View>

            <View className="flex-row items-end justify-between gap-1.5 pt-1">
              {trendPoints.map((pt) => {
                const isSelected = pt.monthKey === selectedMonth.monthKey;
                const incHeight =
                  pt.incomePaise > 0
                    ? Math.max(4, Math.round((pt.incomePaise / maxTrendPaise) * TREND_BAR_MAX_HEIGHT))
                    : 2;
                const expHeight =
                  pt.expensePaise > 0
                    ? Math.max(4, Math.round((pt.expensePaise / maxTrendPaise) * TREND_BAR_MAX_HEIGHT))
                    : 2;

                return (
                  <View
                    key={pt.monthKey}
                    className={`flex-1 items-center gap-1.5 rounded-xl px-1 py-2 ${
                      isSelected ? 'bg-muted' : ''
                    }`}
                  >
                    <View
                      style={{ height: TREND_BAR_MAX_HEIGHT }}
                      className="flex-row items-end justify-center gap-1"
                    >
                      <View
                        style={{
                          height: incHeight,
                          width: 9,
                          backgroundColor:
                            pt.incomePaise > 0 ? palette.success : palette.border,
                          opacity: isSelected ? 1 : 0.72,
                        }}
                        className="rounded-t-sm"
                      />
                      <View
                        style={{
                          height: expHeight,
                          width: 9,
                          backgroundColor:
                            pt.expensePaise > 0 ? palette.destructive : palette.border,
                          opacity: isSelected ? 1 : 0.72,
                        }}
                        className="rounded-t-sm"
                      />
                    </View>
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      className={
                        isSelected
                          ? 'text-[11px] font-semibold text-foreground'
                          : 'text-[11px] text-muted-foreground'
                      }
                    >
                      {pt.shortLabel}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </SectionCard>

      {/* 5a. Accounts Snapshot */}
      <SectionCard
        title="Accounts Snapshot"
        icon={<Landmark size={16} color={palette.primary} />}
        compact
        rightSlot={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View all accounts"
            onPress={onOpenAccounts}
            className="py-1 active:opacity-75"
          >
            <Text variant="caption" className="font-medium text-primary">
              View All
            </Text>
          </Pressable>
        }
      >
        <View className="gap-2.5 pt-1">
          <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption">Bank &amp; Cash</Text>
              <AmountText
                paise={ledgers.totalBankAndCashClosingPaise}
                round
                size="sm"
                sign="auto"
              />
            </View>
            <View className="mx-2 h-7 w-px bg-border" />
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption">Credit Cards</Text>
              <AmountText
                paise={ledgers.totalCreditCardClosingPaise}
                round
                size="sm"
                sign="auto"
                tone={
                  ledgers.totalCreditCardClosingPaise < 0
                    ? 'destructive'
                    : ledgers.totalCreditCardClosingPaise > 0
                      ? 'income'
                      : 'muted'
                }
              />
            </View>
          </View>

          {creditLimitAggregate ? (
            <View className="gap-1">
              <View className="flex-row items-center justify-between gap-2">
                <Text variant="caption" className="font-medium">
                  Credit Utilization
                </Text>
                <Text variant="caption" tabular>
                  {`${creditLimitAggregate.utilizationPct}% of ${formatPaise(creditLimitAggregate.totalLimitPaise, { round: true })}`}
                </Text>
              </View>
              <View className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                {creditLimitAggregate.utilizationPct > 0 ? (
                  <View
                    style={{
                      width: `${Math.max(3, Math.min(100, creditLimitAggregate.utilizationPct))}%`,
                      backgroundColor: creditUtilBarColor,
                    }}
                    className="h-full rounded-full"
                  />
                ) : null}
              </View>
              <Text variant="caption" tabular>
                {`Available to swipe: ${formatPaise(creditLimitAggregate.availablePaise, { round: true })}`}
              </Text>
            </View>
          ) : null}
        </View>
      </SectionCard>

      {/* 5b. Allocations Snapshot */}
      <SectionCard
        title="Allocations Snapshot"
        icon={<PiggyBank size={16} color={palette.primary} />}
        compact
        rightSlot={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View all allocations"
            onPress={onOpenAllocations}
            className="py-1 active:opacity-75"
          >
            <Text variant="caption" className="font-medium text-primary">
              View All
            </Text>
          </Pressable>
        }
      >
        <View className="gap-2.5 pt-1">
          {mixTotal > 0 ? (
            <View className="h-2.5 w-full flex-row overflow-hidden rounded-full bg-muted">
              {invMixPct > 0 ? (
                <View style={{ flex: invMixPct, backgroundColor: palette.primary }} />
              ) : null}
              {expBufMixPct > 0 ? (
                <View style={{ flex: expBufMixPct, backgroundColor: palette.warning }} />
              ) : null}
              {savMixPct > 0 ? (
                <View style={{ flex: savMixPct, backgroundColor: palette.success }} />
              ) : null}
            </View>
          ) : null}

          <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2 py-2">
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption" numberOfLines={1}>
                Investments
              </Text>
              <AmountText
                paise={investmentAllocationsPaise}
                abbreviate
                size="sm"
                sign="auto"
                tone={investmentAllocationsPaise < 0 ? 'destructive' : 'default'}
              />
            </View>
            <View className="mx-1.5 h-7 w-px bg-border" />
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption" numberOfLines={1}>
                Exp &amp; Buffer
              </Text>
              <AmountText
                paise={expenseAndBufferAllocationsPaise}
                abbreviate
                size="sm"
                sign="auto"
                tone={expenseAndBufferAllocationsPaise < 0 ? 'destructive' : 'default'}
              />
            </View>
            <View className="mx-1.5 h-7 w-px bg-border" />
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption" numberOfLines={1}>
                Savings
              </Text>
              <AmountText
                paise={currentMonthSavingsPaise}
                abbreviate
                size="sm"
                sign="auto"
                tone={
                  currentMonthSavingsPaise < 0
                    ? 'destructive'
                    : currentMonthSavingsPaise > 0
                      ? 'income'
                      : 'muted'
                }
              />
            </View>
          </View>
        </View>
      </SectionCard>

      {canWrite && onOpenCloseMonth && nextMonthShortLabel ? (
        <Button
          label={`${isMonthClosed ? 'Re-settle' : 'Settle'} ${selectedMonthName}`}
          variant="primary"
          leftIcon={<CalendarCheck2 size={16} color={palette.primaryForeground} />}
          onPress={onOpenCloseMonth}
        />
      ) : null}
    </View>
  );
}
