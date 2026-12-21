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
import { formatPaise } from '@/core/utils';

import {
  type AccountLedgersReport,
  type AllocationEntry,
  type AllocationReport,
  bucketIncludesInvestments,
  buildClosedCurrentMonthSnapshot,
  buildCloseMonthEntries,
  buildNextMonthCarryForwardSnapshot,
  getAllocationBucketCategoryIds,
  getAllocationBucketMonthEndPolicy,
  type MonthlyBalanceSnapshot,
  type MonthReconciliation,
  type MonthWindow,
} from '../domain';

import { BankBadge } from './BankBadge';
import { CategoryBadge } from './categoryVisuals';
import { CloseMonthActionsPreviewCard } from './CloseMonthActionsPreviewCard';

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
  const netSavingsPaise = allocationReport.currentMonthSavings.netSavingsPaise;
  const defaultBufferTargetId =
    allocationReport.items.find(
      (i) =>
        i.bucket.isActive &&
        getAllocationBucketCategoryIds(i.bucket).length === 0 &&
        !bucketIncludesInvestments(i.bucket),
    )?.bucket.id ?? null;

  const hasSweepPolicyBuckets = allocationReport.items.some(
    (i) => getAllocationBucketMonthEndPolicy(i.bucket) === 'sweep_to_buffer',
  );

  const [sweepTargetBucketId, setSweepTargetBucketId] = useState<string | null>(
    netSavingsPaise !== 0 ? defaultBufferTargetId : null,
  );
  const [closingSweepTargetBucketId, setClosingSweepTargetBucketId] = useState<string | null>(
    hasSweepPolicyBuckets ? defaultBufferTargetId : null,
  );
  const [sweepDropdownOpen, setSweepDropdownOpen] = useState(false);
  const [closingTargetDropdownOpen, setClosingTargetDropdownOpen] = useState(false);
  const [confirmedOverwrite, setConfirmedOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bucketNameById = useMemo(
    () => new Map(allocationReport.items.map((i) => [i.bucket.id, i.bucket.name])),
    [allocationReport.items],
  );

  const selectedSweepBucket = sweepTargetBucketId
    ? (allocationReport.items.find((i) => i.bucket.id === sweepTargetBucketId)?.bucket ?? null)
    : null;
  const selectedClosingSweepBucket = closingSweepTargetBucketId
    ? (allocationReport.items.find((i) => i.bucket.id === closingSweepTargetBucketId)?.bucket ??
      null)
    : null;

  const closePreview = useMemo(
    () =>
      buildCloseMonthEntries({
        monthKey: currentMonth.monthKey,
        monthEndDate: currentMonth.endDate,
        monthShortLabel: currentMonth.shortLabel,
        allocationReport,
        savingsSweepTargetBucketId: selectedSweepBucket ? selectedSweepBucket.id : null,
        closingSweepTargetBucketId: selectedClosingSweepBucket
          ? selectedClosingSweepBucket.id
          : null,
        existingMonthEntries,
        actorUid: userUid,
        nowIso: currentMonth.endDate + 'T23:59:59.000Z',
      }),
    [
      allocationReport,
      currentMonth.endDate,
      currentMonth.monthKey,
      currentMonth.shortLabel,
      existingMonthEntries,
      selectedClosingSweepBucket,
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
  const canConfirm = !isSaving && (!needsOverwriteConfirm || confirmedOverwrite);

  const handleConfirm = async () => {
    setError(null);
    if (needsOverwriteConfirm && !confirmedOverwrite) {
      setError(`Confirm overwriting ${nextMonth.fullLabel} opening balances first.`);
      return;
    }

    const nowIso = new Date().toISOString();
    const closePlan = buildCloseMonthEntries({
      monthKey: currentMonth.monthKey,
      monthEndDate: currentMonth.endDate,
      monthShortLabel: currentMonth.shortLabel,
      allocationReport,
      savingsSweepTargetBucketId: selectedSweepBucket ? selectedSweepBucket.id : null,
      closingSweepTargetBucketId: selectedClosingSweepBucket
        ? selectedClosingSweepBucket.id
        : null,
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
        err instanceof Error
          ? err.message
          : `Unable to close ${currentMonth.fullLabel} and carry forward.`,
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
        ? `Reconciliation has ${gapLabel} unallocated. You can still edit ${currentMonth.shortLabel} after closing.`
        : `Allocations exceed real net position by ${gapLabel}. You can still edit ${currentMonth.shortLabel} after closing.`,
    );
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={`Close ${currentMonth.shortLabel} → ${nextMonth.shortLabel}`}
      footer={
        <Button
          label={
            isSaving
              ? 'Closing...'
              : needsOverwriteConfirm
                ? `Overwrite & Carry to ${nextMonth.shortLabel}`
                : `Close ${currentMonth.shortLabel} & Carry Forward`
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
        {`This stamps ${currentMonth.fullLabel} as Closed (still editable) and copies closing balances below into ${nextMonth.fullLabel} opening balances.`}
      </Text>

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

      <Card className="gap-2 bg-muted/60 px-3 py-2.5">
        <Text variant="caption" className="font-semibold uppercase tracking-wide">
          {`Accounts → ${nextMonth.shortLabel} Opening`}
        </Text>
        {ledgers.allAccounts.length === 0 ? (
          <Text variant="caption">No accounts configured.</Text>
        ) : (
          <View className="gap-1.5">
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
                    <View className="items-end">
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
                      {isCreditCard && acc.closingBalancePaise < 0 ? (
                        <Text variant="caption" className="text-[11px]">
                          Due carried
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </React.Fragment>
              );
            })}
          </View>
        )}
      </Card>

      {netSavingsPaise !== 0 && allocationReport.items.length > 0 ? (
        <Card className="gap-2 bg-muted/60 px-3 py-2.5">
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption" className="font-semibold uppercase tracking-wide">
              {`Sweep ${currentMonth.shortLabel} Savings`}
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
            {`Add ${currentMonth.shortLabel}'s auto-calculated Savings into a ${nextMonth.shortLabel} opening balance so ${nextMonth.shortLabel} starts balanced.`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select savings sweep bucket"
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
              {selectedSweepBucket ? selectedSweepBucket.name : "Don't sweep (leave unallocated)"}
            </Text>
            {sweepDropdownOpen ? (
              <ChevronUp size={16} color={palette.mutedForeground} />
            ) : (
              <ChevronDown size={16} color={palette.mutedForeground} />
            )}
          </Pressable>
          {sweepDropdownOpen ? (
            <View className="overflow-hidden rounded-xl border border-border bg-background">
              {allocationReport.items.map((item, idx) => (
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
                <Text variant="body" numberOfLines={1} className="flex-1 text-[14px] text-muted-foreground">
                  Don&apos;t sweep (leave unallocated)
                </Text>
                {sweepTargetBucketId === null ? <Check size={15} color={palette.primary} /> : null}
              </Pressable>
            </View>
          ) : null}
        </Card>
      ) : null}

      <Card className="gap-2 bg-muted/60 px-3 py-2.5">
        <Text variant="caption" className="font-semibold uppercase tracking-wide">
          {`Allocations → ${nextMonth.shortLabel} Opening`}
        </Text>
        {hasSweepPolicyBuckets && allocationReport.items.length > 1 ? (
          <View className="gap-1.5 pb-1">
            <Text variant="caption">Sweep-to-Buffer target bucket</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select closing sweep target bucket"
              onPress={() => setClosingTargetDropdownOpen((prev) => !prev)}
              className="min-h-[44px] flex-row items-center justify-between gap-2 rounded-xl border border-input bg-background px-3 py-2 active:opacity-80"
            >
              <Text
                variant="body"
                numberOfLines={1}
                className={
                  selectedClosingSweepBucket
                    ? 'flex-1 text-[14px] font-medium'
                    : 'flex-1 text-[14px] text-muted-foreground'
                }
              >
                {selectedClosingSweepBucket ? selectedClosingSweepBucket.name : "Don't sweep"}
              </Text>
              {closingTargetDropdownOpen ? (
                <ChevronUp size={16} color={palette.mutedForeground} />
              ) : (
                <ChevronDown size={16} color={palette.mutedForeground} />
              )}
            </Pressable>
            {closingTargetDropdownOpen ? (
              <View className="overflow-hidden rounded-xl border border-border bg-background">
                {allocationReport.items.map((item, idx) => (
                  <React.Fragment key={item.bucket.id}>
                    {idx > 0 ? <Separator /> : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setClosingSweepTargetBucketId(item.bucket.id);
                        setClosingTargetDropdownOpen(false);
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
                      {closingSweepTargetBucketId === item.bucket.id ? (
                        <Check size={15} color={palette.primary} />
                      ) : null}
                    </Pressable>
                  </React.Fragment>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
        {allocationReport.items.length === 0 ? (
          <Text variant="caption">No virtual allocation buckets configured.</Text>
        ) : (
          <View className="gap-1.5">
            {allocationReport.items.map((item, idx) => {
              const isSweepTarget = selectedSweepBucket?.id === item.bucket.id;
              const isClosingSwept =
                getAllocationBucketMonthEndPolicy(item.bucket) === 'sweep_to_buffer' &&
                selectedClosingSweepBucket !== null &&
                selectedClosingSweepBucket.id !== item.bucket.id;
              const carriedPaise =
                closePreview.postCloseAllocationOpeningsPaise[item.bucket.id] ?? item.closingPaise;
              return (
                <React.Fragment key={item.bucket.id}>
                  {idx > 0 ? <Separator /> : null}
                  <View className="flex-row items-center justify-between gap-2 py-0.5">
                    <View className="flex-1 flex-row items-center gap-2">
                      <CategoryBadge
                        icon={item.bucket.icon}
                        colorToken={item.bucket.colorToken}
                        size="sm"
                      />
                      <View className="flex-1">
                        <Text variant="body" numberOfLines={1} className="text-[14px]">
                          {item.bucket.name}
                        </Text>
                        {isSweepTarget && netSavingsPaise !== 0 ? (
                          <Text variant="caption" tabular className="text-[11px] leading-4">
                            {`Includes ${netSavingsPaise > 0 ? '+' : '−'}${formatPaise(Math.abs(netSavingsPaise), { round: true })} ${currentMonth.shortLabel} savings`}
                          </Text>
                        ) : isClosingSwept ? (
                          <Text variant="caption" className="text-[11px] leading-4">
                            {`Swept to ${selectedClosingSweepBucket?.name}`}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <AmountText
                      paise={carriedPaise}
                      round
                      size="sm"
                      sign="auto"
                      tone={carriedPaise < 0 ? 'destructive' : 'default'}
                    />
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

      <CloseMonthActionsPreviewCard
        monthShortLabel={currentMonth.shortLabel}
        entries={closePreview.upsertEntries}
        obsoleteCount={closePreview.obsoleteEntryIds.length}
        bucketNameById={bucketNameById}
      />

      {needsOverwriteConfirm ? (
        <View className="flex-row items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5">
          <View className="flex-1 gap-0.5">
            <Text variant="caption" className="font-semibold text-foreground">
              {`Confirm overwriting ${nextMonth.fullLabel} openings`}
            </Text>
            <Text variant="caption">
              {isReclosing
                ? `${currentMonth.fullLabel} was already closed. Existing overrides and manual adjustments in ${nextMonth.shortLabel} are preserved.`
                : `${nextMonth.fullLabel} already has opening balances. Existing overrides and manual adjustments are preserved.`}
            </Text>
          </View>
          <Toggle
            accessibilityLabel={`Confirm overwriting ${nextMonth.fullLabel} opening balances`}
            value={confirmedOverwrite}
            onValueChange={setConfirmedOverwrite}
          />
        </View>
      ) : null}
    </BottomSheet>
  );
}
