import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, Text } from '@/components/ui';
import { formatDisplayDateTime, formatDisplayTime } from '@/core/utils';

import {
  type Expense,
  type ExpenseCategory,
  getExpenseTimestamp,
  getTransactionAdvanceDirection,
  getTransactionInvestmentDirection,
  getTransactionTransferDirection,
  resolveTransactionAmountSign,
} from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface TransactionRowProps {
  expense: Expense;
  category?: ExpenseCategory;
  showDate?: boolean;
  showCategory?: boolean;
  showSource?: boolean;
  isMutedReceivable?: boolean;
  onPress?: () => void;
}

export function TransactionRow({
  expense,
  category,
  showDate = false,
  showCategory = true,
  showSource = true,
  isMutedReceivable = false,
  onPress,
}: TransactionRowProps) {
  const isAdvanceGiven = expense.type === 'advance' && expense.advanceDirection === 'given';
  const isAdvanceReceived = expense.type === 'advance' && expense.advanceDirection === 'received';
  const isAdvance = expense.type === 'advance';
  const isSettledReceivable =
    isMutedReceivable || (isAdvanceGiven && expense.receivable?.status === 'settled');

  const title = isAdvance
    ? expense.receivable?.counterpartyName ||
      expense.merchant?.trim() ||
      expense.notes?.trim() ||
      'Advance'
    : expense.merchant?.trim() || expense.notes?.trim() || expense.categoryName;
  const sourceLabel = expense.paymentSourceName || 'Other';
  const categoryLabel = category?.name ?? expense.categoryName;
  const subtitle =
    showCategory && showSource
      ? `${categoryLabel} · ${sourceLabel}`
      : showCategory
        ? categoryLabel
        : sourceLabel;

  const invDir = getTransactionInvestmentDirection(expense);
  const isInvestment = expense.type === 'investment';
  const isInvestmentIn = isInvestment && invDir === 'in';
  const isIncoming =
    expense.type === 'income' ||
    expense.type === 'refund' ||
    isAdvanceReceived ||
    isInvestmentIn;
  const isTransfer = expense.type === 'transfer';
  const isMutedRow = isTransfer || isSettledReceivable;
  const expenseTimestamp = getExpenseTimestamp(expense);
  const timeLabel = formatDisplayTime(expenseTimestamp);
  const typeTag =
    expense.type === 'refund'
      ? 'Refund'
      : isInvestment
        ? isInvestmentIn
          ? 'Redeem'
          : 'Invest'
        : null;
  const secondaryRightLabel = showDate
    ? formatDisplayDateTime(expense.transactionDate, expenseTimestamp)
    : typeTag && timeLabel
      ? `${typeTag} · ${timeLabel}`
      : (timeLabel ?? typeTag);

  const content = (
    <View className="min-h-[54px] flex-row items-center gap-3 py-2">
      <CategoryBadge
        icon={category?.icon ?? (isAdvance ? 'arrow-left-right' : 'tag')}
        colorToken={category?.colorToken ?? (isAdvance ? 'amber' : 'blue')}
        size="md"
      />
      <View className="flex-1 gap-0.5">
        <Text
          variant="body"
          numberOfLines={1}
          className={
            isMutedRow ? 'font-medium uppercase text-muted-foreground' : 'font-medium uppercase'
          }
        >
          {title}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <View className="items-end gap-0.5">
        <AmountText
          paise={expense.amountPaise}
          sign={resolveTransactionAmountSign(
            expense.type,
            getTransactionTransferDirection(expense),
            getTransactionAdvanceDirection(expense),
            invDir,
          )}
          tone={
            isMutedRow
              ? 'muted'
              : isIncoming
                ? 'income'
                : isInvestment
                  ? 'default'
                  : 'expense'
          }
        />
        {secondaryRightLabel ? (
          <Text variant="caption" tabular>
            {secondaryRightLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${title} transaction`}
      onPress={onPress}
      className="active:opacity-75"
    >
      {content}
    </Pressable>
  );
}
