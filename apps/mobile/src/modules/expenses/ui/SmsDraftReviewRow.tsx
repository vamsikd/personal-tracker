import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Trash2,
} from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { AmountText, SwipeableRow, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate } from '@/core/utils';

import type { ExpenseType } from '../domain';

export interface SmsReviewItem {
  amountPaise: number;
  type: ExpenseType;
  merchant: string | null;
  senderFallback?: string;
  dateIso: string;
  /** Optional full SMS received timestamp so In Review can show date + time (`07 Dec, 11:45 AM`). */
  receivedAtIso?: string;
  categoryName?: string | null;
  paymentSourceId: string | null;
  paymentSourceName: string;
  cardLastFour: string | null;
  /** Optional `From → To` direction label shown on Line 2 for detected transfers (replaces category). */
  transferDirectionLabel?: string | null;
}

export interface SmsDraftReviewRowProps {
  item: SmsReviewItem;
  approving?: boolean;
  readOnly?: boolean;
  onApprove?: () => void;
  onDelete?: () => void;
  onPress?: () => void;
}

function formatDateAndTime(dateIso: string, receivedAtIso?: string): string {
  const fullDate = formatDisplayDate(dateIso); // "07 Dec 2026"
  if (!receivedAtIso) {
    return fullDate;
  }
  const dt = new Date(receivedAtIso);
  if (Number.isNaN(dt.getTime())) {
    return fullDate;
  }
  const rawHours = dt.getHours();
  const period = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 || 12;
  const mins = String(dt.getMinutes()).padStart(2, '0');
  const shortDate = fullDate.replace(/\s+\d{4}$/, ''); // "07 Dec"
  return `${shortDate}, ${hours12}:${mins} ${period}`;
}

/**
 * Reusable swipeable SMS review row shared across:
 *   - Transactions → In Review
 *   - Add Expense → Paste SMS
 *
 * Shows all 6 fields needed for 1-swipe Approve/Delete without opening Edit:
 *   Left:  Directional icon (red outgoing / green incoming / blue transfer)
 *   Mid 1: Counterparty / Merchant name (goes into Notes)
 *   Mid 2: Category (defaults to Other / Other Income) · Payment Source
 *   Right: Signed Amount over Date & Time (matches TransactionRow)
 */
export function SmsDraftReviewRow({
  item,
  approving = false,
  readOnly = false,
  onApprove,
  onDelete,
  onPress,
}: SmsDraftReviewRowProps) {
  const { palette } = useTheme();
  const isIncoming = item.type === 'income' || item.type === 'refund';
  const isTransfer = item.type === 'transfer';

  const sourceLabel = item.paymentSourceName || 'Other';

  const headerTitle = item.merchant?.trim() || item.senderFallback || 'Unknown merchant';

  const resolvedCategoryLabel =
    item.categoryName?.trim() || (item.type === 'income' ? 'Other Income' : 'Other');
  const metadataLine = isTransfer
    ? item.transferDirectionLabel?.trim() || sourceLabel
    : `${resolvedCategoryLabel} · ${sourceLabel}`;
  const dateTimeLabel = formatDateAndTime(item.dateIso, item.receivedAtIso);

  const rowContent = (
    <View className="min-h-[60px] flex-row items-center gap-2.5 py-2.5">
      <View
        style={{
          backgroundColor: isIncoming
            ? `${palette.success}22`
            : isTransfer
              ? palette.primarySoft
              : `${palette.destructive}22`,
        }}
        className="h-9 w-9 items-center justify-center rounded-xl"
      >
        {isIncoming ? (
          <ArrowDownLeft size={17} color={palette.success} strokeWidth={2.25} />
        ) : isTransfer ? (
          <ArrowLeftRight size={16} color={palette.primary} strokeWidth={2.25} />
        ) : (
          <ArrowUpRight size={17} color={palette.destructive} strokeWidth={2.25} />
        )}
      </View>

      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text
            variant="body"
            numberOfLines={1}
            className={
              isTransfer
                ? 'flex-1 font-medium uppercase text-muted-foreground'
                : 'flex-1 font-semibold uppercase'
            }
          >
            {headerTitle}
          </Text>
          <AmountText
            paise={item.amountPaise}
            sign={isIncoming ? 'plus' : isTransfer ? 'none' : 'minus'}
            tone={isIncoming ? 'income' : isTransfer ? 'muted' : 'expense'}
          />
        </View>
        <Text
          variant="caption"
          numberOfLines={1}
          className={isTransfer ? 'text-muted-foreground' : 'text-foreground'}
        >
          {metadataLine}
        </Text>
        <Text variant="caption" numberOfLines={1} className={isTransfer ? 'opacity-80' : undefined}>
          {dateTimeLabel}
        </Text>
      </View>
    </View>
  );

  if (readOnly || !onApprove || !onDelete) {
    return rowContent;
  }

  return (
    <SwipeableRow
      accessibilityLabel={`Review ${headerTitle}`}
      onPress={onPress}
      leftActions={[
        {
          key: 'approve',
          label: 'Approve',
          backgroundColor: palette.success,
          foregroundColor: palette.successForeground,
          icon: <Check size={16} color={palette.successForeground} strokeWidth={2.5} />,
          loading: approving,
          exitDirection: 'right',
          onPress: onApprove,
        },
      ]}
      rightActions={[
        {
          key: 'delete',
          label: 'Delete',
          backgroundColor: palette.destructive,
          foregroundColor: palette.destructiveForeground,
          icon: <Trash2 size={15} color={palette.destructiveForeground} />,
          exitDirection: 'left',
          onPress: onDelete,
        },
      ]}
    >
      {rowContent}
    </SwipeableRow>
  );
}
