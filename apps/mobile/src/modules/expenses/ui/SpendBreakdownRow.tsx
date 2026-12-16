import { ChevronLeft, ChevronRight, Receipt } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, Card, SectionCard, Separator, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import type { Expense, ExpenseCategory } from '../domain';

import { TransactionRow } from './TransactionRow';

export interface BreakdownMetricProps {
  icon: React.ReactNode;
  title: string;
  amountPaise: number;
  percentage: number;
  denominatorPaise?: number;
  highlightPercentage?: boolean;
  barColor: string;
}

function ShareCaption({
  percentage,
  denominatorPaise,
  highlightPercentage,
  barColor,
}: {
  percentage: number;
  denominatorPaise?: number;
  highlightPercentage?: boolean;
  barColor: string;
}) {
  const hasDenominator = typeof denominatorPaise === 'number' && denominatorPaise > 0;
  return (
    <Text variant="caption" tabular>
      {highlightPercentage ? (
        <Text variant="caption" tabular className="font-semibold" style={{ color: barColor }}>
          {`${percentage}%`}
        </Text>
      ) : (
        `${percentage}%`
      )}
      {hasDenominator
        ? ` of ${formatPaise(denominatorPaise, { abbreviate: true })}`
        : ' of spend'}
    </Text>
  );
}

/**
 * Compact breakdown card row shared across Home Top Categories and Insights drill-down headers
 * (both Categories and Payment Sources).
 */
export function BreakdownSummaryRow({
  icon,
  title,
  amountPaise,
  percentage,
  denominatorPaise,
  highlightPercentage = false,
  barColor,
}: BreakdownMetricProps) {
  const barPct = Math.min(100, Math.max(0, percentage));

  return (
    <View className="flex-row items-center gap-2.5">
      {icon}
      <View className="flex-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
            {title}
          </Text>
          <AmountText paise={amountPaise} round sign="none" />
        </View>
        <View className="mt-0.5 flex-row items-center justify-between gap-2">
          <ShareCaption
            percentage={percentage}
            denominatorPaise={denominatorPaise}
            highlightPercentage={highlightPercentage}
            barColor={barColor}
          />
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
  );
}

export interface BreakdownListRowProps extends BreakdownMetricProps {
  transactionCount: number;
  onPress: () => void;
}

/**
 * Tappable breakdown list item shared across Insights Categories and Trends → By Payment Source.
 */
export function BreakdownListRow({
  icon,
  title,
  transactionCount,
  amountPaise,
  percentage,
  denominatorPaise,
  highlightPercentage = false,
  barColor,
  onPress,
}: BreakdownListRowProps) {
  const { palette } = useTheme();
  const barWidth = Math.min(100, Math.max(3, percentage));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${title} transactions`}
      onPress={onPress}
      className="gap-1.5 py-0.5 active:opacity-75"
    >
      <View className="flex-row items-center gap-3">
        {icon}
        <View className="flex-1">
          <Text variant="body" numberOfLines={1} className="font-medium">
            {title}
          </Text>
          <Text variant="caption">
            {`${transactionCount} ${transactionCount === 1 ? 'transaction' : 'transactions'}`}
          </Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className="items-end">
            <AmountText paise={amountPaise} round sign="none" />
            <ShareCaption
              percentage={percentage}
              denominatorPaise={denominatorPaise}
              highlightPercentage={highlightPercentage}
              barColor={barColor}
            />
          </View>
          <ChevronRight size={16} color={palette.mutedForeground} />
        </View>
      </View>
      <View className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <View
          style={{
            width: `${barWidth}%`,
            backgroundColor: barColor,
          }}
          className="h-full rounded-full"
        />
      </View>
    </Pressable>
  );
}

export interface RolloverListRowProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  actualPaise: number;
  netBalancePaise?: number | null;
  netToneMode?: 'budget' | 'neutral';
  netFallbackLabel?: string;
  progressPct?: number | null;
  barColor?: string;
  onPress?: () => void;
}

/**
 * Compact 2-line + optional progress bar row used in Insights → Categories rollover view
 * (Regular categories, Investments group, and One-Time group).
 */
export function RolloverListRow({
  icon,
  title,
  subtitle,
  actualPaise,
  netBalancePaise,
  netToneMode = 'budget',
  netFallbackLabel = 'NA',
  progressPct,
  barColor,
  onPress,
}: RolloverListRowProps) {
  const { palette } = useTheme();
  const hasProgress = progressPct !== null && progressPct !== undefined;
  const barWidthPct = hasProgress ? (progressPct > 0 ? Math.min(100, Math.max(3, progressPct)) : 0) : 0;

  let netLabel = netFallbackLabel;
  let netToneClass = 'font-medium text-muted-foreground';
  if (netBalancePaise !== null && netBalancePaise !== undefined) {
    const isNegative = netBalancePaise < 0;
    const signPrefix = isNegative ? '−' : '+';
    netLabel = `${signPrefix}${formatPaise(Math.abs(netBalancePaise), { round: true, spaced: true })}`;
    if (netToneMode === 'neutral') {
      netToneClass = 'font-semibold text-primary';
    } else {
      netToneClass = isNegative ? 'font-semibold text-destructive' : 'font-semibold text-success';
    }
  }

  const content = (
    <View className="gap-1.5 py-0.5">
      <View className="flex-row items-center gap-3">
        {icon}
        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
              {title}
            </Text>
            <View className="flex-row items-center gap-1">
              <AmountText paise={actualPaise} round size="md" sign="auto" />
              {onPress ? <ChevronRight size={15} color={palette.mutedForeground} /> : null}
            </View>
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption" tabular numberOfLines={1} className="flex-1">
              {subtitle}
            </Text>
            <Text variant="caption" tabular className={netToneClass}>
              {netLabel}
            </Text>
          </View>
        </View>
      </View>

      {hasProgress ? (
        <View className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          {barWidthPct > 0 ? (
            <View
              style={{
                width: `${barWidthPct}%`,
                backgroundColor: barColor ?? palette.primary,
              }}
              className="h-full rounded-full"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${title} breakdown`}
      onPress={onPress}
      className="active:opacity-75"
    >
      {content}
    </Pressable>
  );
}

export interface BreakdownDrilldownViewProps {
  backLabel: string;
  onBack: () => void;
  summary: React.ReactNode;
  middleContent?: React.ReactNode;
  transactions: readonly Expense[];
  categoryById: ReadonlyMap<string, ExpenseCategory>;
  onSelectTransaction: (expenseId: string) => void;
  emptyTransactionsMessage?: string;
}

/**
 * Shared drill-down view used by Insights Categories and Trends → By Payment Source:
 * Back button + single summary card + optional breakdown card + `Transactions` SectionCard.
 */
export function BreakdownDrilldownView({
  backLabel,
  onBack,
  summary,
  middleContent,
  transactions,
  categoryById,
  onSelectTransaction,
  emptyTransactionsMessage = 'No transactions recorded in this month.',
}: BreakdownDrilldownViewProps) {
  const { palette } = useTheme();

  return (
    <View className="gap-2.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Back to ${backLabel.toLowerCase()}`}
        onPress={onBack}
        className="flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
      >
        <ChevronLeft size={16} color={palette.primary} />
        <Text variant="caption" className="font-semibold text-primary">
          {backLabel}
        </Text>
      </Pressable>

      <View className="gap-3">
        <Card className="px-3 py-2.5">{summary}</Card>

        {middleContent}

        <SectionCard
          title="Transactions"
          icon={<Receipt size={16} color={palette.primary} />}
          count={transactions.length}
          compact
        >
          {transactions.length === 0 ? (
            <Text variant="caption">{emptyTransactionsMessage}</Text>
          ) : (
            <View>
              {transactions.map((item, idx) => (
                <React.Fragment key={item.id}>
                  {idx > 0 ? <Separator /> : null}
                  <TransactionRow
                    expense={item}
                    category={categoryById.get(item.categoryId)}
                    showDate
                    onPress={() => onSelectTransaction(item.id)}
                  />
                </React.Fragment>
              ))}
            </View>
          )}
        </SectionCard>
      </View>
    </View>
  );
}
