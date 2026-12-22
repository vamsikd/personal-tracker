import { ChevronLeft, ChevronRight, CreditCard, Receipt } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/feedback';
import {
  AmountText,
  Card,
  InfoTip,
  SectionCard,
  Separator,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate } from '@/core/utils';

import {
  compareExpensesByRecency,
  type Expense,
  type ExpenseCategory,
  formatLocalDateIso,
  type PaymentSource,
  type PaymentSourceBreakdownItem,
} from '../domain';

import { BankBadge } from './BankBadge';
import { TransactionRow } from './TransactionRow';

export interface SpendBySourceTabProps {
  periodLabel: string;
  spendBreakdown: readonly PaymentSourceBreakdownItem[];
  monthExpenses: readonly Expense[];
  categoryById: ReadonlyMap<string, ExpenseCategory>;
  sourceById: ReadonlyMap<string, PaymentSource>;
  selectedSpendSourceId: string | null;
  onSelectSpendSource: (sourceId: string | null) => void;
  onSelectTransaction: (expenseId: string) => void;
}

function formatTxnCount(count: number): string {
  return `${count} ${count === 1 ? 'txn' : 'txns'}`;
}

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

export function SpendBySourceTab({
  periodLabel,
  spendBreakdown,
  monthExpenses,
  categoryById,
  sourceById,
  selectedSpendSourceId,
  onSelectSpendSource,
  onSelectTransaction,
}: SpendBySourceTabProps) {
  const { palette } = useTheme();

  const { totalSpendPaise, bankAndCashSpendPaise, creditCardSpendPaise, otherSpendPaise } =
    useMemo(() => {
      let total = 0;
      let bankAndCash = 0;
      let creditCard = 0;
      let other = 0;

      for (const src of spendBreakdown) {
        total += src.amountPaise;
        const meta = sourceById.get(src.paymentSourceId);
        if (meta?.sourceType === 'credit_card') {
          creditCard += src.amountPaise;
        } else if (meta?.sourceType === 'bank_account' || meta?.sourceType === 'cash') {
          bankAndCash += src.amountPaise;
        } else {
          other += src.amountPaise;
        }
      }

      return {
        totalSpendPaise: total,
        bankAndCashSpendPaise: bankAndCash,
        creditCardSpendPaise: creditCard,
        otherSpendPaise: other,
      };
    }, [sourceById, spendBreakdown]);

  const selectedSpendSummary = useMemo(
    () =>
      selectedSpendSourceId
        ? (spendBreakdown.find((s) => s.paymentSourceId === selectedSpendSourceId) ?? null)
        : null,
    [selectedSpendSourceId, spendBreakdown],
  );

  const selectedSpendTransactions = useMemo(
    () =>
      selectedSpendSourceId
        ? monthExpenses
            .filter(
              (item) =>
                (item.type === 'expense' ||
                  (item.type === 'advance' && item.advanceDirection === 'given')) &&
                (item.paymentSourceId ?? 'src_other') === selectedSpendSourceId,
            )
            .sort(compareExpensesByRecency)
        : [],
    [monthExpenses, selectedSpendSourceId],
  );

  const groupedSpendTransactions = useMemo(() => {
    const groups: { date: string; totalSpendPaise: number; items: Expense[] }[] = [];
    for (const tx of selectedSpendTransactions) {
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.date === tx.transactionDate) {
        lastGroup.items.push(tx);
        lastGroup.totalSpendPaise += tx.amountPaise;
      } else {
        groups.push({
          date: tx.transactionDate,
          totalSpendPaise: tx.amountPaise,
          items: [tx],
        });
      }
    }
    return groups;
  }, [selectedSpendTransactions]);

  // Drill-down: Payment source spend details
  if (selectedSpendSummary) {
    const meta = sourceById.get(selectedSpendSummary.paymentSourceId);
    const subtitleParts = [
      meta?.institutionName,
      meta?.lastFourDigits ? `•••• ${meta.lastFourDigits}` : null,
      periodLabel,
    ].filter(Boolean);

    return (
      <View className="gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to spend"
          onPress={() => onSelectSpendSource(null)}
          className="min-h-[40px] flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
        >
          <ChevronLeft size={16} color={palette.primary} />
          <Text variant="caption" className="font-semibold text-primary">
            Back to Spend
          </Text>
        </Pressable>

        <Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <BankBadge
              name={selectedSpendSummary.paymentSourceName}
              institutionName={meta?.institutionName}
              sourceType={meta?.sourceType}
              size="md"
            />
            <View className="flex-1 gap-0.5">
              <Text variant="body" numberOfLines={1} className="font-semibold">
                {selectedSpendSummary.paymentSourceName}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {subtitleParts.join(' · ')}
              </Text>
            </View>
          </View>

          <AmountText paise={selectedSpendSummary.amountPaise} round size="hero" sign="none" />

          <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption">Transactions</Text>
              <Text variant="body" tabular className="text-[13px] font-semibold">
                {String(selectedSpendSummary.transactionCount)}
              </Text>
            </View>
            <View className="mx-2 h-7 w-px bg-border" />
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption">Share of Spend</Text>
              <Text variant="body" tabular className="text-[13px] font-semibold">
                {`${selectedSpendSummary.sharePct}%`}
              </Text>
            </View>
          </View>
        </Card>

        {groupedSpendTransactions.length === 0 ? (
          <EmptyState
            icon={<Receipt size={24} color={palette.primary} />}
            title="No transactions"
            description={`No transactions recorded for this source in ${periodLabel}.`}
          />
        ) : (
          <View className="gap-3">
            {groupedSpendTransactions.map((group) => (
              <View key={group.date} className="gap-1.5">
                <View className="flex-row items-center justify-between px-1">
                  <Text variant="caption" className="font-semibold text-muted-foreground">
                    {formatSectionDateHeader(group.date)}
                  </Text>
                  <AmountText
                    paise={group.totalSpendPaise}
                    round
                    size="sm"
                    sign="minus"
                    tone="muted"
                  />
                </View>

                <Card className="px-3 py-1">
                  {group.items.map((tx, idx) => (
                    <React.Fragment key={tx.id}>
                      {idx > 0 ? <Separator /> : null}
                      <TransactionRow
                        expense={tx}
                        category={categoryById.get(tx.categoryId)}
                        showSource={false}
                        onPress={() => onSelectTransaction(tx.id)}
                      />
                    </React.Fragment>
                  ))}
                </Card>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  }

  // List view: Total Spend hero + clean 2-line payment source rows
  return (
    <View className="gap-3">
      <Card className="gap-3">
        <View className="flex-row items-center gap-1.5">
          <Text variant="caption" className="font-medium">
            Total Spend
          </Text>
          <InfoTip
            title="Spend by Source"
            message={`Full-swipe expenses and advances given per payment source for ${periodLabel}. Excludes income, refunds, investments, and transfers.`}
          />
        </View>

        <AmountText paise={totalSpendPaise} round size="hero" sign="none" />

        <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption" numberOfLines={1}>
              Bank &amp; Cash
            </Text>
            <AmountText paise={bankAndCashSpendPaise} round size="sm" sign="none" />
          </View>
          <View className="mx-2 h-7 w-px bg-border" />
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption" numberOfLines={1}>
              Credit Cards
            </Text>
            <AmountText paise={creditCardSpendPaise} round size="sm" sign="none" />
          </View>
          {otherSpendPaise > 0 ? (
            <>
              <View className="mx-2 h-7 w-px bg-border" />
              <View className="flex-1 items-center gap-0.5">
                <Text variant="caption" numberOfLines={1}>
                  Other
                </Text>
                <AmountText paise={otherSpendPaise} round size="sm" sign="none" />
              </View>
            </>
          ) : null}
        </View>
      </Card>

      <SectionCard
        title="By Payment Source"
        icon={<CreditCard size={16} color={palette.primary} />}
        count={spendBreakdown.length}
        compact
      >
        {spendBreakdown.length === 0 ? (
          <EmptyState
            icon={<CreditCard size={20} color={palette.primary} />}
            title={`No spend in ${periodLabel}`}
            description="Expenses and advances given will appear here grouped by payment source."
          />
        ) : (
          <View className="pt-1">
            {spendBreakdown.map((src, idx) => {
              const meta = sourceById.get(src.paymentSourceId);
              return (
                <React.Fragment key={src.paymentSourceId}>
                  {idx > 0 ? <Separator /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View ${src.paymentSourceName} spend transactions`}
                    onPress={() => onSelectSpendSource(src.paymentSourceId)}
                    className="min-h-[54px] flex-row items-center gap-3 py-2 active:opacity-75"
                  >
                    <BankBadge
                      name={src.paymentSourceName}
                      institutionName={meta?.institutionName}
                      sourceType={meta?.sourceType}
                      size="sm"
                    />
                    <View className="flex-1 gap-0.5">
                      <View className="flex-row items-center gap-1.5">
                        <Text variant="body" numberOfLines={1} className="shrink font-medium">
                          {src.paymentSourceName}
                        </Text>
                        {meta?.lastFourDigits ? (
                          <Text variant="caption" tabular className="text-muted-foreground">
                            {`··${meta.lastFourDigits}`}
                          </Text>
                        ) : null}
                      </View>
                      <Text variant="caption" tabular numberOfLines={1}>
                        {`${formatTxnCount(src.transactionCount)} · ${src.sharePct}% share`}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-1">
                      <AmountText paise={src.amountPaise} round sign="none" />
                      <ChevronRight size={16} color={palette.mutedForeground} />
                    </View>
                  </Pressable>
                </React.Fragment>
              );
            })}
          </View>
        )}
      </SectionCard>
    </View>
  );
}
