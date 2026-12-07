import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, Text } from '@/components/ui';
import { formatDisplayDate } from '@/core/utils';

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
  const sourceLabel = expense.paymentSourceName || 'Other';
  const subtitle = `${category?.name ?? expense.categoryName} · ${sourceLabel}`;

  const isIncoming = expense.type === 'income' || expense.type === 'refund';
  const isTransfer = expense.type === 'transfer';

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
          sign={isIncoming ? 'plus' : isTransfer ? 'none' : 'minus'}
          tone={isIncoming ? 'income' : isTransfer ? 'muted' : 'expense'}
        />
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
