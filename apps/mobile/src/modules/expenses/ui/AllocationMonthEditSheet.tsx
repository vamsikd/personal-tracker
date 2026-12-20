import { Sparkles } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ErrorBanner } from '@/components/feedback';
import {
  AmountText,
  BottomSheet,
  Button,
  Card,
  Separator,
  Text,
  TextField,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise, rupeesToPaise } from '@/core/utils';

import {
  type AllocationBucketReportItem,
  type BudgetConfig,
  EXPENSE_SCHEMA_VERSION,
  type MonthlyBalanceSnapshot,
} from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface AllocationMonthEditSheetProps {
  visible: boolean;
  monthLabel: string;
  monthKey: string;
  item: AllocationBucketReportItem | null;
  existingSnapshot: MonthlyBalanceSnapshot | null;
  suggestedGapAdjustmentPaise?: number | null;
  budgetConfig: BudgetConfig | null;
  userUid: string;
  isSaving: boolean;
  onSave: (snapshot: MonthlyBalanceSnapshot) => Promise<void>;
  onClose: () => void;
}

function parseSignedRupees(
  raw: string,
  label: string,
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned.length === 0) {
    return { ok: true, paise: 0 };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { ok: false, error: `Enter a valid rupee amount for ${label}.` };
  }
  return { ok: true, paise: rupeesToPaise(num) };
}

function parseOptionalNonNegativeRupees(
  raw: string,
  label: string,
): { ok: true; paise: number | null } | { ok: false; error: string } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned.length === 0) {
    return { ok: true, paise: null };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: `Enter a non-negative rupee amount for ${label}.` };
  }
  return { ok: true, paise: rupeesToPaise(num) };
}

function formatPaiseInput(paise: number): string {
  return paise === 0 ? '' : String(paise / 100);
}

function describeFallbackContribution(
  item: AllocationBucketReportItem,
  budgetConfig: BudgetConfig | null,
): string {
  const { bucket } = item;
  if (bucket.defaultMonthlyAllocationPaise !== null) {
    return `Leave blank to use bucket default (${formatPaise(bucket.defaultMonthlyAllocationPaise, { round: true, spaced: true })}). Enter 0 to override to ₹ 0.`;
  }
  if (
    bucket.kind === 'category' &&
    bucket.linkedCategoryId &&
    budgetConfig?.categoryLimits[bucket.linkedCategoryId] != null
  ) {
    return `Leave blank to use category budget (${formatPaise(budgetConfig.categoryLimits[bucket.linkedCategoryId] ?? 0, { round: true, spaced: true })}).`;
  }
  if (bucket.kind === 'investment' && budgetConfig?.monthlyInvestmentTargetPaise != null) {
    return `Leave blank to use investment target (${formatPaise(budgetConfig.monthlyInvestmentTargetPaise, { round: true, spaced: true })}).`;
  }
  return 'Leave blank for ₹ 0 default allocation this month.';
}

export function AllocationMonthEditSheet(props: AllocationMonthEditSheetProps) {
  if (!props.visible || !props.item) {
    return null;
  }

  return (
    <AllocationMonthEditForm
      key={`${props.monthKey}-${props.item.bucket.id}-${props.existingSnapshot?.updatedAt ?? 'none'}`}
      {...props}
      item={props.item}
    />
  );
}

function AllocationMonthEditForm({
  visible,
  monthLabel,
  monthKey,
  item,
  existingSnapshot,
  suggestedGapAdjustmentPaise = null,
  budgetConfig,
  userUid,
  isSaving,
  onSave,
  onClose,
}: AllocationMonthEditSheetProps & { item: AllocationBucketReportItem }) {
  const { palette } = useTheme();
  const bucket = item.bucket;

  const hasInitialOverride =
    existingSnapshot != null &&
    Object.prototype.hasOwnProperty.call(
      existingSnapshot.allocationContributionOverridesPaise,
      bucket.id,
    );

  const [openingInput, setOpeningInput] = useState(() =>
    formatPaiseInput(existingSnapshot?.allocationOpeningsPaise[bucket.id] ?? 0),
  );
  const [overrideInput, setOverrideInput] = useState(() =>
    hasInitialOverride
      ? String((existingSnapshot?.allocationContributionOverridesPaise[bucket.id] ?? 0) / 100)
      : '',
  );
  const [adjustmentInput, setAdjustmentInput] = useState(() =>
    formatPaiseInput(existingSnapshot?.allocationAdjustmentsPaise[bucket.id] ?? 0),
  );
  const [error, setError] = useState<string | null>(null);

  const fallbackContributionPaise = useMemo(() => {
    if (bucket.defaultMonthlyAllocationPaise !== null) {
      return bucket.defaultMonthlyAllocationPaise;
    }
    if (
      bucket.kind === 'category' &&
      bucket.linkedCategoryId &&
      budgetConfig?.categoryLimits[bucket.linkedCategoryId] != null
    ) {
      return budgetConfig.categoryLimits[bucket.linkedCategoryId] ?? 0;
    }
    if (bucket.kind === 'investment' && budgetConfig?.monthlyInvestmentTargetPaise != null) {
      return budgetConfig.monthlyInvestmentTargetPaise;
    }
    return 0;
  }, [bucket, budgetConfig]);

  const preview = useMemo(() => {
    const opening = parseSignedRupees(openingInput, 'Opening Balance');
    const override = parseOptionalNonNegativeRupees(overrideInput, 'Contribution Override');
    const adj = parseSignedRupees(adjustmentInput, 'Manual Adjustment');
    const openingPaise = opening.ok ? opening.paise : 0;
    const contributionPaise =
      override.ok && override.paise !== null ? override.paise : fallbackContributionPaise;
    const adjustmentPaise = adj.ok ? adj.paise : 0;
    const closingPaise =
      openingPaise + contributionPaise - item.actualUsedPaise + adjustmentPaise;
    return { openingPaise, contributionPaise, adjustmentPaise, closingPaise };
  }, [adjustmentInput, fallbackContributionPaise, item.actualUsedPaise, openingInput, overrideInput]);

  const handleApplyQuickBalance = () => {
    if (!suggestedGapAdjustmentPaise) {
      return;
    }
    const currentAdj = parseSignedRupees(adjustmentInput, 'Manual Adjustment');
    const basePaise = currentAdj.ok ? currentAdj.paise : 0;
    const nextPaise = basePaise + suggestedGapAdjustmentPaise;
    setAdjustmentInput(nextPaise === 0 ? '' : String(nextPaise / 100));
  };

  const handleSave = async () => {
    setError(null);
    const parsedOpening = parseSignedRupees(openingInput, 'Opening Balance');
    if (!parsedOpening.ok) {
      setError(parsedOpening.error);
      return;
    }
    const parsedOverride = parseOptionalNonNegativeRupees(overrideInput, 'Contribution Override');
    if (!parsedOverride.ok) {
      setError(parsedOverride.error);
      return;
    }
    const parsedAdjustment = parseSignedRupees(adjustmentInput, 'Manual Adjustment');
    if (!parsedAdjustment.ok) {
      setError(parsedAdjustment.error);
      return;
    }

    const nextOpenings: Record<string, number> = {
      ...(existingSnapshot?.allocationOpeningsPaise ?? {}),
      [bucket.id]: parsedOpening.paise,
    };

    const nextOverrides: Record<string, number> = {
      ...(existingSnapshot?.allocationContributionOverridesPaise ?? {}),
    };
    if (parsedOverride.paise === null) {
      delete nextOverrides[bucket.id];
    } else {
      nextOverrides[bucket.id] = parsedOverride.paise;
    }

    const nextAdjustments: Record<string, number> = {
      ...(existingSnapshot?.allocationAdjustmentsPaise ?? {}),
      [bucket.id]: parsedAdjustment.paise,
    };

    const nowIso = new Date().toISOString();
    const nextSnapshot: MonthlyBalanceSnapshot = {
      id: monthKey,
      monthKey,
      createdByUid: existingSnapshot?.createdByUid ?? userUid,
      createdAt: existingSnapshot?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      schemaVersion: existingSnapshot?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
      accountOpeningsPaise: { ...(existingSnapshot?.accountOpeningsPaise ?? {}) },
      allocationOpeningsPaise: nextOpenings,
      allocationContributionOverridesPaise: nextOverrides,
      allocationAdjustmentsPaise: nextAdjustments,
      closedAt: existingSnapshot?.closedAt ?? null,
      closedByUid: existingSnapshot?.closedByUid ?? null,
    };

    try {
      await onSave(nextSnapshot);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save allocation values.');
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={`${bucket.name} · ${monthLabel}`}
      footer={
        <Button
          label={isSaving ? 'Saving...' : 'Save Bucket Values'}
          loading={isSaving}
          onPress={() => void handleSave()}
        />
      }
    >
      {error ? <ErrorBanner message={error} /> : null}

      <View className="flex-row items-center gap-2.5">
        <CategoryBadge icon={bucket.icon} colorToken={bucket.colorToken} size="sm" />
        <View className="flex-1">
          <Text variant="body" numberOfLines={1} className="font-semibold">
            {bucket.name}
          </Text>
          <Text variant="caption">
            {bucket.kind === 'category'
              ? 'Category-linked bucket'
              : bucket.kind === 'investment'
                ? 'Investment bucket'
                : 'Standalone sinking fund'}
          </Text>
        </View>
      </View>

      <TextField
        label="Opening Balance (₹)"
        value={openingInput}
        onChangeText={setOpeningInput}
        placeholder="0"
        keyboardType="numbers-and-punctuation"
        maxLength={18}
      />

      <View className="gap-1">
        <TextField
          label="Monthly Contribution Override (₹)"
          value={overrideInput}
          onChangeText={setOverrideInput}
          placeholder="Use default / budget"
          keyboardType="decimal-pad"
          maxLength={16}
        />
        <Text variant="caption">{describeFallbackContribution(item, budgetConfig)}</Text>
      </View>

      <View className="gap-2">
        <TextField
          label="Manual Adjustment (±₹)"
          infoTip="Use positive or negative adjustments to move money between virtual buckets or balance the month-end equation."
          value={adjustmentInput}
          onChangeText={setAdjustmentInput}
          placeholder="0"
          keyboardType="numbers-and-punctuation"
          maxLength={18}
        />
        {suggestedGapAdjustmentPaise != null && suggestedGapAdjustmentPaise !== 0 ? (
          <Button
            label={`Apply gap ${suggestedGapAdjustmentPaise > 0 ? '+' : '−'}${formatPaise(Math.abs(suggestedGapAdjustmentPaise), { round: true, spaced: true })} to balance`}
            variant="secondary"
            size="sm"
            leftIcon={<Sparkles size={14} color={palette.primary} />}
            onPress={handleApplyQuickBalance}
          />
        ) : null}
      </View>

      <Card className="gap-1.5 bg-muted/60 px-3 py-2.5">
        <Text variant="caption" className="font-semibold">
          Closing Preview
        </Text>
        <View className="flex-row items-center justify-between">
          <Text variant="caption">Opening</Text>
          <AmountText paise={preview.openingPaise} round size="sm" sign="auto" tone="muted" />
        </View>
        <View className="flex-row items-center justify-between">
          <Text variant="caption">+ Allocated</Text>
          <AmountText paise={preview.contributionPaise} round size="sm" sign="plus" tone="income" />
        </View>
        <View className="flex-row items-center justify-between">
          <Text variant="caption">− Actual Used</Text>
          <AmountText
            paise={item.actualUsedPaise}
            round
            size="sm"
            sign="auto"
            tone={item.actualUsedPaise > 0 ? 'expense' : item.actualUsedPaise < 0 ? 'income' : 'muted'}
          />
        </View>
        <View className="flex-row items-center justify-between">
          <Text variant="caption">± Adjustment</Text>
          <AmountText
            paise={preview.adjustmentPaise}
            round
            size="sm"
            sign="auto"
            tone={preview.adjustmentPaise > 0 ? 'income' : preview.adjustmentPaise < 0 ? 'destructive' : 'muted'}
          />
        </View>
        <Separator />
        <View className="flex-row items-center justify-between">
          <Text variant="body" className="font-semibold">
            Closing Balance
          </Text>
          <AmountText
            paise={preview.closingPaise}
            round
            size="md"
            sign="auto"
            tone={preview.closingPaise < 0 ? 'destructive' : 'default'}
          />
        </View>
      </Card>
    </BottomSheet>
  );
}
