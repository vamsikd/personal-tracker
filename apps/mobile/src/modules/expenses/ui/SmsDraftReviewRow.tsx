import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CreditCard,
  Tag,
  Trash2,
  TrendingUp,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, SwipeableRow, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDateTime } from '@/core/utils';

import {
  type ExpenseType,
  type InvestmentDirection,
  isUnassignedPaymentSource,
  type PaymentSourceType,
  resolveTransactionAmountSign,
  type TransferDirection,
} from '../domain';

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
  sourceType?: PaymentSourceType | null;
  cardLastFour: string | null;
  /** Optional cash-flow direction (`'out'` | `'in'`) for investment items. */
  investmentDirection?: InvestmentDirection | null;
  /** Optional cash-flow direction (`'in'` | `'out'`) for transfer items so `+` / `−` stays visible. */
  transferDirection?: TransferDirection | null;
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
  onPressCategory?: () => void;
  onPressSource?: () => void;
}

/**
 * Reusable swipeable SMS review row shared across:
 *   - Transactions → In Review
 *   - Add Expense → Paste SMS
 *
 * Shows all fields needed for 1-swipe Approve/Delete without opening the full form,
 * with inline tappable Category & Payment Source chips for instant quick edits.
 */
export function SmsDraftReviewRow({
  item,
  approving = false,
  readOnly = false,
  onApprove,
  onDelete,
  onPress,
  onPressCategory,
  onPressSource,
}: SmsDraftReviewRowProps) {
  const { palette } = useTheme();
  const isInvestment = item.type === 'investment';
  const isInvestmentIn = isInvestment && item.investmentDirection === 'in';
  const isIncoming = item.type === 'income' || item.type === 'refund' || isInvestmentIn;
  const isTransfer = item.type === 'transfer';

  const sourceLabel = item.paymentSourceName || 'Other';
  const needsPaymentSource = isUnassignedPaymentSource(item.paymentSourceId, item.sourceType);

  const headerTitle = item.merchant?.trim() || item.senderFallback || 'Unknown merchant';

  const resolvedCategoryLabel = isTransfer
    ? item.categoryName?.trim() || 'Transfer'
    : item.categoryName?.trim() ||
      (item.type === 'income'
        ? 'Other Income'
        : isInvestment
          ? 'Other'
          : 'Other');
  const metadataLine = `${resolvedCategoryLabel} · ${sourceLabel}`;
  const dateTimeLabel = formatDisplayDateTime(item.dateIso, item.receivedAtIso);
  const showInlinePickers = !readOnly && Boolean(onPressCategory || onPressSource);

  const rowContent = (
    <View className="min-h-[60px] flex-row items-center gap-2.5 py-2.5">
      <View
        style={{
          backgroundColor: isIncoming
            ? `${palette.success}22`
            : isTransfer || isInvestment
              ? palette.primarySoft
              : `${palette.destructive}22`,
        }}
        className="h-9 w-9 items-center justify-center rounded-xl"
      >
        {isIncoming ? (
          <ArrowDownLeft size={17} color={palette.success} strokeWidth={2.25} />
        ) : isTransfer ? (
          <ArrowLeftRight size={16} color={palette.primary} strokeWidth={2.25} />
        ) : isInvestment ? (
          <TrendingUp size={16} color={palette.primary} strokeWidth={2.25} />
        ) : (
          <ArrowUpRight size={17} color={palette.destructive} strokeWidth={2.25} />
        )}
      </View>

      <View className="flex-1 gap-1">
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
            sign={resolveTransactionAmountSign(
              item.type,
              item.transferDirection,
              undefined,
              item.investmentDirection,
            )}
            tone={isIncoming ? 'income' : isTransfer ? 'muted' : isInvestment ? 'default' : 'expense'}
          />
        </View>

        {showInlinePickers ? (
          <View className="flex-row flex-wrap items-center gap-1.5">
            {onPressCategory ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Change category (${resolvedCategoryLabel})`}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                onPress={onPressCategory}
                className="max-w-[48%] flex-row items-center gap-1 rounded-lg border border-border bg-muted px-2 py-0.5 active:opacity-75"
              >
                <Tag size={11} color={palette.mutedForeground} />
                <Text variant="caption" numberOfLines={1} className="shrink text-foreground">
                  {resolvedCategoryLabel}
                </Text>
                <ChevronDown size={12} color={palette.mutedForeground} />
              </Pressable>
            ) : null}

            {onPressSource ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  needsPaymentSource
                    ? 'Select payment source (required)'
                    : `Change payment source (${sourceLabel})`
                }
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                onPress={onPressSource}
                className={
                  needsPaymentSource
                    ? 'max-w-[48%] flex-row items-center gap-1 rounded-lg border border-warning/50 bg-warning/10 px-2 py-0.5 active:opacity-75'
                    : 'max-w-[48%] flex-row items-center gap-1 rounded-lg border border-border bg-muted px-2 py-0.5 active:opacity-75'
                }
              >
                <CreditCard
                  size={11}
                  color={needsPaymentSource ? palette.warning : palette.mutedForeground}
                />
                <Text
                  variant="caption"
                  numberOfLines={1}
                  className={
                    needsPaymentSource ? 'shrink font-medium text-warning' : 'shrink text-foreground'
                  }
                >
                  {needsPaymentSource ? 'Select Source' : sourceLabel}
                </Text>
                <ChevronDown
                  size={12}
                  color={needsPaymentSource ? palette.warning : palette.mutedForeground}
                />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Text
            variant="caption"
            numberOfLines={1}
            className={isTransfer ? 'text-muted-foreground' : 'text-foreground'}
          >
            {metadataLine}
          </Text>
        )}

        <Text
          variant="caption"
          tabular
          numberOfLines={1}
          className={isTransfer ? 'opacity-80' : undefined}
        >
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
          exitDirection: needsPaymentSource ? undefined : 'right',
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
