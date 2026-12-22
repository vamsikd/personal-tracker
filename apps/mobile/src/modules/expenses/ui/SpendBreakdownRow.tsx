import { ChevronLeft, ChevronRight, Receipt } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/feedback';
import { AmountText, Card, Separator, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import {
  type Expense,
  type ExpenseCategory,
  formatLocalDateIso,
  groupExpensesByDate,
} from '../domain';

import { TransactionRow } from './TransactionRow';

function formatSectionDateHeader(dateIso: string): string {
  const todayIso = formatLocalDateIso(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayIso = formatLocalDateIso(yesterday);

  if (dateIso === todayIso) {
    return `Today, ${formatDisplayDate(dateIso)}`;
  }
  if (dateIso === yesterdayIso) {
    return `Yesterday, ${formatDisplayDate(dateIso)}`;
  }
  return formatDisplayDate(dateIso);
}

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
    netLabel = `${signPrefix}${formatPaise(Math.abs(netBalancePaise), { round: true })}`;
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
  showCategory?: boolean;
  onSelectTransaction: (expenseId: string) => void;
  emptyTransactionsMessage?: string;
}

/**
 * Shared drill-down view used by Categories breakdown:
 * Back button + single summary card + optional breakdown card + date-grouped transaction cards.
 */
export function BreakdownDrilldownView({
  backLabel,
  onBack,
  summary,
  middleContent,
  transactions,
  categoryById,
  showCategory = true,
  onSelectTransaction,
  emptyTransactionsMessage = 'No transactions recorded in this month.',
}: BreakdownDrilldownViewProps) {
  const { palette } = useTheme();
  const groupedByDate = useMemo(() => groupExpensesByDate(transactions), [transactions]);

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

        {groupedByDate.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Receipt size={20} color={palette.primary} />}
              title="No transactions"
              description={emptyTransactionsMessage}
            />
          </Card>
        ) : (
          <View className="gap-3">
            {groupedByDate.map((group) => (
              <View key={group.date} className="gap-1.5">
                <View className="flex-row items-center justify-between px-1">
                  <Text variant="caption" className="font-semibold text-muted-foreground">
                    {formatSectionDateHeader(group.date)}
                  </Text>
                  {group.netFlowPaise !== 0 ? (
                    <AmountText
                      paise={group.netFlowPaise}
                      round
                      size="sm"
                      sign={group.netFlowPaise > 0 ? 'plus' : 'auto'}
                      tone={group.netFlowPaise > 0 ? 'income' : 'muted'}
                    />
                  ) : null}
                </View>

                <Card className="px-3 py-1">
                  {group.items.map((item, idx) => (
                    <React.Fragment key={item.id}>
                      {idx > 0 ? <Separator /> : null}
                      <TransactionRow
                        expense={item}
                        category={categoryById.get(item.categoryId)}
                        showCategory={showCategory}
                        onPress={() => onSelectTransaction(item.id)}
                      />
                    </React.Fragment>
                  ))}
                </Card>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
