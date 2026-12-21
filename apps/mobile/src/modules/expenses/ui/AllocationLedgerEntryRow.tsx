import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarCheck2,
  Clock,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, Badge, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayTime } from '@/core/utils';

import type { BucketLedgerRow } from '../domain';

export interface AllocationLedgerEntryRowProps {
  row: BucketLedgerRow;
  canWrite: boolean;
  onPress?: (row: BucketLedgerRow) => void;
}

function resolveRowIcon(row: BucketLedgerRow, palette: ReturnType<typeof useTheme>['palette']) {
  if (row.isPreview) {
    return { Icon: Clock, color: palette.mutedForeground, bgClass: 'bg-muted' };
  }
  switch (row.entryKind) {
    case 'transfer_in':
    case 'closing_sweep_in':
      return { Icon: ArrowDownLeft, color: palette.success, bgClass: 'bg-muted' };
    case 'transfer_out':
    case 'closing_sweep_out':
      return { Icon: ArrowUpRight, color: palette.destructive, bgClass: 'bg-muted' };
    case 'monthly_closing':
      return { Icon: CalendarCheck2, color: palette.primary, bgClass: 'bg-primary-soft' };
    case 'savings_sweep':
      return { Icon: Sparkles, color: palette.success, bgClass: 'bg-muted' };
    case 'adjustment':
      return { Icon: SlidersHorizontal, color: palette.warning, bgClass: 'bg-muted' };
  }
}

export function AllocationLedgerEntryRow({
  row,
  canWrite,
  onPress,
}: AllocationLedgerEntryRowProps) {
  const { palette } = useTheme();
  const { Icon, color, bgClass } = resolveRowIcon(row, palette);
  const isEditable =
    canWrite && !row.isPreview && !row.isSystem && !row.isLegacyAdjustment && row.entry !== null;
  const isPositive = row.amountPaise > 0;
  const isNegative = row.amountPaise < 0;
  const isManualNoteTitle = !row.isSystem && Boolean(row.note);

  const primaryTitle = isManualNoteTitle && row.note ? row.note : row.label;
  const timeLabel = formatDisplayTime(row.entryAt);
  const subtitleParts: string[] = [];
  if (row.counterpartyBucketName) {
    const arrow = isPositive ? 'From' : 'To';
    subtitleParts.push(`${arrow} ${row.counterpartyBucketName}`);
  } else if (row.isSystem && row.note) {
    subtitleParts.push(row.note);
  }

  const content = (
    <View
      className={`min-h-[54px] flex-row items-center gap-3 py-2 ${row.isPreview ? 'opacity-65' : ''}`}
    >
      <View className={`h-10 w-10 items-center justify-center rounded-xl ${bgClass}`}>
        <Icon size={18} color={color} />
      </View>

      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Text
            variant="body"
            numberOfLines={1}
            className={isManualNoteTitle ? 'shrink font-medium uppercase' : 'shrink font-medium'}
          >
            {primaryTitle}
          </Text>
          {row.isPreview ? <Badge label="Preview" variant="default" /> : null}
          {!row.isPreview && row.isSystem ? <Badge label="Auto" variant="default" /> : null}
        </View>
        {subtitleParts.length > 0 ? (
          <Text variant="caption" numberOfLines={1}>
            {subtitleParts.join(' · ')}
          </Text>
        ) : null}
      </View>

      <View className="items-end gap-0.5">
        <AmountText
          paise={Math.abs(row.amountPaise)}
          round
          sign={isPositive ? 'plus' : isNegative ? 'minus' : 'none'}
          tone={isPositive ? 'income' : isNegative ? 'destructive' : 'muted'}
        />
        {timeLabel ? (
          <Text variant="caption" tabular>
            {timeLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (isEditable && onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Edit ${row.label}`}
        onPress={() => onPress(row)}
        className="active:opacity-75"
      >
        {content}
      </Pressable>
    );
  }

  return content;
}
