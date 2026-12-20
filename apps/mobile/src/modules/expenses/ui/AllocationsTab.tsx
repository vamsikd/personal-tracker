import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  Landmark,
  PiggyBank,
  Settings2,
  Sparkles,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/feedback';
import {
  AmountText,
  Badge,
  Button,
  Card,
  InfoTip,
  SectionCard,
  Separator,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import type {
  AllocationBucketReportItem,
  AllocationReport,
  MonthReconciliation,
  MonthWindow,
} from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface AllocationsTabProps {
  selectedMonth: MonthWindow;
  allocationReport: AllocationReport;
  reconciliation: MonthReconciliation;
  canWrite: boolean;
  isCreatingStarters: boolean;
  onSelectBucketForMonthEdit: (
    item: AllocationBucketReportItem,
    suggestedGapAdjustmentPaise?: number | null,
  ) => void;
  onOpenManageBuckets: (initialMode: 'list' | 'create') => void;
  onCreateStarterBuckets: () => void;
  onJumpToAccounts: () => void;
  isMonthClosed?: boolean;
  nextMonthShortLabel?: string;
  onOpenCloseMonth?: () => void;
}

function getReconciliationBadge(reconciliation: MonthReconciliation): {
  label: string;
  variant: 'success' | 'warning' | 'destructive';
} {
  switch (reconciliation.status) {
    case 'balanced':
      return { label: 'Balanced ✓', variant: 'success' };
    case 'unallocated':
      return { label: 'Unallocated', variant: 'warning' };
    case 'over_allocated':
      return { label: 'Over-allocated', variant: 'destructive' };
  }
}

export function AllocationsTab({
  selectedMonth,
  allocationReport,
  reconciliation,
  canWrite,
  isCreatingStarters,
  onSelectBucketForMonthEdit,
  onOpenManageBuckets,
  onCreateStarterBuckets,
  onJumpToAccounts,
  isMonthClosed = false,
  nextMonthShortLabel,
  onOpenCloseMonth,
}: AllocationsTabProps) {
  const { palette } = useTheme();
  const statusBadge = getReconciliationBadge(reconciliation);
  const asOfLabel = formatDisplayDate(selectedMonth.endDate);

  const quickAdjustTarget =
    allocationReport.items.find((i) => i.bucket.kind === 'standalone' && i.bucket.isActive) ??
    allocationReport.items[allocationReport.items.length - 1] ??
    null;

  return (
    <View className="gap-3">
      <Card className="gap-3">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1 flex-row items-center gap-1.5">
            <Text variant="body" numberOfLines={1} className="shrink font-semibold">
              Month-End Reconciliation
            </Text>
            <InfoTip
              title="Balance Sheet Equation"
              message="Your real liquid net position (Bank & Cash closing − Credit Card dues + Pending Receivables as of month-end) should equal the sum of your virtual allocation buckets."
            />
          </View>
          <Badge label={statusBadge.label} variant={statusBadge.variant} />
        </View>

        <View className="gap-1.5 rounded-xl border border-border bg-muted/60 px-3 py-2.5">
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption">Bank &amp; Cash</Text>
            <AmountText
              paise={reconciliation.bankAndCashClosingPaise}
              round
              size="sm"
              sign="auto"
            />
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption">
              {reconciliation.creditCardsSignedClosingPaise > 0
                ? 'Credit Cards (Credit)'
                : 'Credit Cards (Due)'}
            </Text>
            <AmountText
              paise={reconciliation.creditCardsSignedClosingPaise}
              round
              size="sm"
              sign="auto"
              tone={
                reconciliation.creditCardsSignedClosingPaise < 0
                  ? 'destructive'
                  : reconciliation.creditCardsSignedClosingPaise > 0
                    ? 'income'
                    : 'muted'
              }
            />
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption" tabular>
              {`Pending Receivables (as of ${asOfLabel})`}
            </Text>
            <AmountText
              paise={reconciliation.pendingReceivablesPaise}
              round
              size="sm"
              sign={reconciliation.pendingReceivablesPaise > 0 ? 'plus' : 'none'}
              tone={reconciliation.pendingReceivablesPaise > 0 ? 'income' : 'muted'}
            />
          </View>
          <Separator />
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="body" className="font-semibold">
              Real Net Position
            </Text>
            <AmountText
              paise={reconciliation.realNetPositionPaise}
              round
              size="md"
              sign="auto"
              tone={reconciliation.realNetPositionPaise < 0 ? 'destructive' : 'default'}
            />
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="body" className="font-semibold">
              Total Allocations
            </Text>
            <AmountText
              paise={reconciliation.totalAllocationsClosingPaise}
              round
              size="md"
              sign="auto"
              tone={reconciliation.totalAllocationsClosingPaise < 0 ? 'destructive' : 'default'}
            />
          </View>
        </View>

        {reconciliation.status === 'balanced' ? (
          <View className="flex-row items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2">
            <CheckCircle2 size={16} color={palette.success} />
            <Text variant="caption" className="flex-1 text-foreground">
              {`Real balances match your virtual allocations for ${selectedMonth.fullLabel}.`}
            </Text>
          </View>
        ) : (
          <View className="gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5">
            <View className="flex-row items-start gap-2">
              <View className="mt-0.5">
                <AlertTriangle size={15} color={palette.warning} />
              </View>
              <Text variant="caption" tabular className="flex-1 text-foreground">
                {reconciliation.status === 'unallocated'
                  ? `${formatPaise(reconciliation.gapPaise, { round: true, spaced: true })} is unallocated. Assign it to a bucket or check opening balances.`
                  : `Allocations exceed real net position by ${formatPaise(Math.abs(reconciliation.gapPaise), { round: true, spaced: true })}. Adjust a bucket or check accounts.`}
              </Text>
            </View>
            <View className="flex-row gap-2">
              {canWrite && quickAdjustTarget ? (
                <Button
                  label="Quick Adjust"
                  variant="primary"
                  size="sm"
                  leftIcon={<Sparkles size={14} color={palette.primaryForeground} />}
                  onPress={() =>
                    onSelectBucketForMonthEdit(quickAdjustTarget, reconciliation.gapPaise)
                  }
                  className="flex-1"
                />
              ) : null}
              <Button
                label="Review Accounts"
                variant="secondary"
                size="sm"
                leftIcon={<Landmark size={14} color={palette.foreground} />}
                onPress={onJumpToAccounts}
                className="flex-1"
              />
            </View>
          </View>
        )}
      </Card>

      <SectionCard
        title="Virtual Allocations"
        icon={<PiggyBank size={16} color={palette.primary} />}
        count={allocationReport.items.length}
        rightSlot={
          canWrite ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Manage allocation buckets"
              onPress={() => onOpenManageBuckets('list')}
              className="flex-row items-center gap-1 rounded-lg py-1 pl-2 active:opacity-75"
            >
              <Settings2 size={14} color={palette.primary} />
              <Text variant="caption" className="font-semibold text-primary">
                Manage
              </Text>
            </Pressable>
          ) : undefined
        }
        compact
      >
        {allocationReport.items.length === 0 ? (
          <View className="gap-3 py-2">
            <EmptyState
              icon={<PiggyBank size={22} color={palette.primary} />}
              title="No allocation buckets yet"
              description="Group your net liquid cash into virtual sinking funds for categories, investments, and buffer savings."
            />
            {canWrite ? (
              <View className="gap-2">
                <Button
                  label={isCreatingStarters ? 'Creating...' : 'Create Starter Buckets'}
                  loading={isCreatingStarters}
                  leftIcon={<Sparkles size={15} color={palette.primaryForeground} />}
                  onPress={onCreateStarterBuckets}
                />
                <Button
                  label="Create Custom Bucket"
                  variant="secondary"
                  onPress={() => onOpenManageBuckets('create')}
                />
              </View>
            ) : null}
          </View>
        ) : (
          <View className="pt-1">
            {allocationReport.items.map((item, idx) => {
              const breakdownParts = [
                `Open ${formatPaise(item.openingPaise, { round: true, spaced: true })}`,
                `+${formatPaise(item.contributionPaise, { round: true, spaced: true })}`,
                item.actualUsedPaise < 0
                  ? `+${formatPaise(Math.abs(item.actualUsedPaise), { round: true, spaced: true })}`
                  : `−${formatPaise(item.actualUsedPaise, { round: true, spaced: true })}`,
                ...(item.adjustmentPaise !== 0
                  ? [
                      `${item.adjustmentPaise > 0 ? '+' : '−'}${formatPaise(Math.abs(item.adjustmentPaise), { round: true, spaced: true })} adj`,
                    ]
                  : []),
              ];

              const rowBody = (
                <View className="min-h-[58px] flex-row items-center gap-3 py-2">
                  <CategoryBadge
                    icon={item.bucket.icon}
                    colorToken={item.bucket.colorToken}
                    size="sm"
                  />
                  <View className="flex-1 gap-0.5">
                    <View className="flex-row items-center gap-1.5">
                      <Text variant="body" numberOfLines={1} className="shrink font-medium">
                        {item.bucket.name}
                      </Text>
                      {!item.bucket.isActive ? <Badge label="Inactive" variant="default" /> : null}
                      {item.contributionSource === 'override' ? (
                        <Badge label="Override" variant="primary" />
                      ) : null}
                    </View>
                    <Text variant="caption" tabular numberOfLines={1}>
                      {breakdownParts.join(' · ')}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-1">
                    <AmountText
                      paise={item.closingPaise}
                      round
                      sign="auto"
                      tone={item.closingPaise < 0 ? 'destructive' : 'default'}
                    />
                    {canWrite ? <ChevronRight size={16} color={palette.mutedForeground} /> : null}
                  </View>
                </View>
              );

              return (
                <React.Fragment key={item.bucket.id}>
                  {idx > 0 ? <Separator /> : null}
                  {canWrite ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${item.bucket.name} for ${selectedMonth.fullLabel}`}
                      onPress={() => onSelectBucketForMonthEdit(item, null)}
                      className="active:opacity-75"
                    >
                      {rowBody}
                    </Pressable>
                  ) : (
                    rowBody
                  )}
                </React.Fragment>
              );
            })}

            <Separator />
            <View className="flex-row items-center justify-between pt-2.5">
              <Text variant="body" className="font-semibold">
                Total Allocations
              </Text>
              <AmountText
                paise={allocationReport.totalClosingPaise}
                round
                size="md"
                sign="auto"
                tone={allocationReport.totalClosingPaise < 0 ? 'destructive' : 'default'}
              />
            </View>
          </View>
        )}
      </SectionCard>

      {canWrite && onOpenCloseMonth && nextMonthShortLabel ? (
        <Button
          label={`${isMonthClosed ? 'Re-close' : 'Close'} ${selectedMonth.shortLabel} → Carry to ${nextMonthShortLabel}`}
          variant="secondary"
          leftIcon={<CalendarCheck2 size={16} color={palette.foreground} />}
          onPress={onOpenCloseMonth}
        />
      ) : null}
    </View>
  );
}
