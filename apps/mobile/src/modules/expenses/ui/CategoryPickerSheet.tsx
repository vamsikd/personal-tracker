import { Check } from 'lucide-react-native';
import React, { useMemo } from 'react';

import { BottomSheet, ListRow, Separator } from '@/components/ui';
import { useTheme } from '@/core/theme';

import type { ExpenseCategory, ExpenseType } from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface CategoryPickerSheetProps {
  visible: boolean;
  categories: readonly ExpenseCategory[];
  transactionType?: ExpenseType;
  selectedCategoryId?: string | null;
  onSelect: (category: ExpenseCategory) => void;
  onClose: () => void;
}

export function CategoryPickerSheet({
  visible,
  categories,
  transactionType,
  selectedCategoryId,
  onSelect,
  onClose,
}: CategoryPickerSheetProps) {
  const { palette } = useTheme();

  const filteredCategories = useMemo(
    () =>
      categories.filter((c) => {
        if (!c.isActive || c.deletedAt !== null) {
          return false;
        }
        if (!transactionType) {
          return true;
        }
        const wantsIncome = transactionType === 'income' || transactionType === 'refund';
        return wantsIncome ? c.kind === 'income' : c.kind === 'expense';
      }),
    [categories, transactionType],
  );

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Select Category">
      {filteredCategories.map((cat, idx) => (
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
      ))}
    </BottomSheet>
  );
}
