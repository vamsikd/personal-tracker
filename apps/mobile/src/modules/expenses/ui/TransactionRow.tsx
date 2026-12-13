import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, Text } from '@/components/ui';
import { formatDisplayDateTime, formatDisplayTime } from '@/core/utils';

import {
  type Expense,
  type ExpenseCategory,
  getExpenseTimestamp,
  getTransactionTransferDirection,
  resolveTransactionAmountSign,
} from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface TransactionRowProps {
  expense: Expense;
  category?: ExpenseCategory;
  showDate?: boolean;
  onPress?: () => void;
}

export function TransactionRow({
  expense,
  category,
  showDate = false,
  onPress,
}: TransactionRowProps) {
  const title = expense.merchant?.trim() || expense.notes?.trim() || expense.categoryName;
  const sourceLabel = expense.paymentSourceName || 'Other';
  const categoryLabel = category?.name ?? expense.categoryName;
  const subtitle = `${categoryLabel} · ${sourceLabel}`;

  const isIncoming = expense.type === 'income' || expense.type === 'refund';
  const isTransfer = expense.type === 'transfer';
  const isInvestment = expense.type === 'investment';
  const expenseTimestamp = getExpenseTimestamp(expense);
  const timeLabel = formatDisplayTime(expenseTimestamp);
  const typeTag = expense.type === 'refund' ? 'Refund' : isInvestment ? 'Invest' : null;
  const secondaryRightLabel = showDate
    ? formatDisplayDateTime(expense.transactionDate, expenseTimestamp)
    : typeTag && timeLabel
      ? `${typeTag} · ${timeLabel}`
      : (timeLabel ?? typeTag);

  const content = (
    <View className="min-h-[54px] flex-row items-center gap-3 py-2">
      <CategoryBadge
        icon={category?.icon ?? 'tag'}
        colorToken={category?.colorToken ?? 'blue'}
        size="md"
      />
      <View className="flex-1 gap-0.5">
        <Text
          variant="body"
          numberOfLines={1}
          className={
            isTransfer ? 'font-medium uppercase text-muted-foreground' : 'font-medium uppercase'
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
          sign={resolveTransactionAmountSign(expense.type, getTransactionTransferDirection(expense))}
          tone={isIncoming ? 'income' : isTransfer ? 'muted' : isInvestment ? 'default' : 'expense'}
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
