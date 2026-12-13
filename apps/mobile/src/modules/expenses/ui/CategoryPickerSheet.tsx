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

  const { primary, secondarySections } = useMemo(() => {
    const active = categories.filter((c) => c.isActive && c.deletedAt === null);
    if (!transactionType) {
      return {
        primary: active,
        secondarySections: [] as { heading: string; items: ExpenseCategory[] }[],
      };
    }

    const primaryKind = categoryKindForExpenseType(transactionType);
    const primaryList = active.filter((c) => c.kind === primaryKind);

    if (!includeTransfers) {
      return {
        primary: primaryList,
        secondarySections: [] as { heading: string; items: ExpenseCategory[] }[],
      };
    }

    const sections: { heading: string; items: ExpenseCategory[] }[] = [];
    const pushKind = (kind: ExpenseCategory['kind'], heading: string) => {
      if (kind === primaryKind) {
        return;
      }
      const items = active.filter((c) => c.kind === kind);
      if (items.length > 0) {
        sections.push({ heading, items });
      }
    };

    if (primaryKind === 'expense') {
      pushKind('investment', 'Investments');
      pushKind('transfer', 'Transfer / Non-Expense');
    } else if (primaryKind === 'investment') {
      pushKind('expense', 'Expense');
      pushKind('transfer', 'Transfer / Non-Expense');
    } else if (primaryKind === 'transfer') {
      pushKind('expense', 'Expense');
      pushKind('investment', 'Investments');
    } else {
      pushKind('transfer', 'Transfer / Non-Expense');
    }

    return {
      primary: primaryList,
      secondarySections: sections,
    };
  }, [categories, includeTransfers, transactionType]);

  const renderCategoryRows = (list: readonly ExpenseCategory[]) =>
    list.map((cat, idx) => {
      const subCount = cat.subcategories?.length ?? 0;
      return (
        <React.Fragment key={cat.id}>
          {idx > 0 ? <Separator /> : null}
          <ListRow
            icon={<CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />}
            title={cat.name}
            subtitle={
              subCount > 0 ? `${subCount} ${subCount === 1 ? 'subcategory' : 'subcategories'}` : undefined
            }
            rightSlot={
              cat.id === selectedCategoryId ? (
                <Check size={17} color={palette.primary} />
              ) : undefined
            }
            onPress={() => onSelect(cat)}
          />
        </React.Fragment>
      );
    });

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Select Category">
      {renderCategoryRows(primary)}

      {secondarySections.map((section) => (
        <View key={section.heading} className="mt-2">
          <Separator />
          <Text className="px-1 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {section.heading}
          </Text>
          {renderCategoryRows(section.items)}
        </View>
      ))}
    </BottomSheet>
  );
}
