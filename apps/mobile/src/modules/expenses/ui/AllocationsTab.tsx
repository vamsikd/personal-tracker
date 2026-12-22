import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  PiggyBank,
  Receipt,
  Settings2,
  Sparkles,
} from 'lucide-react-native';
import React, { useMemo } from 'react';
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
import { formatDisplayDate, formatDisplayTime, formatPaise } from '@/core/utils';

import {
  type AllocationBucket,
  type AllocationBucketReportItem,
  type AllocationEntry,
  type AllocationReport,
  computeCurrentMonthSavingsEntries,
  CURRENT_MONTH_SAVINGS_BUCKET_ID,
  type CurrentMonthSavingsEntry,
  type Expense,
  type ExpenseCategory,
  formatLocalDateIso,
  getExpenseTimestamp,
  getFullMonthLabel,
  getFullMonthName,
  getTransactionInvestmentDirection,
  type MonthlyBalanceSnapshot,
  type MonthReconciliation,
  type MonthWindow,
} from '../domain';

import { AllocationBucketDetailView } from './AllocationBucketDetailView';
import { CategoryBadge } from './categoryVisuals';

export interface AllocationsTabProps {
  selectedMonth: MonthWindow;
  allocationReport: AllocationReport;
  reconciliation: MonthReconciliation;
  allAllocationEntries: readonly AllocationEntry[];
  allSnapshots: readonly MonthlyBalanceSnapshot[];
  monthExpenses: readonly Expense[];
  categoryById: ReadonlyMap<string, ExpenseCategory>;
  canWrite: boolean;
  isCreatingStarters: boolean;
  selectedAllocationBucketId: string | null;
  onSelectAllocationBucket: (bucketId: string | null) => void;
  onEditBucket: (bucket: AllocationBucket) => void;
  onOpenTransfer: () => void;
  onTransferForBucket: (item: AllocationBucketReportItem) => void;
  onEditLedgerEntry: (entry: AllocationEntry) => void;
  onAddMissingForBucket: (bucket: AllocationBucket) => void;
  onSelectTransaction: (expenseId: string) => void;
  onOpenManageBuckets: (initialMode: 'list' | 'create') => void;
  onCreateStarterBuckets: () => void;
  isMonthClosed?: boolean;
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

function formatSectionDateHeader(dateIso: string): string {
  const todayIso = formatLocalDateIso(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayIso = formatLocalDateIso(yesterday);

  if (dateIso === todayIso) {
    return `Today, ${formatDisplayDate(dateIso)}`;
  }
  if (dateIso === yesterdayIso) {
    return `Yesterday, ${formatDisplayDate(dateIso)}`;
  }
  return formatDisplayDate(dateIso);
}

function SavingsEntryRow({
  entry,
  category,
  onPress,
}: {
  entry: CurrentMonthSavingsEntry;
  category?: ExpenseCategory;
  onPress: () => void;
}) {
  const tx = entry.transaction;
  const title = tx.merchant?.trim() || tx.notes?.trim() || tx.categoryName;
  const categoryLabel = category?.name ?? tx.categoryName;
  const sourceLabel = tx.paymentSourceName || 'Other';
  const isInflow = entry.signedDeltaPaise > 0;
  const isOutflow = entry.signedDeltaPaise < 0;
  const isSharedSplit =
    entry.personalSharePaise !== null && entry.personalSharePaise !== tx.amountPaise;
  const subtitle = isSharedSplit
    ? `${categoryLabel} · Personal ${formatPaise(entry.personalSharePaise ?? 0, { round: true })} of ${formatPaise(tx.amountPaise, { round: true })}`
    : `${categoryLabel} · ${sourceLabel}`;
  const expenseTimestamp = getExpenseTimestamp(tx);
  const timeLabel = formatDisplayTime(expenseTimestamp);
  const invDir = getTransactionInvestmentDirection(tx);
  const isInvestment = tx.type === 'investment';
  const isInvestmentIn = isInvestment && invDir === 'in';
  const typeTag =
    tx.type === 'refund'
      ? 'Refund'
      : isInvestment
        ? isInvestmentIn
          ? 'Redeem'
          : 'Invest'
        : null;
  const secondaryRightLabel =
    typeTag && timeLabel ? `${typeTag} · ${timeLabel}` : (timeLabel ?? typeTag);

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
        <Text variant="caption" numberOfLines={1} tabular={isSharedSplit}>
          {subtitle}
        </Text>
      </View>
      <View className="items-end gap-0.5">
        <AmountText
          paise={Math.abs(entry.signedDeltaPaise)}
          sign={isInflow ? 'plus' : isOutflow ? 'minus' : 'none'}
          tone={isInflow ? 'income' : isOutflow ? 'expense' : 'muted'}
        />
        {secondaryRightLabel ? (
          <Text variant="caption" tabular>
            {secondaryRightLabel}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function AllocationsTab({
  selectedMonth,
  allocationReport,
  reconciliation,
  allAllocationEntries,
  allSnapshots,
  monthExpenses,
  categoryById,
  canWrite,
  isCreatingStarters,
  selectedAllocationBucketId,
  onSelectAllocationBucket,
  onEditBucket,
  onOpenTransfer,
  onTransferForBucket,
  onEditLedgerEntry,
  onAddMissingForBucket,
  onSelectTransaction,
  onOpenManageBuckets,
  onCreateStarterBuckets,
  isMonthClosed = false,
}: AllocationsTabProps) {
  const { palette } = useTheme();
  const selectedMonthName = getFullMonthName(selectedMonth.month);
  const selectedMonthFullLabel = getFullMonthLabel(selectedMonth);
  const statusBadge = getReconciliationBadge(reconciliation);

  const isViewingSavings = selectedAllocationBucketId === CURRENT_MONTH_SAVINGS_BUCKET_ID;
  const cms = allocationReport.currentMonthSavings;
  const isSavingsSwept =
    allocationReport.postedSavingsSweepPaise !== 0 && allocationReport.unsweptSavingsPaise === 0;
  const displayedSavingsPaise = allocationReport.unsweptSavingsPaise;

  const selectedItem = useMemo(
    () =>
      selectedAllocationBucketId && !isViewingSavings
        ? (allocationReport.items.find((i) => i.bucket.id === selectedAllocationBucketId) ?? null)
        : null,
    [allocationReport.items, isViewingSavings, selectedAllocationBucketId],
  );

  const savingsEntries = useMemo(
    () => (isViewingSavings ? computeCurrentMonthSavingsEntries(monthExpenses) : []),
    [isViewingSavings, monthExpenses],
  );

  const groupedSavingsByDate = useMemo(() => {
    const map = new Map<string, CurrentMonthSavingsEntry[]>();
    for (const entry of savingsEntries) {
      const existing = map.get(entry.transaction.transactionDate);
      if (existing) {
        existing.push(entry);
      } else {
        map.set(entry.transaction.transactionDate, [entry]);
      }
    }
    return [...map.entries()]
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([date, entries]) => ({
        date,
        netDeltaPaise: entries.reduce((sum, e) => sum + e.signedDeltaPaise, 0),
        entries: [...entries].reverse(),
      }));
  }, [savingsEntries]);

  const hasSavingsActivity =
    cms.netSavingsPaise !== 0 ||
    cms.incomePaise !== 0 ||
    cms.expensesBudgetPaise !== 0 ||
    cms.investmentsBudgetPaise !== 0 ||
    cms.oneTimeExpensePaise !== 0;

  // Drill-down: Read-only Current Month Savings breakdown
  if (isViewingSavings) {
    const savingsSubtitleParts = [`Auto-calculated · ${selectedMonthFullLabel}`];
    return (
      <View className="gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to allocations"
          onPress={() => onSelectAllocationBucket(null)}
          className="min-h-[40px] flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
        >
          <ChevronLeft size={16} color={palette.primary} />
          <Text variant="caption" className="font-semibold text-primary">
            Back to Allocations
          </Text>
        </Pressable>

        <Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <CategoryBadge icon="sparkles" colorToken="emerald" size="md" />
            <View className="flex-1 gap-0.5">
              <View className="flex-row items-center gap-1.5">
                <Text variant="body" numberOfLines={1} className="shrink font-semibold">
                  Savings
                </Text>
                <Badge label="Auto" variant="primary" />
              </View>
              <Text variant="caption" numberOfLines={1}>
                {savingsSubtitleParts.join(' ')}
              </Text>
            </View>
          </View>

          <View className="gap-0.5">
            <Text variant="caption">Net Savings</Text>
            <AmountText
              paise={cms.netSavingsPaise}
              round
              size="hero"
              sign="auto"
              tone={
                cms.netSavingsPaise < 0
                  ? 'destructive'
                  : cms.netSavingsPaise > 0
                    ? 'income'
                    : 'default'
              }
            />
          </View>

          <View className="gap-1.5 rounded-xl border border-border bg-muted/60 px-3 py-2.5">
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="caption">Income</Text>
              <AmountText
                paise={cms.incomePaise}
                round
                size="sm"
                sign={cms.incomePaise > 0 ? 'plus' : 'none'}
                tone={cms.incomePaise > 0 ? 'income' : 'muted'}
              />
            </View>
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="caption">Expenses Budget</Text>
              <AmountText
                paise={cms.expensesBudgetPaise}
                round
                size="sm"
                sign={cms.expensesBudgetPaise > 0 ? 'minus' : 'none'}
                tone={cms.expensesBudgetPaise > 0 ? 'destructive' : 'muted'}
              />
            </View>
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="caption">Investments Budget</Text>
              <AmountText
                paise={cms.investmentsBudgetPaise}
                round
                size="sm"
                sign={cms.investmentsBudgetPaise > 0 ? 'minus' : 'none'}
                tone={cms.investmentsBudgetPaise > 0 ? 'destructive' : 'muted'}
              />
            </View>
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="caption">One-Time Expenses</Text>
              <AmountText
                paise={Math.abs(cms.oneTimeExpensePaise)}
                round
                size="sm"
                sign={
                  cms.oneTimeExpensePaise > 0
                    ? 'minus'
                    : cms.oneTimeExpensePaise < 0
                      ? 'plus'
                      : 'none'
                }
                tone={
                  cms.oneTimeExpensePaise > 0
                    ? 'destructive'
                    : cms.oneTimeExpensePaise < 0
                      ? 'income'
                      : 'muted'
                }
              />
            </View>
            <Separator />
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="body" className="font-semibold">
                Savings
              </Text>
              <AmountText
                paise={cms.netSavingsPaise}
                round
                size="md"
                sign="auto"
                tone={
                  cms.netSavingsPaise < 0
                    ? 'destructive'
                    : cms.netSavingsPaise > 0
                      ? 'income'
                      : 'default'
                }
              />
            </View>
          </View>

          <Text variant="caption">
            {`Read-only auto calculation. Sweeps into your chosen savings bucket when you settle ${selectedMonthName}.`}
          </Text>
        </Card>

        {groupedSavingsByDate.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Receipt size={20} color={palette.primary} />}
              title={`No entries in ${selectedMonthName}`}
              description={`No income or One-Time entries recorded in ${selectedMonthFullLabel}.`}
            />
          </Card>
        ) : (
          <View className="gap-3">
            {groupedSavingsByDate.map((group) => (
              <View key={group.date} className="gap-1.5">
                <View className="flex-row items-center justify-between px-1">
                  <Text variant="caption" className="font-semibold text-muted-foreground">
                    {formatSectionDateHeader(group.date)}
                  </Text>
                  {group.netDeltaPaise !== 0 ? (
                    <AmountText
                      paise={group.netDeltaPaise}
                      round
                      size="sm"
                      sign={group.netDeltaPaise > 0 ? 'plus' : 'auto'}
                      tone={group.netDeltaPaise > 0 ? 'income' : 'muted'}
                    />
                  ) : null}
                </View>

                <Card className="px-3 py-1">
                  {group.entries.map((entry, idx) => (
                    <React.Fragment key={entry.transaction.id}>
                      {idx > 0 ? <Separator /> : null}
                      <SavingsEntryRow
                        entry={entry}
                        category={categoryById.get(entry.transaction.categoryId)}
                        onPress={() => onSelectTransaction(entry.transaction.id)}
                      />
                    </React.Fragment>
                  ))}
                </Card>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  }

  // Drill-down: Stateful allocation bucket detail view (Ledger | Transactions sub-tabs)
  if (selectedItem) {
    return (
      <AllocationBucketDetailView
        selectedMonth={selectedMonth}
        isMonthClosed={isMonthClosed}
        item={selectedItem}
        allEntries={allAllocationEntries}
        allSnapshots={allSnapshots}
        monthExpenses={monthExpenses}
        categoryById={categoryById}
        canWrite={canWrite}
        onBack={() => onSelectAllocationBucket(null)}
        onEditBucket={onEditBucket}
        onTransferForBucket={onTransferForBucket}
        onEditLedgerEntry={onEditLedgerEntry}
        onAddMissingForBucket={onAddMissingForBucket}
        onSelectTransaction={onSelectTransaction}
      />
    );
  }

  return (
    <View className="gap-3">
      <Card className="gap-3">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1 flex-row items-center gap-1.5">
            <Text variant="caption" numberOfLines={1} className="shrink">
              Total Allocations
            </Text>
            <InfoTip
              title="Virtual Allocations"
              message="Tracks Opening + Monthly Allocated − Actual Used + Adjustments across all active buckets. See the Home Net Position card for the full balance-sheet breakdown."
            />
          </View>
          <Badge label={statusBadge.label} variant={statusBadge.variant} />
        </View>

        <View className="flex-row items-end justify-between gap-2">
          <AmountText
            paise={allocationReport.totalWithSavingsClosingPaise}
            round
            size="hero"
            sign="auto"
            tone={allocationReport.totalWithSavingsClosingPaise < 0 ? 'destructive' : 'default'}
          />
          <View className="items-end gap-0.5">
            <Text variant="caption">Opening</Text>
            <AmountText
              paise={allocationReport.totalOpeningPaise}
              round
              size="sm"
              sign="auto"
              tone="muted"
            />
          </View>
        </View>

        <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption">Allocated</Text>
            <AmountText
              paise={allocationReport.totalContributionPaise}
              round
              size="sm"
              sign={allocationReport.totalContributionPaise > 0 ? 'plus' : 'none'}
              tone={allocationReport.totalContributionPaise > 0 ? 'income' : 'muted'}
            />
          </View>
          <View className="mx-2 h-7 w-px bg-border" />
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption">Used</Text>
            <AmountText
              paise={Math.abs(allocationReport.totalActualUsedPaise)}
              round
              size="sm"
              sign={
                allocationReport.totalActualUsedPaise > 0
                  ? 'minus'
                  : allocationReport.totalActualUsedPaise < 0
                    ? 'plus'
                    : 'none'
              }
              tone={
                allocationReport.totalActualUsedPaise > 0
                  ? 'destructive'
                  : allocationReport.totalActualUsedPaise < 0
                    ? 'income'
                    : 'muted'
              }
            />
          </View>
          <View className="mx-2 h-7 w-px bg-border" />
          <View className="flex-1 items-center gap-0.5">
            <Text variant="caption">Adj.</Text>
            <AmountText
              paise={allocationReport.totalAdjustmentPaise}
              round
              size="sm"
              sign="auto"
              tone={
                allocationReport.totalAdjustmentPaise > 0
                  ? 'income'
                  : allocationReport.totalAdjustmentPaise < 0
                    ? 'destructive'
                    : 'muted'
              }
            />
          </View>
        </View>

        {reconciliation.status !== 'balanced' ? (
          <View className="flex-row items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2">
            <AlertTriangle size={15} color={palette.warning} />
            <Text variant="caption" tabular className="flex-1 text-foreground">
              {`${formatPaise(Math.abs(reconciliation.gapPaise), { round: true })} ${reconciliation.status === 'unallocated' ? 'unallocated vs Net Position' : 'over Net Position'}`}
            </Text>
          </View>
        ) : null}

        {allocationReport.hasStaleClose ? (
          <View className="flex-row items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2">
            <AlertTriangle size={15} color={palette.warning} />
            <Text variant="caption" className="flex-1 text-foreground">
              {`${selectedMonthName} activity changed after settlement. Re-settle from Overview to sync closing entries.`}
            </Text>
          </View>
        ) : null}
      </Card>

      <SectionCard
        title="Virtual Allocations"
        icon={<PiggyBank size={16} color={palette.primary} />}
        count={allocationReport.items.length}
        rightSlot={
          canWrite ? (
            <View className="flex-row items-center gap-3">
              {allocationReport.items.length >= 1 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Transfer between allocation buckets"
                  onPress={onOpenTransfer}
                  className="flex-row items-center gap-1 rounded-lg py-1 active:opacity-75"
                >
                  <ArrowLeftRight size={14} color={palette.primary} />
                  <Text variant="caption" className="font-semibold text-primary">
                    Transfer
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Manage allocation buckets"
                onPress={() => onOpenManageBuckets('list')}
                className="flex-row items-center gap-1 rounded-lg py-1 active:opacity-75"
              >
                <Settings2 size={14} color={palette.primary} />
                <Text variant="caption" className="font-semibold text-primary">
                  Manage
                </Text>
              </Pressable>
            </View>
          ) : undefined
        }
        compact
      >
        {allocationReport.items.length === 0 && !hasSavingsActivity ? (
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
              const netMovesPaise =
                item.transfersNetPaise +
                item.adjustmentPaise +
                item.closingSweepNetPaise +
                item.savingsSweepPaise;
              const breakdownParts = [
                `Open ${formatPaise(item.openingPaise, { round: true })}`,
                `+${formatPaise(item.contributionPaise, { round: true })}`,
                item.actualUsedPaise < 0
                  ? `+${formatPaise(Math.abs(item.actualUsedPaise), { round: true })}`
                  : `−${formatPaise(item.actualUsedPaise, { round: true })}`,
                ...(netMovesPaise !== 0
                  ? [
                      `${netMovesPaise > 0 ? '+' : '−'}${formatPaise(Math.abs(netMovesPaise), { round: true })} moves`,
                    ]
                  : []),
              ];
              return (
                <React.Fragment key={item.bucket.id}>
                  {idx > 0 ? <Separator /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${item.bucket.name} statement`}
                    onPress={() => onSelectAllocationBucket(item.bucket.id)}
                    className="min-h-[58px] flex-row items-center gap-3 py-2 active:opacity-75"
                  >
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
                      <ChevronRight size={16} color={palette.mutedForeground} />
                    </View>
                  </Pressable>
                </React.Fragment>
              );
            })}

            {hasSavingsActivity ? (
              <>
                {allocationReport.items.length > 0 ? <Separator /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open Savings breakdown"
                  onPress={() => onSelectAllocationBucket(CURRENT_MONTH_SAVINGS_BUCKET_ID)}
                  className="my-1.5 min-h-[58px] flex-row items-center gap-3 rounded-xl border border-border bg-muted/50 px-2.5 py-2 active:opacity-75"
                >
                  <CategoryBadge icon="sparkles" colorToken="emerald" size="sm" />
                  <View className="flex-1 gap-0.5">
                    <View className="flex-row items-center gap-1.5">
                      <Text variant="body" numberOfLines={1} className="shrink font-medium">
                        Savings
                      </Text>
                      <Badge
                        label={isSavingsSwept ? 'Swept' : 'Auto'}
                        variant={isSavingsSwept ? 'success' : 'primary'}
                      />
                    </View>
                    <Text variant="caption" tabular numberOfLines={1}>
                      {isSavingsSwept
                        ? `Swept ${formatPaise(allocationReport.postedSavingsSweepPaise, { round: true })} into bucket`
                        : [
                            `Inc ${formatPaise(cms.incomePaise, { round: true })}`,
                            ...(cms.expensesBudgetPaise > 0
                              ? [
                                  `−Exp ${formatPaise(cms.expensesBudgetPaise, { round: true })}`,
                                ]
                              : []),
                            ...(cms.investmentsBudgetPaise > 0
                              ? [
                                  `−Inv ${formatPaise(cms.investmentsBudgetPaise, { round: true })}`,
                                ]
                              : []),
                            ...(cms.oneTimeExpensePaise > 0
                              ? [
                                  `−OT ${formatPaise(cms.oneTimeExpensePaise, { round: true })}`,
                                ]
                              : []),
                          ].join(' · ')}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-1">
                    <AmountText
                      paise={displayedSavingsPaise}
                      round
                      sign="auto"
                      tone={
                        displayedSavingsPaise < 0
                          ? 'destructive'
                          : displayedSavingsPaise > 0
                            ? 'income'
                            : 'muted'
                      }
                    />
                    <ChevronRight size={16} color={palette.mutedForeground} />
                  </View>
                </Pressable>
              </>
            ) : null}

            <Separator />
            <View className="flex-row items-center justify-between pt-2.5">
              <Text variant="body" className="font-semibold">
                Total Allocations
              </Text>
              <AmountText
                paise={allocationReport.totalWithSavingsClosingPaise}
                round
                size="md"
                sign="auto"
                tone={allocationReport.totalWithSavingsClosingPaise < 0 ? 'destructive' : 'default'}
              />
            </View>
          </View>
        )}
      </SectionCard>
    </View>
  );
}
