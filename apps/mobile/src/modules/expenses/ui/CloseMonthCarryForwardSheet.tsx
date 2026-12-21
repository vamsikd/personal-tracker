import { AlertTriangle, CalendarCheck2, Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ErrorBanner } from '@/components/feedback';
import {
  AmountText,
  BottomSheet,
  Button,
  Card,
  Separator,
  Text,
  Toggle,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import {
  type AccountLedgersReport,
  type AllocationEntry,
  type AllocationReport,
  bucketIncludesInvestments,
  buildClosedCurrentMonthSnapshot,
  buildCloseMonthEntries,
  buildNextMonthCarryForwardSnapshot,
  formatLocalDateIso,
  getAllocationBucketCategoryIds,
  getFullMonthLabel,
  getFullMonthName,
  isMonthSettlementWindowOpen,
  type MonthlyBalanceSnapshot,
  type MonthReconciliation,
  type MonthWindow,
} from '../domain';

import { BankBadge } from './BankBadge';
import { CategoryBadge } from './categoryVisuals';

export interface CloseMonthConfirmPayload {
  currentSnapshot: MonthlyBalanceSnapshot;
  nextSnapshot: MonthlyBalanceSnapshot;
  upsertEntries: AllocationEntry[];
  obsoleteEntryIds: string[];
}

export interface CloseMonthCarryForwardSheetProps {
  visible: boolean;
  currentMonth: MonthWindow;
  nextMonth: MonthWindow;
  ledgers: AccountLedgersReport;
  allocationReport: AllocationReport;
  reconciliation: MonthReconciliation;
  existingCurrentSnapshot: MonthlyBalanceSnapshot | null;
  existingNextSnapshot: MonthlyBalanceSnapshot | null;
  existingMonthEntries: readonly AllocationEntry[];
  userUid: string;
  isSaving: boolean;
  onConfirmClose: (payload: CloseMonthConfirmPayload) => Promise<void>;
  onClose: () => void;
}

export function CloseMonthCarryForwardSheet(props: CloseMonthCarryForwardSheetProps) {
  if (!props.visible) {
    return null;
  }

  return (
    <CloseMonthCarryForwardForm
      key={`${props.currentMonth.monthKey}-${props.existingCurrentSnapshot?.updatedAt ?? 'none'}-${props.existingNextSnapshot?.updatedAt ?? 'none'}`}
      {...props}
    />
  );
}

function CloseMonthCarryForwardForm({
  visible,
  currentMonth,
  nextMonth,
  ledgers,
  allocationReport,
  reconciliation,
  existingCurrentSnapshot,
  existingNextSnapshot,
  existingMonthEntries,
  userUid,
  isSaving,
  onConfirmClose,
  onClose,
}: CloseMonthCarryForwardSheetProps) {
  const { palette } = useTheme();
  const currentMonthName = getFullMonthName(currentMonth.month);
  const nextMonthName = getFullMonthName(nextMonth.month);
  const currentMonthFullLabel = getFullMonthLabel(currentMonth);
  const nextMonthFullLabel = getFullMonthLabel(nextMonth);
  const todayIso = formatLocalDateIso(new Date());
  const isSettlementOpen = isMonthSettlementWindowOpen(currentMonth.endDate, todayIso);
  const netSavingsPaise = allocationReport.currentMonthSavings.netSavingsPaise;
  const sortedSweepItems = useMemo(
    () =>
      [...allocationReport.items].sort((a, b) =>
        a.bucket.name.localeCompare(b.bucket.name, undefined, { sensitivity: 'base' }),
      ),
    [allocationReport.items],
  );
  const defaultBufferTargetId =
    allocationReport.items.find(
      (i) =>
        i.bucket.isActive &&
        getAllocationBucketCategoryIds(i.bucket).length === 0 &&
        !bucketIncludesInvestments(i.bucket),
    )?.bucket.id ?? null;

  const [sweepTargetBucketId, setSweepTargetBucketId] = useState<string | null>(
    netSavingsPaise !== 0 ? defaultBufferTargetId : null,
  );
  const [sweepDropdownOpen, setSweepDropdownOpen] = useState(false);
  const [accountsExpanded, setAccountsExpanded] = useState(false);
  const [confirmedOverwrite, setConfirmedOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSweepBucket = sweepTargetBucketId
    ? (allocationReport.items.find((i) => i.bucket.id === sweepTargetBucketId)?.bucket ?? null)
    : null;

  // Every bucket carries forward its own closing balance; Buffer receives real monthly savings.
  const closePreview = useMemo(
    () =>
      buildCloseMonthEntries({
        monthKey: currentMonth.monthKey,
        monthEndDate: currentMonth.endDate,
        monthShortLabel: currentMonthName,
        allocationReport,
        savingsSweepTargetBucketId: selectedSweepBucket ? selectedSweepBucket.id : null,
        closingSweepTargetBucketId: null,
        existingMonthEntries,
        actorUid: userUid,
        nowIso: `${currentMonth.endDate}T23:59:59.000Z`,
      }),
    [
      allocationReport,
      currentMonth.endDate,
      currentMonth.monthKey,
      currentMonthName,
      existingMonthEntries,
      selectedSweepBucket,
      userUid,
    ],
  );

  const carriedTotalPaise = useMemo(
    () =>
      Object.values(closePreview.postCloseAllocationOpeningsPaise).reduce(
        (sum, val) => sum + val,
        0,
      ),
    [closePreview.postCloseAllocationOpeningsPaise],
  );

  const isReclosing = Boolean(existingCurrentSnapshot?.closedAt);
  const hasNextOpenings = Boolean(
    existingNextSnapshot &&
      (Object.values(existingNextSnapshot.accountOpeningsPaise).some((v) => v !== 0) ||
        Object.values(existingNextSnapshot.allocationOpeningsPaise).some((v) => v !== 0)),
  );
  const needsOverwriteConfirm = isReclosing || hasNextOpenings;
  const canConfirm =
    isSettlementOpen && !isSaving && (!needsOverwriteConfirm || confirmedOverwrite);

  const handleConfirm = async () => {
    setError(null);
    if (!isSettlementOpen) {
      setError(
        `Settlement opens on ${formatDisplayDate(currentMonth.endDate)} (last day of ${currentMonthName}).`,
      );
      return;
    }
    if (needsOverwriteConfirm && !confirmedOverwrite) {
      setError(`Confirm updating ${nextMonthFullLabel} opening balances first.`);
      return;
    }

    const nowIso = new Date().toISOString();
    const closePlan = buildCloseMonthEntries({
      monthKey: currentMonth.monthKey,
      monthEndDate: currentMonth.endDate,
      monthShortLabel: currentMonthName,
      allocationReport,
      savingsSweepTargetBucketId: selectedSweepBucket ? selectedSweepBucket.id : null,
      closingSweepTargetBucketId: null,
      existingMonthEntries,
      actorUid: userUid,
      nowIso,
    });
    const currentSnapshot = buildClosedCurrentMonthSnapshot({
      monthKey: currentMonth.monthKey,
      existingSnapshot: existingCurrentSnapshot,
      actorUid: userUid,
      nowIso,
    });
    const nextSnapshot = buildNextMonthCarryForwardSnapshot({
      currentMonthKey: currentMonth.monthKey,
      accountLedgers: ledgers,
      allocationReport,
      existingNextSnapshot,
      savingsSweepTargetBucketId: selectedSweepBucket ? selectedSweepBucket.id : null,
      postCloseAllocationOpeningsPaise: closePlan.postCloseAllocationOpeningsPaise,
      actorUid: userUid,
      nowIso,
    });

    try {
      await onConfirmClose({
        currentSnapshot,
        nextSnapshot,
        upsertEntries: closePlan.upsertEntries,
        obsoleteEntryIds: closePlan.obsoleteEntryIds,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Unable to settle ${currentMonthFullLabel}.`,
      );
    }
  };

  const warningMessages: string[] = [];
  if (ledgers.otherSourceSummary.transactionCount > 0) {
    warningMessages.push(
      `${ledgers.otherSourceSummary.transactionCount} ${ledgers.otherSourceSummary.transactionCount === 1 ? 'transaction' : 'transactions'} under "Other" are excluded from carry-forward balances.`,
    );
  }
  if (ledgers.missingTransferDirectionCount > 0) {
    warningMessages.push(
      `${ledgers.missingTransferDirectionCount} ${ledgers.missingTransferDirectionCount === 1 ? 'transfer is' : 'transfers are'} missing an In/Out direction and currently count as ₹0.`,
    );
  }
  if (reconciliation.status !== 'balanced') {
    const gapLabel = formatPaise(Math.abs(reconciliation.gapPaise), { round: true });
    warningMessages.push(
      reconciliation.status === 'unallocated'
        ? `Reconciliation has ${gapLabel} unallocated. You can still edit ${currentMonthName} after settling.`
        : `Allocations exceed real net position by ${gapLabel}. You can still edit ${currentMonthName} after settling.`,
    );
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={`${isReclosing ? 'Re-settle' : 'Settle'} ${currentMonthFullLabel}`}
      footer={
        <Button
          label={
            isSaving
              ? 'Settling...'
              : needsOverwriteConfirm
                ? `Re-settle ${currentMonthName}`
                : `Settle ${currentMonthName}`
          }
          loading={isSaving}
          disabled={!canConfirm}
          leftIcon={<CalendarCheck2 size={16} color={palette.primaryForeground} />}
          onPress={() => void handleConfirm()}
        />
      }
    >
      {error ? <ErrorBanner message={error} /> : null}

      <Text variant="caption">
        {`Posts ${currentMonthName} closing entries for each bucket and sets ${nextMonthFullLabel} opening balances.`}
      </Text>

      {!isSettlementOpen ? (
        <View className="flex-row items-start gap-2 rounded-xl border border-border bg-muted/60 px-3 py-2.5">
          <View className="mt-0.5">
            <CalendarCheck2 size={14} color={palette.mutedForeground} />
          </View>
          <Text variant="caption" className="flex-1 text-foreground">
            {`Settlement opens on ${formatDisplayDate(currentMonth.endDate)} (last day of ${currentMonthName}) and stays open until settled.`}
          </Text>
        </View>
      ) : null}

      {warningMessages.length > 0 ? (
        <View className="gap-1.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5">
          {warningMessages.map((msg) => (
            <View key={msg} className="flex-row items-start gap-2">
              <View className="mt-0.5">
                <AlertTriangle size={14} color={palette.warning} />
              </View>
              <Text variant="caption" className="flex-1 text-foreground">
                {msg}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {netSavingsPaise !== 0 && allocationReport.items.length > 0 ? (
        <Card className="gap-2 bg-muted/60 px-3 py-2.5">
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption" className="font-semibold uppercase tracking-wide">
              {`${currentMonthName} Savings → Buffer`}
            </Text>
            <AmountText
              paise={netSavingsPaise}
              round
              size="sm"
              sign="auto"
              tone={netSavingsPaise > 0 ? 'income' : 'destructive'}
            />
          </View>
          <Text variant="caption">
            Income − Expenses Budget − Investments Budget − One-Time. Choose where to add it.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select savings destination bucket"
            onPress={() => setSweepDropdownOpen((prev) => !prev)}
            className="min-h-[44px] flex-row items-center justify-between gap-2 rounded-xl border border-input bg-background px-3 py-2 active:opacity-80"
          >
            <Text
              variant="body"
              numberOfLines={1}
              className={
                selectedSweepBucket
                  ? 'flex-1 text-[14px] font-medium'
                  : 'flex-1 text-[14px] text-muted-foreground'
              }
            >
              {selectedSweepBucket ? selectedSweepBucket.name : "Don't add (leave unallocated)"}
            </Text>
            {sweepDropdownOpen ? (
              <ChevronUp size={16} color={palette.mutedForeground} />
            ) : (
              <ChevronDown size={16} color={palette.mutedForeground} />
            )}
          </Pressable>
          {sweepDropdownOpen ? (
            <View className="overflow-hidden rounded-xl border border-border bg-background">
              {sortedSweepItems.map((item, idx) => (
                <React.Fragment key={item.bucket.id}>
                  {idx > 0 ? <Separator /> : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setSweepTargetBucketId(item.bucket.id);
                      setSweepDropdownOpen(false);
                    }}
                    className="min-h-[42px] flex-row items-center justify-between gap-2 px-3 py-2 active:opacity-75"
                  >
                    <View className="flex-1 flex-row items-center gap-2">
                      <CategoryBadge
                        icon={item.bucket.icon}
                        colorToken={item.bucket.colorToken}
                        size="sm"
                      />
                      <Text variant="body" numberOfLines={1} className="flex-1 text-[14px]">
                        {item.bucket.name}
                      </Text>
                    </View>
                    {sweepTargetBucketId === item.bucket.id ? (
                      <Check size={15} color={palette.primary} />
                    ) : null}
                  </Pressable>
                </React.Fragment>
              ))}
              <Separator />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSweepTargetBucketId(null);
                  setSweepDropdownOpen(false);
                }}
                className="min-h-[42px] flex-row items-center justify-between gap-2 px-3 py-2 active:opacity-75"
              >
                <Text
                  variant="body"
                  numberOfLines={1}
                  className="flex-1 text-[14px] text-muted-foreground"
                >
                  Don&apos;t add (leave unallocated)
                </Text>
                {sweepTargetBucketId === null ? <Check size={15} color={palette.primary} /> : null}
              </Pressable>
            </View>
          ) : null}
        </Card>
      ) : null}

      <Card className="gap-2 bg-muted/60 px-3 py-2.5">
        <Text variant="caption" className="font-semibold uppercase tracking-wide">
          {`Buckets → ${nextMonthName} Opening`}
        </Text>
        {allocationReport.items.length === 0 ? (
          <Text variant="caption">No virtual allocation buckets configured.</Text>
        ) : (
          <View className="gap-1.5">
            {allocationReport.items.map((item, idx) => {
              const isSweepTarget = selectedSweepBucket?.id === item.bucket.id;
              const carriedPaise =
                closePreview.postCloseAllocationOpeningsPaise[item.bucket.id] ?? item.closingPaise;
              const changePaise = carriedPaise - item.openingPaise;
              const movesPaise = item.transfersNetPaise + item.adjustmentPaise;
              const hasBudgetActivity = item.contributionPaise !== 0 || item.actualUsedPaise !== 0;
              const showSavingsLine = isSweepTarget && netSavingsPaise !== 0;
              const showMovesLine = movesPaise !== 0;
              const showLine3 = hasBudgetActivity || showSavingsLine || showMovesLine;

              return (
                <React.Fragment key={item.bucket.id}>
                  {idx > 0 ? <Separator /> : null}
                  <View className="gap-1 py-1">
                    {/* Line 1: Bucket name | Next month opening */}
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-1 flex-row items-center gap-2">
                        <CategoryBadge
                          icon={item.bucket.icon}
                          colorToken={item.bucket.colorToken}
                          size="sm"
                        />
                        <Text variant="body" numberOfLines={1} className="flex-1 text-[14px] font-medium">
                          {item.bucket.name}
                        </Text>
                      </View>
                      <AmountText
                        paise={carriedPaise}
                        round
                        size="sm"
                        sign="auto"
                        tone={carriedPaise < 0 ? 'destructive' : 'default'}
                      />
                    </View>

                    {/* Line 2: Opening | Monthly change (Opening + Change === Line 1) */}
                    <View className="flex-row items-center justify-between gap-2 pl-9">
                      <View className="flex-row items-center gap-1">
                        <Text variant="caption" className="text-[13px] leading-5">
                          Opening:
                        </Text>
                        <AmountText
                          paise={item.openingPaise}
                          round
                          size="sm"
                          sign="auto"
                          tone={item.openingPaise < 0 ? 'destructive' : 'muted'}
                        />
                      </View>
                      <AmountText
                        paise={Math.abs(changePaise)}
                        round
                        size="sm"
                        sign={changePaise > 0 ? 'plus' : changePaise < 0 ? 'minus' : 'none'}
                        tone={
                          changePaise > 0
                            ? 'income'
                            : changePaise < 0
                              ? 'destructive'
                              : 'muted'
                        }
                      />
                    </View>

                    {/* Line 3: Allocated | Used (or Savings | Moves for standalone Buffer) */}
                    {showLine3 ? (
                      <View className="flex-row items-center justify-between gap-2 pl-9">
                        {hasBudgetActivity ? (
                          <>
                            <Text variant="caption" tabular className="text-[11px] leading-4">
                              {`Allocated: ${formatPaise(item.contributionPaise, { round: true })}`}
                            </Text>
                            <Text variant="caption" tabular className="text-[11px] leading-4">
                              {`Used: ${formatPaise(item.actualUsedPaise, { round: true })}`}
                            </Text>
                          </>
                        ) : (
                          <>
                            <Text variant="caption" tabular className="text-[11px] leading-4">
                              {showSavingsLine
                                ? `Savings: ${netSavingsPaise > 0 ? '+' : '−'}${formatPaise(Math.abs(netSavingsPaise), { round: true })}`
                                : ''}
                            </Text>
                            {showMovesLine ? (
                              <Text variant="caption" tabular className="text-[11px] leading-4">
                                {`Moves: ${movesPaise > 0 ? '+' : '−'}${formatPaise(Math.abs(movesPaise), { round: true })}`}
                              </Text>
                            ) : null}
                          </>
                        )}
                      </View>
                    ) : null}
                  </View>
                </React.Fragment>
              );
            })}
            <Separator />
            <View className="flex-row items-center justify-between pt-0.5">
              <Text variant="caption" className="font-semibold text-foreground">
                Total Allocations
              </Text>
              <AmountText
                paise={carriedTotalPaise}
                round
                size="sm"
                sign="auto"
                tone={carriedTotalPaise < 0 ? 'destructive' : 'default'}
              />
            </View>
          </View>
        )}
      </Card>

      <Card className="gap-2 bg-muted/60 px-3 py-2.5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Toggle accounts opening balances for ${nextMonthName}`}
          onPress={() => setAccountsExpanded((prev) => !prev)}
          className="flex-row items-center justify-between gap-2 py-0.5 active:opacity-75"
        >
          <View className="flex-1">
            <Text variant="caption" className="font-semibold uppercase tracking-wide">
              {`Accounts → ${nextMonthName} Opening`}
            </Text>
          </View>
          <View className="flex-row items-center gap-1.5">
            <AmountText
              paise={ledgers.netLiquidPaise}
              round
              size="sm"
              sign="auto"
              tone={ledgers.netLiquidPaise < 0 ? 'destructive' : 'muted'}
            />
            {accountsExpanded ? (
              <ChevronUp size={16} color={palette.mutedForeground} />
            ) : (
              <ChevronDown size={16} color={palette.mutedForeground} />
            )}
          </View>
        </Pressable>

        {accountsExpanded ? (
          ledgers.allAccounts.length === 0 ? (
            <Text variant="caption">No accounts configured.</Text>
          ) : (
            <View className="gap-1.5 pt-1">
              {ledgers.allAccounts.map((acc, idx) => {
                const isCreditCard = acc.sourceType === 'credit_card';
                return (
                  <React.Fragment key={acc.sourceId}>
                    {idx > 0 ? <Separator /> : null}
                    <View className="flex-row items-center justify-between gap-2 py-0.5">
                      <View className="flex-1 flex-row items-center gap-2">
                        <BankBadge
                          name={acc.sourceName}
                          institutionName={acc.institutionName}
                          sourceType={acc.sourceType}
                          size="sm"
                        />
                        <Text variant="body" numberOfLines={1} className="flex-1 text-[14px]">
                          {acc.sourceName}
                        </Text>
                      </View>
                      <AmountText
                        paise={acc.closingBalancePaise}
                        round
                        size="sm"
                        sign="auto"
                        tone={
                          acc.closingBalancePaise < 0
                            ? 'destructive'
                            : isCreditCard && acc.closingBalancePaise > 0
                              ? 'income'
                              : 'default'
                        }
                      />
                    </View>
                  </React.Fragment>
                );
              })}
            </View>
          )
        ) : null}
      </Card>

      {needsOverwriteConfirm ? (
        <View className="flex-row items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5">
          <View className="flex-1 gap-0.5">
            <Text variant="caption" className="font-semibold text-foreground">
              {`Confirm updating ${nextMonthFullLabel} openings`}
            </Text>
            <Text variant="caption">
              {isReclosing
                ? `${currentMonthFullLabel} was already settled. Previous closing entries will be updated in place.`
                : `${nextMonthFullLabel} already has opening balances. Existing overrides are preserved.`}
            </Text>
          </View>
          <Toggle
            accessibilityLabel={`Confirm updating ${nextMonthFullLabel} opening balances`}
            value={confirmedOverwrite}
            onValueChange={setConfirmedOverwrite}
          />
        </View>
      ) : null}
    </BottomSheet>
  );
}
