import {
  ChevronRight,
  Clock,
  CreditCard,
  Landmark,
  PiggyBank,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, Card, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import { type BudgetStatus, type MonthReconciliation } from '../domain';

import { BudgetRing } from './BudgetRing';

export interface NetPositionKpiCardProps {
  selectedMonthLabel: string;
  reconciliation: MonthReconciliation;
  investmentAllocationsPaise: number;
  expenseAndBufferAllocationsPaise: number;
  currentMonthSavingsPaise: number;
  onPressNetPosition?: () => void;
  onPressAccounts?: () => void;
  onPressReceivables?: () => void;
}

export function NetPositionKpiCard({
  selectedMonthLabel,
  reconciliation,
  investmentAllocationsPaise,
  expenseAndBufferAllocationsPaise,
  currentMonthSavingsPaise,
  onPressNetPosition,
  onPressAccounts,
  onPressReceivables,
}: NetPositionKpiCardProps) {
  const { palette } = useTheme();

  const allocatedPaise = reconciliation.totalAllocationsClosingPaise;
  const netPositionPaise = reconciliation.realNetPositionPaise;
  const allocationPct =
    netPositionPaise > 0 ? Math.round((Math.max(0, allocatedPaise) / netPositionPaise) * 100) : null;
  const allocationRingStatus: BudgetStatus =
    netPositionPaise <= 0
      ? 'unset'
      : reconciliation.status === 'balanced'
        ? 'ok'
        : reconciliation.status === 'unallocated'
          ? 'warning'
          : 'exceeded';

  return (
    <Card className="justify-between gap-2.5 p-3.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open allocations and reconciliation"
        disabled={!onPressNetPosition}
        onPress={onPressNetPosition}
        className="flex-row items-center gap-4 active:opacity-85"
      >
        <BudgetRing
          percentage={allocationPct}
          status={allocationRingStatus}
          size={78}
          accessibilityLabel={
            allocationPct === null
              ? 'Net position not positive'
              : `${allocationPct} percent of net position allocated`
          }
        />

        <View className="flex-1 gap-1">
          <View className="flex-row items-center justify-between">
            <Text variant="caption" className="font-medium">
              Net Position
            </Text>
            <View className="flex-row items-center gap-1">
              <Text variant="caption" className="font-medium">
                {selectedMonthLabel}
              </Text>
              {onPressNetPosition ? (
                <ChevronRight size={15} color={palette.mutedForeground} />
              ) : null}
            </View>
          </View>

          <View className="flex-row flex-wrap items-baseline gap-1.5">
            <AmountText
              paise={allocatedPaise}
              round
              size="hero"
              sign="auto"
              tone={allocatedPaise < 0 ? 'destructive' : 'default'}
            />
            <Text tabular className="text-[15px] font-medium leading-6 text-muted-foreground">
              / {formatPaise(netPositionPaise, { round: true })}
            </Text>
          </View>

          <Text
            variant="caption"
            tabular
            className={
              reconciliation.status === 'balanced'
                ? 'font-medium text-success'
                : reconciliation.status === 'unallocated'
                  ? 'font-medium text-warning'
                  : 'font-medium text-destructive'
            }
          >
            {reconciliation.status === 'balanced'
              ? `Balanced · ${selectedMonthLabel}`
              : reconciliation.status === 'unallocated'
                ? `Under-allocated: ${formatPaise(reconciliation.gapPaise, { round: true })}`
                : `Over-allocated: ${formatPaise(Math.abs(reconciliation.gapPaise), { round: true })}`}
          </Text>
        </View>
      </Pressable>

      <View className="gap-2">
        {/* Row 1 (Denominator = Real Net Position): Bank & Cash | Cards | Receivables */}
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open accounts ledger"
            disabled={!onPressAccounts}
            onPress={onPressAccounts}
            className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
          >
            <View className="flex-row items-center gap-1">
              <Landmark size={11} color={palette.primary} />
              <Text variant="caption" numberOfLines={1} className="shrink text-[11px] leading-4">
                Bank &amp; Cash
              </Text>
            </View>
            <AmountText
              paise={reconciliation.bankAndCashClosingPaise}
              abbreviate
              size="sm"
              sign="auto"
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open credit card accounts"
            disabled={!onPressAccounts}
            onPress={onPressAccounts}
            className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
          >
            <View className="flex-row items-center gap-1">
              <CreditCard
                size={11}
                color={
                  reconciliation.creditCardsSignedClosingPaise < 0
                    ? palette.destructive
                    : palette.primary
                }
              />
              <Text variant="caption" numberOfLines={1} className="shrink text-[11px] leading-4">
                Cards
              </Text>
            </View>
            <AmountText
              paise={reconciliation.creditCardsSignedClosingPaise}
              abbreviate
              size="sm"
              sign="auto"
              tone={
                reconciliation.creditCardsSignedClosingPaise < 0
                  ? 'destructive'
                  : reconciliation.creditCardsSignedClosingPaise > 0
                    ? 'income'
                    : 'muted'
              }
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open pending receivables"
            disabled={!onPressReceivables}
            onPress={onPressReceivables}
            className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
          >
            <View className="flex-row items-center gap-1">
              <Clock size={11} color={palette.primary} />
              <Text variant="caption" numberOfLines={1} className="shrink text-[11px] leading-4">
                Receivables
              </Text>
            </View>
            <AmountText
              paise={reconciliation.pendingReceivablesPaise}
              abbreviate
              size="sm"
              sign={reconciliation.pendingReceivablesPaise > 0 ? 'plus' : 'none'}
              tone={reconciliation.pendingReceivablesPaise > 0 ? 'income' : 'muted'}
            />
          </Pressable>
        </View>

        {/* Row 2 (Numerator = Total Allocations): Investments | Exp & Buffer | Savings */}
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open investment allocations"
            disabled={!onPressNetPosition}
            onPress={onPressNetPosition}
            className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
          >
            <View className="flex-row items-center gap-1">
              <TrendingUp size={11} color={palette.primary} />
              <Text variant="caption" numberOfLines={1} className="shrink text-[11px] leading-4">
                Investments
              </Text>
            </View>
            <AmountText
              paise={investmentAllocationsPaise}
              abbreviate
              size="sm"
              sign="auto"
              tone={investmentAllocationsPaise < 0 ? 'destructive' : 'default'}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open expense and buffer allocations"
            disabled={!onPressNetPosition}
            onPress={onPressNetPosition}
            className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
          >
            <View className="flex-row items-center gap-1">
              <PiggyBank size={11} color={palette.primary} />
              <Text variant="caption" numberOfLines={1} className="shrink text-[11px] leading-4">
                Exp &amp; Buffer
              </Text>
            </View>
            <AmountText
              paise={expenseAndBufferAllocationsPaise}
              abbreviate
              size="sm"
              sign="auto"
              tone={expenseAndBufferAllocationsPaise < 0 ? 'destructive' : 'default'}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open current month savings"
            disabled={!onPressNetPosition}
            onPress={onPressNetPosition}
            className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
          >
            <View className="flex-row items-center gap-1">
              <Sparkles size={11} color={palette.success} />
              <Text variant="caption" numberOfLines={1} className="shrink text-[11px] leading-4">
                Savings
              </Text>
            </View>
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
                    : 'default'
              }
            />
          </Pressable>
        </View>
      </View>
    </Card>
  );
}
