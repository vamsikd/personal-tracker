import {
  ArrowUpRight,
  Ban,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Landmark,
  PiggyBank,
  Sparkles,
  Tag,
  TrendingUp,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  useWindowDimensions,
  View,
} from 'react-native';

import { AmountText, Card, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import {
  type BudgetStatus,
  isOneTimeCategory,
  type MonthlySummary,
  type MonthReconciliation,
  ONE_TIME_CATEGORY_ID,
  resolveBudgetStatus,
} from '../domain';

import { BudgetRing } from './BudgetRing';
import { CATEGORY_ICON_MAP, getCategorySwatch } from './categoryVisuals';

type KpiCardIndex = 0 | 1 | 2;

export interface HomeKpiCarouselProps {
  summary: MonthlySummary;
  selectedMonthLabel: string;
  pendingReceivablesPaise: number;
  safeToSpendPerDayPaise: number | null;
  reconciliation: MonthReconciliation;
  investmentAllocationsPaise: number;
  expenseAndBufferAllocationsPaise: number;
  currentMonthSavingsPaise: number;
  canWrite: boolean;
  onPressBudget: () => void;
  onPressReceivables?: () => void;
  onPressNetPosition?: () => void;
  onPressAccounts?: () => void;
  onPressCategory?: (categoryId: string) => void;
  onPressInvestments?: () => void;
}

export function HomeKpiCarousel({
  summary,
  selectedMonthLabel,
  pendingReceivablesPaise,
  safeToSpendPerDayPaise,
  reconciliation,
  investmentAllocationsPaise,
  expenseAndBufferAllocationsPaise,
  currentMonthSavingsPaise,
  canWrite,
  onPressBudget,
  onPressReceivables,
  onPressNetPosition,
  onPressAccounts,
  onPressCategory,
  onPressInvestments,
}: HomeKpiCarouselProps) {
  const { palette, resolvedTheme } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState<KpiCardIndex>(0);
  const [translateX] = useState(() => new Animated.Value(0));

  const pageWidth = measuredWidth ?? Math.max(280, windowWidth - 32);

  const animateToCard = (index: KpiCardIndex) => {
    setActiveIndex(index);
    Animated.timing(translateX, {
      toValue: -index * pageWidth,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== measuredWidth) {
      setMeasuredWidth(nextWidth);
      translateX.setValue(-activeIndex * nextWidth);
    }
  };

  const panResponder = useMemo(() => {
    const finishDrag = (dx: number, vx: number) => {
      const threshold = Math.min(24, pageWidth * 0.08);
      let nextIdx: KpiCardIndex = activeIndex;
      if ((dx < -threshold || vx < -0.25) && activeIndex < 2) {
        nextIdx = (activeIndex + 1) as KpiCardIndex;
      } else if ((dx > threshold || vx > 0.25) && activeIndex > 0) {
        nextIdx = (activeIndex - 1) as KpiCardIndex;
      }
      setActiveIndex(nextIdx);
      Animated.timing(translateX, {
        toValue: -nextIdx * pageWidth,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    };

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) =>
        Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderGrant: () => {
        translateX.stopAnimation();
      },
      onPanResponderMove: (_evt, g) => {
        const baseX = -activeIndex * pageWidth;
        const atStartEdge = activeIndex === 0 && g.dx > 0;
        const atEndEdge = activeIndex === 2 && g.dx < 0;
        const dampedDx = atStartEdge || atEndEdge ? g.dx * 0.35 : g.dx;
        translateX.setValue(baseX + dampedDx);
      },
      onPanResponderRelease: (_evt, g) => {
        finishDrag(g.dx, g.vx);
      },
      onPanResponderTerminate: (_evt, g) => {
        finishDrag(g.dx, g.vx);
      },
    });
  }, [activeIndex, pageWidth, translateX]);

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

  const isOverBudget = (summary.remainingBudgetPaise ?? 0) < 0;
  const topOperatingCategories = summary.categoryBreakdown
    .filter((item) => !isOneTimeCategory(item.categoryId))
    .slice(0, 3);

  const outflowAllocatedPaise = Math.max(
    0,
    summary.netExpensePaise + summary.totalInvestmentPaise,
  );
  const incomePaise = summary.totalIncomePaise;
  const cashFlowPct =
    incomePaise > 0 ? Math.round((outflowAllocatedPaise / incomePaise) * 100) : null;
  const cashFlowStatus = resolveBudgetStatus(
    outflowAllocatedPaise,
    incomePaise > 0 ? incomePaise : null,
    summary.warningThresholdPct,
  );

  const receivablesTileContent = (
    <>
      <View className="flex-row items-center justify-between gap-1">
        <View className="min-w-0 flex-1 flex-row items-center gap-1">
          <View className="shrink-0">
            <Clock size={12} color={palette.primary} />
          </View>
          <Text variant="caption" numberOfLines={1} className="shrink">
            Receivables
          </Text>
        </View>
        {onPressReceivables ? (
          <View className="shrink-0">
            <ChevronRight size={12} color={palette.mutedForeground} />
          </View>
        ) : null}
      </View>
      <AmountText
        paise={pendingReceivablesPaise}
        abbreviate
        size="md"
        sign="none"
        tone={pendingReceivablesPaise > 0 ? 'default' : 'muted'}
      />
    </>
  );

  return (
    <View className="gap-2" onLayout={handleLayout}>
      <View className="relative">
        <View
          style={{ width: pageWidth, overflow: 'hidden' }}
          {...panResponder.panHandlers}
        >
          <Animated.View
            style={{
              flexDirection: 'row',
              alignItems: 'stretch',
              width: pageWidth * 3,
              transform: [{ translateX }],
            }}
          >
        {/* Card 1 — Real Cash Flow (Default) */}
        <View style={{ width: pageWidth }}>
          <Card className="justify-between gap-2.5 p-3.5" style={{ flexGrow: 1 }}>
              <View className="flex-row items-center gap-4">
                <BudgetRing
                  percentage={cashFlowPct}
                  status={cashFlowStatus}
                  size={78}
                  accessibilityLabel={
                    cashFlowPct === null
                      ? `No income recorded in ${selectedMonthLabel}`
                      : `${cashFlowPct} percent of monthly income allocated to expenses and investments`
                  }
                />

                <View className="flex-1 gap-1">
                  <View className="flex-row items-center justify-between">
                    <Text variant="caption" className="font-medium">
                      Real Cash Flow
                    </Text>
                    <Text variant="caption" className="font-medium">
                      {selectedMonthLabel}
                    </Text>
                  </View>

                  {incomePaise > 0 ? (
                    <>
                      <View className="flex-row flex-wrap items-baseline gap-1.5">
                        <AmountText
                          paise={outflowAllocatedPaise}
                          round
                          size="hero"
                          sign="none"
                        />
                        <Text
                          tabular
                          className="text-[15px] font-medium leading-6 text-muted-foreground"
                        >
                          / {formatPaise(incomePaise, { round: true })}
                        </Text>
                      </View>
                      <Text
                        variant="caption"
                        tabular
                        className={
                          summary.savingsPaise < 0
                            ? 'font-medium text-destructive'
                            : 'font-medium text-success'
                        }
                      >
                        {summary.savingsPaise < 0
                          ? `Deficit: ${formatPaise(Math.abs(summary.savingsPaise), { round: true })}`
                          : `Savings: ${formatPaise(summary.savingsPaise, { round: true })}`}
                      </Text>
                    </>
                  ) : (
                    <>
                      <AmountText
                        paise={outflowAllocatedPaise}
                        round
                        size="hero"
                        sign="none"
                      />
                      <Text variant="caption">
                        {`No income recorded in ${selectedMonthLabel}`}
                      </Text>
                    </>
                  )}
                </View>
              </View>

              <View className="gap-2">
                {/* Row 1: Budget Exp | One-Time | Investments */}
                <View className="flex-row gap-2">
                  <View className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2">
                    <View className="flex-row items-center gap-1">
                      <View className="shrink-0">
                        <ArrowUpRight size={11} color={palette.destructive} />
                      </View>
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        className="shrink text-[11px] leading-4"
                      >
                        Budget Expenses
                      </Text>
                    </View>
                    <AmountText
                      paise={summary.regularNetExpensePaise}
                      abbreviate
                      size="sm"
                      sign="none"
                    />
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Open One-Time expenses breakdown"
                    disabled={!onPressCategory}
                    onPress={() => onPressCategory?.(ONE_TIME_CATEGORY_ID)}
                    className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
                  >
                    <View className="flex-row items-center justify-between gap-0.5">
                      <View className="min-w-0 flex-1 flex-row items-center gap-1">
                        <View className="shrink-0">
                          <Sparkles size={11} color={palette.primary} />
                        </View>
                        <Text
                          variant="caption"
                          numberOfLines={1}
                          className="shrink text-[11px] leading-4"
                        >
                          One-Time
                        </Text>
                      </View>
                      {onPressCategory ? (
                        <View className="shrink-0">
                          <ChevronRight size={11} color={palette.mutedForeground} />
                        </View>
                      ) : null}
                    </View>
                    <AmountText
                      paise={summary.oneTimeNetExpensePaise}
                      abbreviate
                      size="sm"
                      sign="none"
                    />
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Open Investments breakdown"
                    disabled={!onPressInvestments}
                    onPress={onPressInvestments}
                    className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
                  >
                    <View className="flex-row items-center justify-between gap-0.5">
                      <View className="min-w-0 flex-1 flex-row items-center gap-1">
                        <View className="shrink-0">
                          <TrendingUp size={11} color={palette.primary} />
                        </View>
                        <Text
                          variant="caption"
                          numberOfLines={1}
                          className="shrink text-[11px] leading-4"
                        >
                          Investments
                        </Text>
                      </View>
                      {onPressInvestments ? (
                        <View className="shrink-0">
                          <ChevronRight size={11} color={palette.mutedForeground} />
                        </View>
                      ) : null}
                    </View>
                    <AmountText
                      paise={summary.totalInvestmentPaise}
                      abbreviate
                      size="sm"
                      sign="auto"
                      tone={summary.totalInvestmentPaise < 0 ? 'income' : 'default'}
                    />
                    {summary.investmentReceivedPaise > 0 ? (
                      <Text variant="caption" tabular numberOfLines={1} className="text-[10px]">
                        {`Sent ${formatPaise(summary.investmentSentPaise, { abbreviate: true })} · Recv ${formatPaise(summary.investmentReceivedPaise, { abbreviate: true })}`}
                      </Text>
                    ) : null}
                  </Pressable>
                </View>

                {/* Row 2: Receivables (All-Time) | Written Off (Selected Month) */}
                <View className="flex-row gap-2">
                  {onPressReceivables ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Open pending receivables"
                      onPress={onPressReceivables}
                      className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2 active:opacity-80"
                    >
                      {receivablesTileContent}
                    </Pressable>
                  ) : (
                    <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                      {receivablesTileContent}
                    </View>
                  )}

                  <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                    <View className="flex-row items-center gap-1">
                      <Ban
                        size={12}
                        color={
                          summary.writtenOffPaise > 0
                            ? palette.warning
                            : palette.mutedForeground
                        }
                      />
                      <Text variant="caption" numberOfLines={1}>
                        Written Off
                      </Text>
                    </View>
                    <AmountText
                      paise={summary.writtenOffPaise}
                      abbreviate
                      size="md"
                      sign="none"
                      tone={summary.writtenOffPaise > 0 ? 'destructive' : 'muted'}
                    />
                  </View>
                </View>
              </View>
            </Card>
          </View>

          {/* Card 2 — Operating Budget */}
          <View style={{ width: pageWidth }}>
            <Card className="justify-between gap-2.5 p-3.5" style={{ flexGrow: 1 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Operating budget overview"
                disabled={!canWrite}
                onPress={onPressBudget}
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
                      Operating Budget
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
                          / {formatPaise(summary.monthlyLimitPaise, { round: true })}
                        </Text>
                      </View>
                      <Text
                        variant="caption"
                        tabular
                        className={
                          isOverBudget
                            ? 'font-medium text-destructive'
                            : 'font-medium text-success'
                        }
                      >
                        {isOverBudget
                          ? `Over by ${formatPaise(Math.abs(summary.remainingBudgetPaise ?? 0), { round: true })}`
                          : `Remaining: ${formatPaise(summary.remainingBudgetPaise ?? 0, { round: true })}`}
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

              <View className="gap-2">
                {/* Row 1: Top 3 Categories */}
                <View className="flex-row gap-2">
                  {([0, 1, 2] as const).map((slotIndex) => {
                    const cat = topOperatingCategories[slotIndex];
                    if (!cat) {
                      return (
                        <View
                          key={`empty-${slotIndex}`}
                          className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2"
                        >
                          <Text
                            variant="caption"
                            numberOfLines={1}
                            className="shrink text-[11px] leading-4 text-muted-foreground"
                          >
                            —
                          </Text>
                          <Text
                            variant="caption"
                            className="text-[13px] font-semibold leading-5 text-muted-foreground"
                          >
                            —
                          </Text>
                        </View>
                      );
                    }
                    const IconComp = CATEGORY_ICON_MAP[cat.icon] ?? Tag;
                    const swatch = getCategorySwatch(cat.colorToken, resolvedTheme);
                    return (
                      <Pressable
                        key={cat.categoryId}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${cat.categoryName} breakdown`}
                        disabled={!onPressCategory}
                        onPress={() => onPressCategory?.(cat.categoryId)}
                        className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2 py-2 active:opacity-80"
                      >
                        <View className="flex-row items-center justify-between gap-0.5">
                          <View className="min-w-0 flex-1 flex-row items-center gap-1">
                            <View className="shrink-0">
                              <IconComp size={11} color={swatch.fg} />
                            </View>
                            <Text
                              variant="caption"
                              numberOfLines={1}
                              className="shrink text-[11px] leading-4"
                            >
                              {cat.categoryName}
                            </Text>
                          </View>
                          {onPressCategory ? (
                            <View className="shrink-0">
                              <ChevronRight size={11} color={palette.mutedForeground} />
                            </View>
                          ) : null}
                        </View>
                        <AmountText paise={cat.amountPaise} abbreviate size="sm" sign="none" />
                      </Pressable>
                    );
                  })}
                </View>

                {/* Row 2: Safe to Spend / Day | One-Time */}
                <View className="flex-row gap-2">
                  <View className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                    <View className="flex-row items-center gap-1">
                      <Clock size={12} color={palette.primary} />
                      <Text variant="caption" numberOfLines={1} className="shrink">
                        Safe to Spend / Day
                      </Text>
                    </View>
                    {safeToSpendPerDayPaise !== null ? (
                      <AmountText
                        paise={safeToSpendPerDayPaise}
                        abbreviate
                        size="md"
                        sign="none"
                        tone={isOverBudget ? 'destructive' : 'default'}
                      />
                    ) : (
                      <Text variant="caption" className="text-[15px] leading-6 text-muted-foreground">
                        —
                      </Text>
                    )}
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Open One-Time expenses breakdown"
                    disabled={!onPressCategory}
                    onPress={() => onPressCategory?.(ONE_TIME_CATEGORY_ID)}
                    className="min-w-0 flex-1 basis-0 gap-0.5 rounded-xl bg-muted px-2.5 py-2 active:opacity-80"
                  >
                    <View className="flex-row items-center justify-between gap-1">
                      <View className="min-w-0 flex-1 flex-row items-center gap-1">
                        <Sparkles size={12} color={palette.primary} />
                        <Text variant="caption" numberOfLines={1} className="shrink">
                          One-Time
                        </Text>
                      </View>
                      {onPressCategory ? (
                        <ChevronRight size={12} color={palette.mutedForeground} />
                      ) : null}
                    </View>
                    <AmountText
                      paise={summary.oneTimeNetExpensePaise}
                      abbreviate
                      size="md"
                      sign="none"
                    />
                  </Pressable>
                </View>
              </View>
            </Card>
          </View>

          {/* Card 3 — Net Position */}
          <View style={{ width: pageWidth }}>
            <Card className="justify-between gap-2.5 p-3.5" style={{ flexGrow: 1 }}>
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
                    <Text
                      tabular
                      className="text-[15px] font-medium leading-6 text-muted-foreground"
                    >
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
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        className="shrink text-[11px] leading-4"
                      >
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
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        className="shrink text-[11px] leading-4"
                      >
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
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        className="shrink text-[11px] leading-4"
                      >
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
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        className="shrink text-[11px] leading-4"
                      >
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
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        className="shrink text-[11px] leading-4"
                      >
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
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        className="shrink text-[11px] leading-4"
                      >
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
          </View>
          </Animated.View>
        </View>

      </View>

      {/* Pagination controls */}
      <View className="flex-row items-center justify-center gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            activeIndex === 1
              ? 'Previous card: Real Cash Flow'
              : 'Previous card: Operating Budget'
          }
          disabled={activeIndex === 0}
          hitSlop={8}
          onPress={() => animateToCard((activeIndex - 1) as KpiCardIndex)}
          className={
            activeIndex === 0
              ? 'h-6 w-6 items-center justify-center rounded-full opacity-25'
              : 'h-6 w-6 items-center justify-center rounded-full active:opacity-70'
          }
        >
          <ChevronLeft size={16} color={palette.mutedForeground} />
        </Pressable>

        <View className="flex-row items-center justify-center gap-1.5">
          {([0, 1, 2] as const).map((index) => {
            const isActive = activeIndex === index;
            return (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={
                  index === 0
                    ? 'Show Real Cash Flow card'
                    : index === 1
                      ? 'Show Operating Budget card'
                      : 'Show Net Position card'
                }
                hitSlop={8}
                onPress={() => animateToCard(index)}
                className="py-0.5"
              >
                <View
                  className={
                    isActive
                      ? 'h-1.5 w-5 rounded-full bg-primary'
                      : 'h-1.5 w-1.5 rounded-full bg-muted-foreground/40'
                  }
                />
              </Pressable>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            activeIndex === 0
              ? 'Next card: Operating Budget'
              : 'Next card: Net Position'
          }
          disabled={activeIndex === 2}
          hitSlop={8}
          onPress={() => animateToCard((activeIndex + 1) as KpiCardIndex)}
          className={
            activeIndex === 2
              ? 'h-6 w-6 items-center justify-center rounded-full opacity-25'
              : 'h-6 w-6 items-center justify-center rounded-full active:opacity-70'
          }
        >
          <ChevronRight size={16} color={palette.mutedForeground} />
        </Pressable>
      </View>
    </View>
  );
}
