import {
  ArrowLeftRight,
  ChevronLeft,
  History,
  Pencil,
  Plus,
  Receipt,
  SlidersHorizontal,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/feedback';
import {
  AmountText,
  Badge,
  Button,
  Card,
  SectionCard,
  Separator,
  TabBar,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import {
  type AllocationBucket,
  type AllocationBucketEntry,
  type AllocationBucketReportItem,
  type AllocationEntry,
  bucketIncludesInvestments,
  type BucketLedgerRow,
  type BucketLedgerScope,
  computeAllocationBucketEntries,
  computeBucketLedgerEntries,
  type Expense,
  type ExpenseCategory,
  getAllocationBucketCategoryIds,
  getAllocationBucketMonthEndPolicy,
  type MonthlyBalanceSnapshot,
  type MonthWindow,
} from '../domain';

import { AllocationLedgerEntryRow } from './AllocationLedgerEntryRow';
import {
  AllocationLedgerFilterSheet,
  type AllocationLedgerTypeFilter,
} from './AllocationLedgerFilterSheet';
import { CategoryBadge } from './categoryVisuals';

type BucketDetailTab = 'ledger' | 'transactions';

export interface AllocationBucketDetailViewProps {
  selectedMonth: MonthWindow;
  isMonthClosed: boolean;
  item: AllocationBucketReportItem;
  allEntries: readonly AllocationEntry[];
  allSnapshots: readonly MonthlyBalanceSnapshot[];
  monthExpenses: readonly Expense[];
  categoryById: ReadonlyMap<string, ExpenseCategory>;
  canWrite: boolean;
  onBack: () => void;
  onEditBucket: (bucket: AllocationBucket) => void;
  onTransferForBucket: (item: AllocationBucketReportItem) => void;
  onEditLedgerEntry: (entry: AllocationEntry) => void;
  onAddMissingForBucket: (bucket: AllocationBucket) => void;
  onSelectTransaction: (expenseId: string) => void;
}

function formatBucketScopeLabel(
  bucket: AllocationBucket,
  categoryById: ReadonlyMap<string, ExpenseCategory>,
): string {
  const catNames = getAllocationBucketCategoryIds(bucket).map(
    (id) => categoryById.get(id)?.name ?? id,
  );
  const includesInv = bucketIncludesInvestments(bucket);
  const units = includesInv ? ['Investments', ...catNames] : catNames;
  if (units.length === 0) {
    return 'Standalone';
  }
  if (units.length <= 2) {
    return units.join(', ');
  }
  return `${units[0]}, ${units[1]} +${units.length - 2}`;
}

function BucketTransactionRow({
  entry,
  category,
  onPress,
}: {
  entry: AllocationBucketEntry;
  category?: ExpenseCategory;
  onPress: () => void;
}) {
  const tx = entry.transaction;
  const title = tx.merchant?.trim() || tx.notes?.trim() || tx.categoryName;
  const dateLabel = formatDisplayDate(tx.transactionDate);
  const sourceLabel = tx.paymentSourceName || 'Other';
  const isInflow = entry.signedDeltaPaise > 0;
  const isOutflow = entry.signedDeltaPaise < 0;
  const isSharedSplit =
    entry.personalSharePaise !== null && entry.personalSharePaise !== tx.amountPaise;
  const subtitle = isSharedSplit
    ? `${dateLabel} · Personal ${formatPaise(entry.personalSharePaise ?? 0, { round: true })} of ${formatPaise(tx.amountPaise, { round: true })}`
    : `${dateLabel} · ${sourceLabel}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${title} transaction`}
      onPress={onPress}
      className="min-h-[54px] flex-row items-center gap-3 py-2 active:opacity-75"
    >
      <CategoryBadge
        icon={category?.icon ?? 'tag'}
        colorToken={category?.colorToken ?? 'blue'}
        size="md"
      />
      <View className="flex-1 gap-0.5">
        <Text variant="body" numberOfLines={1} className="font-medium uppercase">
          {title}
        </Text>
        <Text variant="caption" numberOfLines={1} tabular>
          {subtitle}
        </Text>
      </View>
      <View className="items-end gap-0.5">
        <AmountText
          paise={Math.abs(entry.signedDeltaPaise)}
          sign={isInflow ? 'plus' : isOutflow ? 'minus' : 'none'}
          tone={isInflow ? 'income' : isOutflow ? 'expense' : 'muted'}
        />
        <Text variant="caption" tabular>
          {`Bal ${formatPaise(entry.runningBalanceAfterPaise, { round: true })}`}
        </Text>
      </View>
    </Pressable>
  );
}

export function AllocationBucketDetailView({
  selectedMonth,
  isMonthClosed,
  item,
  allEntries,
  allSnapshots,
  monthExpenses,
  categoryById,
  canWrite,
  onBack,
  onEditBucket,
  onTransferForBucket,
  onEditLedgerEntry,
  onAddMissingForBucket,
  onSelectTransaction,
}: AllocationBucketDetailViewProps) {
  const { palette } = useTheme();
  const { bucket } = item;
  const hasLinkedTransactions =
    getAllocationBucketCategoryIds(bucket).length > 0 || bucketIncludesInvestments(bucket);
  const isSweepPolicy = getAllocationBucketMonthEndPolicy(bucket) === 'sweep_to_buffer';
  const isNegative = item.closingPaise < 0;

  const [detailTab, setDetailTab] = useState<BucketDetailTab>('ledger');
  const [ledgerScope, setLedgerScope] = useState<BucketLedgerScope>('month');
  const [entryFilter, setEntryFilter] = useState<AllocationLedgerTypeFilter>('all');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const ledger = useMemo(
    () =>
      computeBucketLedgerEntries({
        item,
        allEntries,
        allSnapshots,
        monthKey: selectedMonth.monthKey,
        monthShortLabel: selectedMonth.shortLabel,
        scope: ledgerScope,
        isMonthClosed,
      }),
    [allEntries, allSnapshots, isMonthClosed, item, ledgerScope, selectedMonth.monthKey, selectedMonth.shortLabel],
  );

  const filteredLedgerRows = useMemo(() => {
    if (entryFilter === 'all') {
      return ledger.rows;
    }
    if (entryFilter === 'transfers') {
      return ledger.rows.filter(
        (row) =>
          row.entryKind === 'transfer_out' ||
          row.entryKind === 'transfer_in' ||
          row.entryKind === 'closing_sweep_out' ||
          row.entryKind === 'closing_sweep_in',
      );
    }
    return ledger.rows.filter(
      (row) =>
        row.entryKind === 'monthly_closing' ||
        row.entryKind === 'savings_sweep' ||
        row.entryKind === 'closing_sweep_out' ||
        row.entryKind === 'closing_sweep_in',
    );
  }, [entryFilter, ledger.rows]);

  const activeFilterCount =
    (ledgerScope !== 'month' ? 1 : 0) + (entryFilter !== 'all' ? 1 : 0);

  const transactionEntries = useMemo(
    () =>
      hasLinkedTransactions ? computeAllocationBucketEntries(item, monthExpenses) : [],
    [hasLinkedTransactions, item, monthExpenses],
  );

  const netTransfersAndAdjPaise =
    item.transfersNetPaise + item.adjustmentPaise + item.closingSweepNetPaise + item.savingsSweepPaise;
  const openingPlusAllocatedPaise = item.openingPaise + item.contributionPaise;

  const handleRowPress = (row: BucketLedgerRow) => {
    if (row.entry) {
      onEditLedgerEntry(row.entry);
    }
  };

  return (
    <View className="gap-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to allocations"
        onPress={onBack}
        className="min-h-[40px] flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
      >
        <ChevronLeft size={16} color={palette.primary} />
        <Text variant="caption" className="font-semibold text-primary">
          Back to Allocations
        </Text>
      </Pressable>

      <Card className="gap-3">
        <View className="flex-row items-center gap-3">
          <CategoryBadge icon={bucket.icon} colorToken={bucket.colorToken} size="md" />
          <View className="flex-1 gap-0.5">
            <View className="flex-row flex-wrap items-center gap-1.5">
              <Text variant="body" numberOfLines={1} className="shrink font-semibold">
                {bucket.name}
              </Text>
              {!bucket.isActive ? <Badge label="Inactive" variant="default" /> : null}
              {item.contributionSource === 'override' ? (
                <Badge label="Override" variant="primary" />
              ) : null}
              {isSweepPolicy ? <Badge label="Sweep" variant="warning" /> : null}
            </View>
            <Text variant="caption" numberOfLines={1}>
              {`${formatBucketScopeLabel(bucket, categoryById)} · ${selectedMonth.fullLabel}`}
            </Text>
          </View>
        </View>

        <View className="flex-row items-end justify-between gap-2">
          <View className="gap-0.5">
            <Text variant="caption">Closing Balance</Text>
            <AmountText
              paise={item.closingPaise}
              round
              size="hero"
              sign="auto"
              tone={isNegative ? 'destructive' : 'default'}
            />
          </View>
          <View className="items-end gap-0.5">
            <Text variant="caption">Opening</Text>
            <AmountText
              paise={item.openingPaise}
              round
              size="sm"
              sign="auto"
              tone={item.openingPaise < 0 ? 'destructive' : 'muted'}
            />
          </View>
        </View>

        <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption">Allocated</Text>
            <AmountText
              paise={item.contributionPaise}
              round
              size="sm"
              sign={item.contributionPaise > 0 ? 'plus' : 'none'}
              tone={item.contributionPaise > 0 ? 'income' : 'muted'}
            />
          </View>
          <View className="mx-2 h-7 w-px bg-border" />
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption">Used</Text>
            <AmountText
              paise={Math.abs(item.actualUsedPaise)}
              round
              size="sm"
              sign={item.actualUsedPaise > 0 ? 'minus' : item.actualUsedPaise < 0 ? 'plus' : 'none'}
              tone={
                item.actualUsedPaise > 0
                  ? 'destructive'
                  : item.actualUsedPaise < 0
                    ? 'income'
                    : 'muted'
              }
            />
          </View>
          <View className="mx-2 h-7 w-px bg-border" />
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption">Moves</Text>
            <AmountText
              paise={netTransfersAndAdjPaise}
              round
              size="sm"
              sign="auto"
              tone={
                netTransfersAndAdjPaise > 0
                  ? 'income'
                  : netTransfersAndAdjPaise < 0
                    ? 'destructive'
                    : 'muted'
              }
            />
          </View>
        </View>

        {canWrite ? (
          <View className="flex-row gap-2 pt-1">
            <Button
              label={isNegative ? 'Refill' : 'Transfer'}
              variant="primary"
              size="sm"
              leftIcon={<ArrowLeftRight size={14} color={palette.primaryForeground} />}
              onPress={() => onTransferForBucket(item)}
              className="flex-1"
            />
            <Button
              label="Edit"
              variant="secondary"
              size="sm"
              leftIcon={<Pencil size={14} color={palette.foreground} />}
              onPress={() => onEditBucket(bucket)}
              className="flex-1"
            />
            {hasLinkedTransactions ? (
              <Button
                label="Add"
                variant="secondary"
                size="sm"
                leftIcon={<Plus size={14} color={palette.foreground} />}
                onPress={() => onAddMissingForBucket(bucket)}
                className="flex-1"
              />
            ) : null}
          </View>
        ) : null}
      </Card>

      {hasLinkedTransactions ? (
        <TabBar<BucketDetailTab>
          accessibilityLabel="Bucket detail view"
          value={detailTab}
          onChange={setDetailTab}
          options={[
            { value: 'ledger', label: 'Ledger', Icon: History },
            { value: 'transactions', label: 'Transactions', Icon: Receipt },
          ]}
        />
      ) : null}

      {detailTab === 'ledger' || !hasLinkedTransactions ? (
        <SectionCard
          title="Allocation Ledger"
          icon={<History size={16} color={palette.primary} />}
          count={filteredLedgerRows.length}
          rightSlot={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Filter allocation ledger"
              onPress={() => setFilterSheetOpen(true)}
              className="min-h-[36px] flex-row items-center gap-1.5 rounded-lg px-2 py-1 active:opacity-75"
            >
              {activeFilterCount > 0 ? (
                <Text variant="caption" className="font-semibold text-primary">
                  {ledgerScope === 'all_time' && entryFilter === 'all'
                    ? 'All Time'
                    : `${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'}`}
                </Text>
              ) : null}
              <SlidersHorizontal
                size={15}
                color={activeFilterCount > 0 ? palette.primary : palette.mutedForeground}
              />
            </Pressable>
          }
          compact
        >
          <View className="gap-1.5 pt-1">
            <View className="flex-row items-center justify-between border-b border-border py-2">
              <View className="flex-1 pr-2">
                <Text variant="caption" className="font-medium text-foreground">
                  {ledgerScope === 'all_time' && ledger.openingMonthKey
                    ? `Starting Balance (${ledger.openingMonthKey})`
                    : `Opening Balance (${selectedMonth.shortLabel})`}
                </Text>
              </View>
              <AmountText
                paise={ledger.openingPaise}
                round
                size="sm"
                sign="auto"
                tone={ledger.openingPaise < 0 ? 'destructive' : 'muted'}
              />
            </View>

            {filteredLedgerRows.length === 0 ? (
              <EmptyState
                icon={<History size={20} color={palette.primary} />}
                title={
                  activeFilterCount > 0 ? 'No matching entries' : 'No ledger entries yet'
                }
                description={
                  activeFilterCount > 0
                    ? 'Adjust or reset your ledger filters to see more entries.'
                    : 'Transfers, manual adjustments, and month-end closing entries will appear here.'
                }
              />
            ) : (
              <View>
                {filteredLedgerRows.map((row, idx) => (
                  <React.Fragment key={row.id}>
                    {idx > 0 ? <Separator /> : null}
                    <AllocationLedgerEntryRow
                      row={row}
                      canWrite={canWrite}
                      onPress={handleRowPress}
                    />
                  </React.Fragment>
                ))}
              </View>
            )}
          </View>
        </SectionCard>
      ) : (
        <SectionCard
          title="Transactions"
          icon={<Receipt size={16} color={palette.primary} />}
          count={transactionEntries.length}
          compact
        >
          <View className="flex-row items-center justify-between border-b border-border py-2">
            <View className="flex-1 pr-2">
              <Text variant="caption" className="font-medium text-foreground">
                {`Opening + Allocated (${selectedMonth.shortLabel})`}
              </Text>
              <Text variant="caption" tabular>
                {`${formatPaise(item.openingPaise, { round: true })} + ${formatPaise(item.contributionPaise, { round: true })}`}
              </Text>
            </View>
            <AmountText
              paise={openingPlusAllocatedPaise}
              round
              size="sm"
              sign="auto"
              tone={openingPlusAllocatedPaise < 0 ? 'destructive' : 'muted'}
            />
          </View>

          {transactionEntries.length === 0 ? (
            <EmptyState
              icon={<Receipt size={20} color={palette.primary} />}
              title={`No transactions in ${selectedMonth.shortLabel}`}
              description={`No expenses, refunds, or investments recorded under ${bucket.name} this month.`}
            />
          ) : (
            <View>
              {transactionEntries.map((entry, idx) => (
                <React.Fragment key={entry.transaction.id}>
                  {idx > 0 ? <Separator /> : null}
                  <BucketTransactionRow
                    entry={entry}
                    category={categoryById.get(entry.transaction.categoryId)}
                    onPress={() => onSelectTransaction(entry.transaction.id)}
                  />
                </React.Fragment>
              ))}
            </View>
          )}
        </SectionCard>
      )}

      <AllocationLedgerFilterSheet
        visible={filterSheetOpen}
        scope={ledgerScope}
        typeFilter={entryFilter}
        onChangeScope={setLedgerScope}
        onChangeTypeFilter={setEntryFilter}
        onReset={() => {
          setLedgerScope('month');
          setEntryFilter('all');
        }}
        onClose={() => setFilterSheetOpen(false)}
      />
    </View>
  );
}
