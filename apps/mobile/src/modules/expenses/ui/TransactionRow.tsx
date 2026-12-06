import React from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import type { Expense, ExpenseCategory } from '../domain';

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
  const sourceLabel =
    expense.cardLastFour && !expense.paymentSourceName.includes(expense.cardLastFour)
      ? `${expense.paymentSourceName} ••${expense.cardLastFour}`
      : expense.paymentSourceName;
  const subtitle = `${category?.name ?? expense.categoryName} · ${sourceLabel}`;

  const amountPrefix =
    expense.type === 'expense' ? '-' : expense.type === 'income' || expense.type === 'refund' ? '+' : '';

  const amountClass =
    expense.type === 'income' || expense.type === 'refund'
      ? 'text-success'
      : expense.type === 'transfer'
        ? 'text-muted-foreground'
        : 'text-foreground';

  const content = (
    <View className="min-h-[54px] flex-row items-center gap-3 py-2">
      <CategoryBadge
        icon={category?.icon ?? 'tag'}
        colorToken={category?.colorToken ?? 'blue'}
        size="md"
      />
      <View className="flex-1 gap-0.5">
        <Text variant="body" numberOfLines={1} className="font-medium">
          {title}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <View className="items-end gap-0.5">
        <Text variant="body" tabular className={`font-semibold ${amountClass}`}>
          {`${amountPrefix}${formatPaise(expense.amountPaise, { compact: true })}`}
        </Text>
        {showDate ? (
          <Text variant="caption">{formatDisplayDate(expense.transactionDate)}</Text>
        ) : expense.type === 'transfer' ? (
          <Text variant="caption">Transfer</Text>
        ) : expense.type === 'refund' ? (
          <Text variant="caption">Refund</Text>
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
