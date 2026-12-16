import {
  ArrowUpRight,
  Ban,
  ChevronLeft,
  ChevronRight,
  Clock,
  TrendingUp,
} from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';

import { AmountText, Card, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import { type MonthlySummary, resolveBudgetStatus } from '../domain';

import { BudgetRing } from './BudgetRing';

export interface HomeKpiCarouselProps {
  summary: MonthlySummary;
  selectedMonthLabel: string;
  pendingReceivablesPaise: number;
  safeToSpendPerDayPaise: number | null;
  canWrite: boolean;
  onPressBudget: () => void;
  onPressReceivables?: () => void;
}

export function HomeKpiCarousel({
  summary,
  selectedMonthLabel,
  pendingReceivablesPaise,
  safeToSpendPerDayPaise,
  canWrite,
  onPressBudget,
  onPressReceivables,
}: HomeKpiCarouselProps) {
  const { palette } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState<0 | 1>(0);

  const pageWidth = measuredWidth ?? Math.max(280, windowWidth - 32);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== measuredWidth) {
      setMeasuredWidth(nextWidth);
    }
  };

  const handleMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const safeWidth = Math.max(1, pageWidth);
    const nextPage = Math.round(event.nativeEvent.contentOffset.x / safeWidth);
    setActiveIndex(nextPage >= 1 ? 1 : 0);
  };

  const scrollToCard = (index: 0 | 1) => {
    setActiveIndex(index);
    scrollRef.current?.scrollTo({ x: index * pageWidth, animated: true });
  };

  const isOverBudget = (summary.remainingBudgetPaise ?? 0) < 0;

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
        <View className="flex-row items-center gap-1">
          <Clock size={12} color={palette.primary} />
          <Text variant="caption" numberOfLines={1}>
            Receivables
          </Text>
        </View>
        <View className="flex-row items-center gap-0.5">
          <View className="rounded-full bg-primary-soft px-1.5 py-0.5">
            <Text className="text-[10px] font-semibold leading-3 text-primary">All-Time</Text>
          </View>
          {onPressReceivables ? <ChevronRight size={12} color={palette.mutedForeground} /> : null}
        </View>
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
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          style={{ width: pageWidth }}
          contentContainerStyle={{ alignItems: 'stretch' }}
          onMomentumScrollEnd={handleMomentumScrollEnd}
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
                          / {formatPaise(incomePaise, { round: true, spaced: true })}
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
                          ? `Deficit: ${formatPaise(Math.abs(summary.savingsPaise), { round: true, spaced: true })}`
                          : `Savings: ${formatPaise(summary.savingsPaise, { round: true, spaced: true })}`}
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
                {/* Row 1: Expenses | Investments */}
                <View className="flex-row gap-2">
                  <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                    <View className="flex-row items-center gap-1">
                      <ArrowUpRight size={12} color={palette.destructive} />
                      <Text variant="caption" numberOfLines={1}>
                        Expenses
                      </Text>
                    </View>
                    <AmountText paise={summary.netExpensePaise} abbreviate size="md" sign="none" />
                  </View>

                  <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                    <View className="flex-row items-center gap-1">
                      <TrendingUp size={12} color={palette.primary} />
                      <Text variant="caption" numberOfLines={1}>
                        Investments
                      </Text>
                    </View>
                    <AmountText
                      paise={summary.totalInvestmentPaise}
                      abbreviate
                      size="md"
                      sign="auto"
                      tone={summary.totalInvestmentPaise < 0 ? 'income' : 'default'}
                    />
                    {summary.investmentReceivedPaise > 0 ? (
                      <Text variant="caption" tabular numberOfLines={1} className="text-[11px]">
                        {`Sent ${formatPaise(summary.investmentSentPaise, { abbreviate: true })} · Recv ${formatPaise(summary.investmentReceivedPaise, { abbreviate: true })}`}
                      </Text>
                    ) : null}
                  </View>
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
                          / {formatPaise(summary.monthlyLimitPaise, { round: true, spaced: true })}
                        </Text>
                      </View>
                      <Text
                        variant="caption"
                        tabular
                        className={
                          isOverBudget
                            ? 'font-medium text-destructive'
                            : safeToSpendPerDayPaise !== null
                              ? 'font-medium text-foreground'
                              : 'font-medium text-success'
                        }
                      >
                        {isOverBudget
                          ? `Over by ${formatPaise(Math.abs(summary.remainingBudgetPaise ?? 0), { round: true, spaced: true })}`
                          : safeToSpendPerDayPaise !== null
                            ? `Safe spend: ${formatPaise(safeToSpendPerDayPaise, { round: true, spaced: true })}/day`
                            : `Within limit · ${selectedMonthLabel}`}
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
                  <Text variant="caption" numberOfLines={1}>
                    {isOverBudget ? 'Over' : 'Remaining'}
                  </Text>
                  {summary.remainingBudgetPaise !== null ? (
                    <AmountText
                      paise={Math.abs(summary.remainingBudgetPaise)}
                      abbreviate
                      size="md"
                      sign="none"
                      tone={isOverBudget ? 'destructive' : 'default'}
                    />
                  ) : (
                    <Text variant="caption" className="text-[15px] leading-6">
                      —
                    </Text>
                  )}
                </View>

                <View className="flex-1 gap-0.5 rounded-xl bg-muted px-2.5 py-2">
                  <Text variant="caption" numberOfLines={1}>
                    One-Time
                  </Text>
                  <AmountText
                    paise={summary.oneTimeNetExpensePaise}
                    abbreviate
                    size="md"
                    sign="none"
                  />
                </View>
              </View>
            </Card>
          </View>
        </ScrollView>

        {activeIndex === 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous card: Real Cash Flow"
            hitSlop={8}
            onPress={() => scrollToCard(0)}
            style={{
              position: 'absolute',
              left: 4,
              top: '50%',
              width: 34,
              height: 34,
              transform: [{ translateY: -17 }],
              elevation: 4,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.14,
              shadowRadius: 4,
            }}
            className="items-center justify-center rounded-full border border-border bg-card active:opacity-80"
          >
            <ChevronLeft size={19} strokeWidth={2.2} color={palette.primary} />
          </Pressable>
        ) : null}

        {activeIndex === 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next card: Operating Budget"
            hitSlop={8}
            onPress={() => scrollToCard(1)}
            style={{
              position: 'absolute',
              right: 4,
              top: '50%',
              width: 34,
              height: 34,
              transform: [{ translateY: -17 }],
              elevation: 4,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.14,
              shadowRadius: 4,
            }}
            className="items-center justify-center rounded-full border border-border bg-card active:opacity-80"
          >
            <ChevronRight size={19} strokeWidth={2.2} color={palette.primary} />
          </Pressable>
        ) : null}
      </View>

      {/* Pagination dots */}
      <View className="flex-row items-center justify-center gap-1.5">
        {([0, 1] as const).map((index) => {
          const isActive = activeIndex === index;
          return (
            <Pressable
              key={index}
              accessibilityRole="button"
              accessibilityLabel={
                index === 0 ? 'Show Real Cash Flow card' : 'Show Operating Budget card'
              }
              hitSlop={8}
              onPress={() => scrollToCard(index)}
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
    </View>
  );
}
