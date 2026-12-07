import React from 'react';

import { useTheme } from '@/core/theme';

import type { CategoryBreakdownItem, CategoryBudgetProgress } from '../domain';

import { CategoryBadge, getBudgetStatusColor, getCategorySwatch } from './categoryVisuals';
import { BreakdownSummaryRow } from './SpendBreakdownRow';

export interface CategorySpendRowProps {
  item: CategoryBreakdownItem;
  budget?: CategoryBudgetProgress;
  totalSpendPaise?: number;
}

export function CategorySpendRow({ item, budget, totalSpendPaise }: CategorySpendRowProps) {
  const { palette, resolvedTheme } = useTheme();
  const barColor = budget
    ? getBudgetStatusColor(budget.status, palette)
    : getCategorySwatch(item.colorToken, resolvedTheme).fg;

  return (
    <BreakdownSummaryRow
      icon={<CategoryBadge icon={item.icon} colorToken={item.colorToken} size="sm" />}
      title={item.categoryName}
      amountPaise={item.amountPaise}
      percentage={budget ? budget.utilizationPct : item.sharePct}
      denominatorPaise={budget ? budget.limitPaise : totalSpendPaise}
      highlightPercentage={Boolean(budget)}
      barColor={barColor}
    />
  );
}
