import { Layers, PieChart, TrendingUp } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/feedback';
import { AmountText, SectionCard, Separator, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import {
  type CategoryRolloverReport,
  compareExpensesByRecency,
  type Expense,
  type ExpenseCategory,
  isOneTimeCategory,
  ONE_TIME_CATEGORY_ID,
} from '../domain';

import { CategoryBadge, getBudgetStatusColor, getCategorySwatch } from './categoryVisuals';
import { BreakdownDrilldownView, RolloverListRow } from './SpendBreakdownRow';

export type CategoryDrilldown =
  | { kind: 'regular'; categoryId: string }
  | { kind: 'investments'; categoryId?: string | null }
  | { kind: 'one_time'; subcategory?: string | null }
  | null;

export function resolveInitialCategoryDrilldown(
  categoryId: string | undefined,
): CategoryDrilldown {
  if (!categoryId) {
    return null;
  }
  if (categoryId === 'investments') {
    return { kind: 'investments', categoryId: null };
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
    text: `${signPrefix}${formatPaise(Math.abs(paise), { round: true })}`,
    toneClass: isNegative ? 'text-destructive' : 'text-success',
  };
}

export interface CategoriesBreakdownTabProps {
  periodLabel: string;
  rollover: CategoryRolloverReport;
  monthExpenses: readonly Expense[];
  categoryById: ReadonlyMap<string, ExpenseCategory>;
  categoryDrilldown: CategoryDrilldown;
  onSelectDrilldown: (next: CategoryDrilldown) => void;
  onSelectTransaction: (expenseId: string) => void;
}

export function CategoriesBreakdownTab({
  periodLabel,
  rollover,
  monthExpenses,
  categoryById,
  categoryDrilldown,
  onSelectDrilldown,
  onSelectTransaction,
}: CategoriesBreakdownTabProps) {
  const { palette, resolvedTheme } = useTheme();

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
    return monthExpenses
      .filter(
        (item) =>
          (item.type === 'expense' || (item.type === 'refund' && !item.linkedTransactionId)) &&
          item.categoryId === categoryDrilldown.categoryId,
      )
      .sort(compareExpensesByRecency);
  }, [categoryDrilldown, monthExpenses]);

  const selectedInvestmentTransactions = useMemo(() => {
    if (categoryDrilldown?.kind !== 'investments') {
      return [];
    }
    const filterCatId = categoryDrilldown.categoryId ?? null;
    return monthExpenses
      .filter(
        (item) =>
          item.type === 'investment' && (!filterCatId || item.categoryId === filterCatId),
      )
      .sort(compareExpensesByRecency);
  }, [categoryDrilldown, monthExpenses]);

  const selectedOneTimeTransactions = useMemo(() => {
    if (categoryDrilldown?.kind !== 'one_time') {
      return [];
    }
    const filterSub = categoryDrilldown.subcategory ?? null;
    return monthExpenses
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
  }, [categoryDrilldown, monthExpenses]);

  if (categoryDrilldown?.kind === 'regular' && selectedRegularItem) {
    const swatch = getCategorySwatch(selectedRegularItem.colorToken, resolvedTheme);
    const isBudgeted = selectedRegularItem.budgetPaise !== null;
    const barColor = isBudgeted
      ? getBudgetStatusColor(selectedRegularItem.status, palette)
      : swatch.fg;

    return (
      <BreakdownDrilldownView
        backLabel="All Categories"
        onBack={() => onSelectDrilldown(null)}
        summary={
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
                ? `${formatTxnCount(selectedRegularItem.transactionCount)} · Budget ${formatPaise(selectedRegularItem.budgetPaise ?? 0, { round: true })}`
                : `${formatTxnCount(selectedRegularItem.transactionCount)} · Unbudgeted`
            }
            actualPaise={selectedRegularItem.actualPaise}
            netBalancePaise={selectedRegularItem.netBalancePaise}
            netFallbackLabel="Unbudgeted"
            progressPct={
              isBudgeted ? (selectedRegularItem.utilizationPct ?? 0) : selectedRegularItem.sharePct
            }
            barColor={barColor}
          />
        }
        transactions={selectedRegularTransactions}
        categoryById={categoryById}
        showCategory={false}
        emptyTransactionsMessage={`No ${selectedRegularItem.categoryName} spend in ${periodLabel}.`}
        onSelectTransaction={onSelectTransaction}
      />
    );
  }

  if (categoryDrilldown?.kind === 'investments') {
    return (
      <BreakdownDrilldownView
        backLabel="All Categories"
        onBack={() => onSelectDrilldown(null)}
        summary={
          <View className="gap-2.5">
            <RolloverListRow
              icon={<CategoryBadge icon="trending-up" colorToken="emerald" size="sm" />}
              title="Investments"
              subtitle={[
                formatTxnCount(rollover.investments.transactionCount),
                rollover.investments.budgetPaise !== null
                  ? `Budget ${formatPaise(rollover.investments.budgetPaise, { round: true })}`
                  : 'Budget NA',
                ...(rollover.investments.receivedPaise > 0
                  ? [
                      `Sent ${formatPaise(rollover.investments.sentPaise, { round: true })} · Recv ${formatPaise(rollover.investments.receivedPaise, { round: true })}`,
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
                <Text variant="caption" numberOfLines={1}>
                  Sent
                </Text>
                <AmountText
                  paise={rollover.investments.sentPaise}
                  round
                  size="sm"
                  sign="none"
                />
              </View>
              <View className="mx-2 h-7 w-px bg-border" />
              <View className="flex-1 items-center gap-0.5">
                <Text variant="caption" numberOfLines={1}>
                  Received
                </Text>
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
                <Text variant="caption" numberOfLines={1}>
                  Net
                </Text>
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
                    onPress={() => onSelectDrilldown({ kind: 'investments', categoryId: null })}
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
                            ? `${formatTxnCount(invCat.transactionCount)} · Sent ${formatPaise(invCat.sentPaise, { round: true })} · Recv ${formatPaise(invCat.receivedPaise, { round: true })}`
                            : `${formatTxnCount(invCat.transactionCount)} · ${invCat.sharePct}% of investments`
                        }
                        actualPaise={invCat.actualPaise}
                        netFallbackLabel={isSelected ? 'Filtered' : ''}
                        progressPct={invCat.sharePct}
                        barColor={isSelected ? palette.primary : swatch.fg}
                        onPress={() =>
                          onSelectDrilldown({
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
        showCategory={!categoryDrilldown.categoryId}
        emptyTransactionsMessage={`No investments recorded in ${periodLabel}.`}
        onSelectTransaction={onSelectTransaction}
      />
    );
  }

  if (categoryDrilldown?.kind === 'one_time') {
    return (
      <BreakdownDrilldownView
        backLabel="All Categories"
        onBack={() => onSelectDrilldown(null)}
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
                    onPress={() => onSelectDrilldown({ kind: 'one_time', subcategory: null })}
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
                        icon={<CategoryBadge icon="sparkles" colorToken="violet" size="sm" />}
                        title={sub.subcategory}
                        subtitle={`${formatTxnCount(sub.transactionCount)} · ${sub.sharePct}% of One-Time`}
                        actualPaise={sub.actualPaise}
                        netFallbackLabel={isSelected ? 'Filtered' : ''}
                        progressPct={sub.sharePct}
                        barColor={palette.primary}
                        onPress={() =>
                          onSelectDrilldown({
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
        showCategory={false}
        emptyTransactionsMessage={`No One-Time spend recorded in ${periodLabel}.`}
        onSelectTransaction={onSelectTransaction}
      />
    );
  }

  const netFormatted = formatSignedNetPaise(rollover.regularSummary.netBalancePaise);

  return (
    <View className="gap-3">
      <SectionCard
        title="Regular"
        icon={<Layers size={16} color={palette.primary} />}
        count={rollover.regularItems.length}
        compact
      >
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
              description={`Add expenses or set category budgets to inspect rollover balances for ${periodLabel}.`}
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
                        <CategoryBadge icon={item.icon} colorToken={item.colorToken} size="sm" />
                      }
                      title={item.categoryName}
                      subtitle={
                        isBudgeted
                          ? `${formatTxnCount(item.transactionCount)} · Budget ${formatPaise(item.budgetPaise ?? 0, { round: true })}`
                          : `${formatTxnCount(item.transactionCount)} · Unbudgeted`
                      }
                      actualPaise={item.actualPaise}
                      netBalancePaise={item.netBalancePaise}
                      netFallbackLabel="Unbudgeted"
                      progressPct={isBudgeted ? (item.utilizationPct ?? 0) : item.sharePct}
                      barColor={barColor}
                      onPress={() =>
                        onSelectDrilldown({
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
      </SectionCard>

      <SectionCard
        title="Investments & One-Time"
        icon={<PieChart size={16} color={palette.primary} />}
        compact
      >
        <View className="gap-3 pt-1">
          <RolloverListRow
            icon={<CategoryBadge icon="trending-up" colorToken="emerald" size="sm" />}
            title="Investments"
            subtitle={[
              formatTxnCount(rollover.investments.transactionCount),
              rollover.investments.budgetPaise !== null
                ? `Budget ${formatPaise(rollover.investments.budgetPaise, { round: true })}`
                : 'Budget NA',
              ...(rollover.investments.receivedPaise > 0
                ? [
                    `Sent ${formatPaise(rollover.investments.sentPaise, { round: true })} · Recv ${formatPaise(rollover.investments.receivedPaise, { round: true })}`,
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
            onPress={() => onSelectDrilldown({ kind: 'investments', categoryId: null })}
          />

          <Separator />

          <RolloverListRow
            icon={<CategoryBadge icon="sparkles" colorToken="violet" size="sm" />}
            title="One-Time"
            subtitle={`${formatTxnCount(rollover.oneTime.transactionCount)} · Budget NA`}
            actualPaise={rollover.oneTime.actualPaise}
            netBalancePaise={null}
            progressPct={null}
            onPress={() => onSelectDrilldown({ kind: 'one_time', subcategory: null })}
          />
        </View>
      </SectionCard>
    </View>
  );
}
