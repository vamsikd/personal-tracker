import { Check } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { BottomSheet, ListRow, Separator, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';

import {
  categoryKindForExpenseType,
  type ExpenseCategory,
  type ExpenseType,
} from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface CategoryPickerSheetProps {
  visible: boolean;
  categories: readonly ExpenseCategory[];
  transactionType?: ExpenseType;
  /**
   * When true (inline SMS review / Paste SMS chips), appends a separated secondary section
   * so users can 1-tap toggle between Expense/Income and Transfer without opening the full form.
   */
  includeTransfers?: boolean;
  selectedCategoryId?: string | null;
  onSelect: (category: ExpenseCategory) => void;
  onClose: () => void;
}

export function CategoryPickerSheet({
  visible,
  categories,
  transactionType,
  includeTransfers = false,
  selectedCategoryId,
  onSelect,
  onClose,
}: CategoryPickerSheetProps) {
  const { palette } = useTheme();

  const { primary, secondary, secondaryHeading } = useMemo(() => {
    const active = categories.filter((c) => c.isActive && c.deletedAt === null);
    if (!transactionType) {
      return { primary: active, secondary: [] as ExpenseCategory[], secondaryHeading: null };
    }

    const primaryKind = categoryKindForExpenseType(transactionType);
    const primaryList = active.filter((c) => c.kind === primaryKind);

    if (!includeTransfers) {
      return { primary: primaryList, secondary: [] as ExpenseCategory[], secondaryHeading: null };
    }

    const secondaryKind = primaryKind === 'transfer' ? 'expense' : 'transfer';
    const secondaryList = active.filter((c) => c.kind === secondaryKind);
    return {
      primary: primaryList,
      secondary: secondaryList,
      secondaryHeading: secondaryKind === 'transfer' ? 'Transfer / Non-Expense' : 'Expense',
    };
  }, [categories, includeTransfers, transactionType]);

  const renderCategoryRows = (list: readonly ExpenseCategory[]) =>
    list.map((cat, idx) => (
      <React.Fragment key={cat.id}>
        {idx > 0 ? <Separator /> : null}
        <ListRow
          icon={<CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />}
          title={cat.name}
          rightSlot={
            cat.id === selectedCategoryId ? (
              <Check size={17} color={palette.primary} />
            ) : undefined
          }
          onPress={() => onSelect(cat)}
        />
      </React.Fragment>
    ));

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Select Category">
      {renderCategoryRows(primary)}

      {secondary.length > 0 && secondaryHeading ? (
        <View className="mt-2">
          <Separator />
          <Text className="px-1 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {secondaryHeading}
          </Text>
          {renderCategoryRows(secondary)}
        </View>
      ) : null}
    </BottomSheet>
  );
}
