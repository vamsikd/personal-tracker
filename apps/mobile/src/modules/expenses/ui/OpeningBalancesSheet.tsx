import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ErrorBanner } from '@/components/feedback';
import {
  BottomSheet,
  Button,
  Separator,
  Text,
  TextField,
  Toggle,
} from '@/components/ui';
import { formatPaise, rupeesToPaise } from '@/core/utils';

import {
  type AccountStatement,
  EXPENSE_SCHEMA_VERSION,
  type MonthlyBalanceSnapshot,
} from '../domain';

import { BankBadge } from './BankBadge';

export interface OpeningBalancesSheetProps {
  visible: boolean;
  monthLabel: string;
  monthKey: string;
  accounts: readonly AccountStatement[];
  existingSnapshot: MonthlyBalanceSnapshot | null;
  focusSourceId?: string | null;
  userUid: string;
  isSaving: boolean;
  onSave: (snapshot: MonthlyBalanceSnapshot) => Promise<void>;
  onClose: () => void;
}

function parseOptionalSignedRupeesToPaise(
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

function parseOptionalPositiveRupeesToPaise(
  raw: string,
  label: string,
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned.length === 0) {
    return { ok: true, paise: 0 };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: `Enter a non-negative rupee amount for ${label}.` };
  }
  return { ok: true, paise: rupeesToPaise(num) };
}

function formatPaiseInputValue(paise: number): string {
  if (paise === 0) {
    return '';
  }
  return String(paise / 100);
}

export function OpeningBalancesSheet(props: OpeningBalancesSheetProps) {
  if (!props.visible) {
    return null;
  }

  return (
    <OpeningBalancesForm
      key={`${props.monthKey}-${props.focusSourceId ?? 'all'}-${props.existingSnapshot?.updatedAt ?? 'none'}`}
      {...props}
    />
  );
}

function OpeningBalancesForm({
  visible,
  monthLabel,
  monthKey,
  accounts,
  existingSnapshot,
  focusSourceId = null,
  userUid,
  isSaving,
  onSave,
  onClose,
}: OpeningBalancesSheetProps) {
  const visibleAccounts = useMemo(
    () => (focusSourceId ? accounts.filter((a) => a.sourceId === focusSourceId) : accounts),
    [accounts, focusSourceId],
  );
  const bankAndCash = useMemo(
    () => visibleAccounts.filter((a) => a.sourceType !== 'credit_card'),
    [visibleAccounts],
  );
  const creditCards = useMemo(
    () => visibleAccounts.filter((a) => a.sourceType === 'credit_card'),
    [visibleAccounts],
  );

  const [inputs, setInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const acc of visibleAccounts) {
      const existing = existingSnapshot?.accountOpeningsPaise[acc.sourceId] ?? 0;
      map[acc.sourceId] =
        acc.sourceType === 'credit_card'
          ? formatPaiseInputValue(Math.abs(existing))
          : formatPaiseInputValue(existing);
    }
    return map;
  });

  const [ccOverpaid, setCcOverpaid] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const acc of creditCards) {
      const existing = existingSnapshot?.accountOpeningsPaise[acc.sourceId] ?? 0;
      map[acc.sourceId] = existing > 0;
    }
    return map;
  });

  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    const nextAccountOpenings: Record<string, number> = {
      ...(existingSnapshot?.accountOpeningsPaise ?? {}),
    };

    for (const acc of visibleAccounts) {
      const raw = inputs[acc.sourceId] ?? '';
      if (acc.sourceType === 'credit_card') {
        const parsed = parseOptionalPositiveRupeesToPaise(raw, acc.sourceName);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        const isCredit = Boolean(ccOverpaid[acc.sourceId]);
        nextAccountOpenings[acc.sourceId] =
          parsed.paise === 0 ? 0 : isCredit ? parsed.paise : -parsed.paise;
      } else {
        const parsed = parseOptionalSignedRupeesToPaise(raw, acc.sourceName);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        nextAccountOpenings[acc.sourceId] = parsed.paise;
      }
    }

    const nowIso = new Date().toISOString();
    const nextSnapshot: MonthlyBalanceSnapshot = {
      id: monthKey,
      monthKey,
      createdByUid: existingSnapshot?.createdByUid ?? userUid,
      createdAt: existingSnapshot?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      schemaVersion: existingSnapshot?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
      accountOpeningsPaise: nextAccountOpenings,
      allocationOpeningsPaise: { ...(existingSnapshot?.allocationOpeningsPaise ?? {}) },
      allocationContributionOverridesPaise: {
        ...(existingSnapshot?.allocationContributionOverridesPaise ?? {}),
      },
      allocationAdjustmentsPaise: { ...(existingSnapshot?.allocationAdjustmentsPaise ?? {}) },
      closedAt: existingSnapshot?.closedAt ?? null,
      closedByUid: existingSnapshot?.closedByUid ?? null,
    };

    try {
      await onSave(nextSnapshot);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save opening balances.');
    }
  };

  const singleAccount = focusSourceId && visibleAccounts.length === 1 ? visibleAccounts[0] : null;
  const title = singleAccount
    ? `${singleAccount.sourceName} Opening`
    : `Opening Balances · ${monthLabel}`;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          label={isSaving ? 'Saving...' : 'Save Opening Balances'}
          loading={isSaving}
          onPress={() => void handleSubmit()}
        />
      }
    >
      {error ? <ErrorBanner message={error} /> : null}

      {bankAndCash.length > 0 ? (
        <View className="gap-3">
          {!singleAccount ? (
            <Text variant="caption" className="font-semibold uppercase tracking-wide">
              Bank Accounts &amp; Cash
            </Text>
          ) : null}
          {bankAndCash.map((acc, idx) => (
            <React.Fragment key={acc.sourceId}>
              {idx > 0 ? <Separator /> : null}
              <View className="gap-2">
                <View className="flex-row items-center gap-2.5">
                  <BankBadge
                    name={acc.sourceName}
                    institutionName={acc.institutionName}
                    sourceType={acc.sourceType}
                    size="sm"
                  />
                  <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                    {acc.sourceName}
                  </Text>
                </View>
                <TextField
                  label="Opening Balance (₹)"
                  value={inputs[acc.sourceId] ?? ''}
                  onChangeText={(text) =>
                    setInputs((prev) => ({ ...prev, [acc.sourceId]: text }))
                  }
                  placeholder="0"
                  keyboardType="numbers-and-punctuation"
                  maxLength={18}
                />
              </View>
            </React.Fragment>
          ))}
        </View>
      ) : null}

      {bankAndCash.length > 0 && creditCards.length > 0 ? <Separator /> : null}

      {creditCards.length > 0 ? (
        <View className="gap-3">
          {!singleAccount ? (
            <Text variant="caption" className="font-semibold uppercase tracking-wide">
              Credit Cards
            </Text>
          ) : null}
          {creditCards.map((acc, idx) => {
            const raw = inputs[acc.sourceId] ?? '';
            const isCredit = Boolean(ccOverpaid[acc.sourceId]);
            const parsed = parseOptionalPositiveRupeesToPaise(raw, acc.sourceName);
            const previewPaise = parsed.ok ? parsed.paise : 0;

            return (
              <React.Fragment key={acc.sourceId}>
                {idx > 0 ? <Separator /> : null}
                <View className="gap-2">
                  <View className="flex-row items-center gap-2.5">
                    <BankBadge
                      name={acc.sourceName}
                      institutionName={acc.institutionName}
                      sourceType={acc.sourceType}
                      size="sm"
                    />
                    <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                      {acc.sourceName}
                    </Text>
                  </View>
                  <TextField
                    label={isCredit ? 'Overpaid Credit Balance (₹)' : 'Outstanding Due (₹)'}
                    value={raw}
                    onChangeText={(text) =>
                      setInputs((prev) => ({ ...prev, [acc.sourceId]: text }))
                    }
                    placeholder="0"
                    keyboardType="decimal-pad"
                    maxLength={16}
                  />
                  <View className="flex-row items-center justify-between gap-3">
                    <View className="flex-1">
                      <Text variant="caption" className="font-medium">
                        Credit / Overpaid
                      </Text>
                      {previewPaise > 0 ? (
                        <Text
                          variant="caption"
                          tabular
                          className={isCredit ? 'text-success' : 'text-destructive'}
                        >
                          {isCredit
                            ? `Stored as +${formatPaise(previewPaise, { round: true, spaced: true })} credit balance`
                            : `Stored as −${formatPaise(previewPaise, { round: true, spaced: true })} due`}
                        </Text>
                      ) : (
                        <Text variant="caption">Enable if card starts with a positive credit</Text>
                      )}
                    </View>
                    <Toggle
                      accessibilityLabel={`Mark ${acc.sourceName} as credit or overpaid`}
                      value={isCredit}
                      onValueChange={(next) =>
                        setCcOverpaid((prev) => ({ ...prev, [acc.sourceId]: next }))
                      }
                    />
                  </View>
                </View>
              </React.Fragment>
            );
          })}
        </View>
      ) : null}

      {visibleAccounts.length === 0 ? (
        <Text variant="caption">
          Add a Bank Account or Credit Card in Expense Settings → Payment Sources first.
        </Text>
      ) : null}
    </BottomSheet>
  );
}
