import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  Clock,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';

import { ConfirmDialog, ErrorBanner } from '@/components/feedback';
import { BottomSheet, Button, SegmentedControl, Text, TextField } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatDisplayTime, generateId, rupeesToPaise } from '@/core/utils';

import {
  type AllocationBucketReportItem,
  type AllocationEntry,
  EXPENSE_SCHEMA_VERSION,
  formatLocalDateIso,
  type MonthWindow,
} from '../domain';

import {
  AllocationBalancePreviewCard,
  type AllocationBalancePreviewRow,
} from './AllocationBalancePreviewCard';
import { AllocationBucketPickerField } from './AllocationBucketPickerField';

export type AllocationTransferSheetMode = 'transfer' | 'adjustment';
type AdjustmentDirection = 'credit' | 'debit';

export interface AllocationTransferSheetProps {
  visible: boolean;
  selectedMonth: MonthWindow;
  isCurrentMonth: boolean;
  items: readonly AllocationBucketReportItem[];
  allEntries: readonly AllocationEntry[];
  userUid: string;
  isSaving: boolean;
  initialMode?: AllocationTransferSheetMode;
  initialFromBucketId?: string | null;
  initialToBucketId?: string | null;
  initialAmountPaise?: number | null;
  initialEditEntry?: AllocationEntry | null;
  onSaveTransfer: (outEntry: AllocationEntry, inEntry: AllocationEntry) => Promise<void>;
  onDeleteTransfer: (outId: string, inId: string) => Promise<void>;
  onSaveAdjustment: (entry: AllocationEntry) => Promise<void>;
  onDeleteAdjustment: (id: string) => Promise<void>;
  onClose: () => void;
}

function parseIsoDateToLocal(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) {
    return new Date();
  }
  return new Date(y, m - 1, d);
}

function combineLocalDateAndTimeIso(dateIso: string, timeSourceIso?: string | null): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const timeRef = timeSourceIso ? new Date(timeSourceIso) : new Date();
  const validRef = Number.isNaN(timeRef.getTime()) ? new Date() : timeRef;
  if (y && m && d) {
    return new Date(
      y,
      m - 1,
      d,
      validRef.getHours(),
      validRef.getMinutes(),
      validRef.getSeconds(),
    ).toISOString();
  }
  return validRef.toISOString();
}

function parsePositiveRupees(
  raw: string,
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned.length === 0) {
    return { ok: true, paise: 0 };
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { ok: false, error: 'Enter a positive rupee amount.' };
  }
  const paise = rupeesToPaise(parsed);
  if (paise <= 0) {
    return { ok: false, error: 'Amount must be greater than ₹0.' };
  }
  return { ok: true, paise };
}

function resolveDefaultDate(isCurrentMonth: boolean, selectedMonth: MonthWindow): string {
  return isCurrentMonth ? formatLocalDateIso(new Date()) : selectedMonth.endDate;
}

function resolvePairedTransferLegs(
  entry: AllocationEntry | null,
  allEntries: readonly AllocationEntry[],
): { outLeg: AllocationEntry | null; inLeg: AllocationEntry | null } {
  if (!entry || !entry.transferGroupId) {
    return { outLeg: null, inLeg: null };
  }
  const peers = allEntries.filter(
    (e) => e.deletedAt === null && e.transferGroupId === entry.transferGroupId,
  );
  const outLeg = peers.find((e) => e.entryKind === 'transfer_out') ?? null;
  const inLeg = peers.find((e) => e.entryKind === 'transfer_in') ?? null;
  return { outLeg, inLeg };
}

export function AllocationTransferSheet(props: AllocationTransferSheetProps) {
  if (!props.visible) {
    return null;
  }

  return (
    <AllocationTransferForm
      key={`${props.initialEditEntry?.id ?? 'new'}-${props.initialMode ?? 'transfer'}-${props.initialFromBucketId ?? ''}-${props.initialToBucketId ?? ''}-${props.initialAmountPaise ?? ''}-${props.selectedMonth.monthKey}`}
      {...props}
    />
  );
}

function AllocationTransferForm({
  visible,
  selectedMonth,
  isCurrentMonth,
  items,
  allEntries,
  userUid,
  isSaving,
  initialMode = 'transfer',
  initialFromBucketId = null,
  initialToBucketId = null,
  initialAmountPaise = null,
  initialEditEntry = null,
  onSaveTransfer,
  onDeleteTransfer,
  onSaveAdjustment,
  onDeleteAdjustment,
  onClose,
}: AllocationTransferSheetProps) {
  const { palette } = useTheme();
  const isEditing = Boolean(initialEditEntry);
  const isEditingTransfer =
    initialEditEntry?.entryKind === 'transfer_out' ||
    initialEditEntry?.entryKind === 'transfer_in';
  const pairedLegs = useMemo(
    () => (isEditingTransfer ? resolvePairedTransferLegs(initialEditEntry, allEntries) : null),
    [allEntries, initialEditEntry, isEditingTransfer],
  );

  const defaultBufferId =
    items.find((i) => i.bucket.kind === 'standalone' && i.bucket.isActive)?.bucket.id ??
    items[0]?.bucket.id ??
    null;
  const defaultSecondId =
    items.find((i) => i.bucket.id !== defaultBufferId)?.bucket.id ?? null;

  const [mode] = useState<AllocationTransferSheetMode>(() => {
    if (initialEditEntry) {
      return isEditingTransfer ? 'transfer' : 'adjustment';
    }
    return initialMode;
  });
  const [fromBucketId, setFromBucketId] = useState<string | null>(() => {
    if (pairedLegs?.outLeg) {
      return pairedLegs.outLeg.bucketId;
    }
    if (initialFromBucketId) {
      return initialFromBucketId;
    }
    return defaultBufferId;
  });
  const [toBucketId, setToBucketId] = useState<string | null>(() => {
    if (pairedLegs?.inLeg) {
      return pairedLegs.inLeg.bucketId;
    }
    if (initialToBucketId) {
      return initialToBucketId;
    }
    return items.find((i) => i.bucket.id !== (initialFromBucketId ?? defaultBufferId))?.bucket.id ??
      defaultSecondId;
  });
  const [adjBucketId, setAdjBucketId] = useState<string | null>(() => {
    if (initialEditEntry && !isEditingTransfer) {
      return initialEditEntry.bucketId;
    }
    return initialToBucketId ?? initialFromBucketId ?? defaultBufferId;
  });
  const [adjDirection, setAdjDirection] = useState<AdjustmentDirection>(() => {
    if (initialEditEntry && !isEditingTransfer && initialEditEntry.amountPaise < 0) {
      return 'debit';
    }
    return 'credit';
  });
  const [amountInput, setAmountInput] = useState<string>(() => {
    if (initialEditEntry) {
      return String(Math.abs(initialEditEntry.amountPaise) / 100);
    }
    if (initialAmountPaise && initialAmountPaise > 0) {
      return String(initialAmountPaise / 100);
    }
    return '';
  });
  const todayIso = useMemo(() => formatLocalDateIso(new Date()), []);
  const initialDate =
    initialEditEntry?.entryDate ?? resolveDefaultDate(isCurrentMonth, selectedMonth);
  const [entryDate, setEntryDate] = useState<string>(initialDate);
  const [entryAt, setEntryAt] = useState<string>(
    () =>
      initialEditEntry?.entryAt ??
      combineLocalDateAndTimeIso(
        initialDate,
        initialEditEntry?.createdAt ?? new Date().toISOString(),
      ),
  );
  const [noteInput, setNoteInput] = useState<string>(initialEditEntry?.note ?? '');
  const [descriptionInput, setDescriptionInput] = useState<string>(
    initialEditEntry?.description ?? '',
  );
  const [openPicker, setOpenPicker] = useState<'from' | 'to' | 'adj' | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.bucket.id, item])),
    [items],
  );

  const parsedAmount = useMemo(() => parsePositiveRupees(amountInput), [amountInput]);
  const previewAmountPaise = parsedAmount.ok ? parsedAmount.paise : 0;

  const previewRows: AllocationBalancePreviewRow[] = useMemo(() => {
    if (mode === 'transfer') {
      const fromItem = fromBucketId ? itemById.get(fromBucketId) : undefined;
      const toItem = toBucketId ? itemById.get(toBucketId) : undefined;
      if (!fromItem || !toItem) {
        return [];
      }
      // Adjust base balances by reverting the original leg delta when editing an existing transfer
      const origOutDelta =
        pairedLegs?.outLeg && pairedLegs.outLeg.bucketId === fromItem.bucket.id
          ? pairedLegs.outLeg.amountPaise
          : pairedLegs?.inLeg && pairedLegs.inLeg.bucketId === fromItem.bucket.id
            ? pairedLegs.inLeg.amountPaise
            : 0;
      const origInDelta =
        pairedLegs?.inLeg && pairedLegs.inLeg.bucketId === toItem.bucket.id
          ? pairedLegs.inLeg.amountPaise
          : pairedLegs?.outLeg && pairedLegs.outLeg.bucketId === toItem.bucket.id
            ? pairedLegs.outLeg.amountPaise
            : 0;
      const fromBefore = fromItem.closingPaise - origOutDelta;
      const toBefore = toItem.closingPaise - origInDelta;
      return [
        {
          id: fromItem.bucket.id,
          bucketName: fromItem.bucket.name,
          icon: fromItem.bucket.icon,
          colorToken: fromItem.bucket.colorToken,
          deltaPaise: -previewAmountPaise,
          beforePaise: fromItem.closingPaise,
          afterPaise: fromBefore - previewAmountPaise,
        },
        {
          id: toItem.bucket.id,
          bucketName: toItem.bucket.name,
          icon: toItem.bucket.icon,
          colorToken: toItem.bucket.colorToken,
          deltaPaise: previewAmountPaise,
          beforePaise: toItem.closingPaise,
          afterPaise: toBefore + previewAmountPaise,
        },
      ];
    }

    const adjItem = adjBucketId ? itemById.get(adjBucketId) : undefined;
    if (!adjItem) {
      return [];
    }
    const origDelta =
      initialEditEntry && !isEditingTransfer && initialEditEntry.bucketId === adjItem.bucket.id
        ? initialEditEntry.amountPaise
        : 0;
    const baseBefore = adjItem.closingPaise - origDelta;
    const signedDelta = adjDirection === 'credit' ? previewAmountPaise : -previewAmountPaise;
    return [
      {
        id: adjItem.bucket.id,
        bucketName: adjItem.bucket.name,
        icon: adjItem.bucket.icon,
        colorToken: adjItem.bucket.colorToken,
        deltaPaise: signedDelta,
        beforePaise: adjItem.closingPaise,
        afterPaise: baseBefore + signedDelta,
      },
    ];
  }, [
    adjBucketId,
    adjDirection,
    fromBucketId,
    initialEditEntry,
    isEditingTransfer,
    itemById,
    mode,
    pairedLegs,
    previewAmountPaise,
    toBucketId,
  ]);

  const handleDateChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }
    if (event.type === 'set' && selected) {
      const nextDateIso = formatLocalDateIso(selected);
      setEntryDate(nextDateIso);
      setEntryAt((prev) => combineLocalDateAndTimeIso(nextDateIso, prev));
    }
  };

  const handleTimeChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setShowTimePicker(false);
    }
    if (event.type === 'set' && selected) {
      setEntryAt(combineLocalDateAndTimeIso(entryDate, selected.toISOString()));
    }
  };

  const handleSave = async () => {
    setError(null);
    if (!parsedAmount.ok || parsedAmount.paise <= 0) {
      setError(parsedAmount.ok ? 'Enter an amount greater than ₹0.' : parsedAmount.error);
      return;
    }

    const trimmedNote = noteInput.trim();
    if (!trimmedNote) {
      setError(
        mode === 'transfer'
          ? 'Enter notes describing what this transfer is for.'
          : 'Enter notes describing what this adjustment is for.',
      );
      return;
    }

    const monthKey = entryDate.slice(0, 7);
    const nowIso = new Date().toISOString();
    const note = trimmedNote.slice(0, 240);
    const trimmedDescription = descriptionInput.trim();
    const description =
      trimmedDescription.length > 0 ? trimmedDescription.slice(0, 240) : null;

    try {
      if (mode === 'transfer') {
        if (!fromBucketId || !toBucketId) {
          setError('Select both source and destination buckets.');
          return;
        }
        if (fromBucketId === toBucketId) {
          setError('Source and destination buckets must be different.');
          return;
        }
        const fromItem = itemById.get(fromBucketId);
        const toItem = itemById.get(toBucketId);
        if (!fromItem || !toItem) {
          setError('Selected buckets are no longer available.');
          return;
        }
        const groupId = pairedLegs?.outLeg?.transferGroupId ?? `trf_${generateId().slice(0, 12)}`;
        const outId = pairedLegs?.outLeg?.id ?? `ae_out_${generateId().slice(0, 10)}`;
        const inId = pairedLegs?.inLeg?.id ?? `ae_in_${generateId().slice(0, 10)}`;

        const outEntry: AllocationEntry = {
          id: outId,
          bucketId: fromItem.bucket.id,
          monthKey,
          entryDate,
          entryAt,
          entryKind: 'transfer_out',
          amountPaise: -parsedAmount.paise,
          transferGroupId: groupId,
          counterpartyBucketId: toItem.bucket.id,
          counterpartyBucketName: toItem.bucket.name.slice(0, 40),
          note,
          description,
          createdByUid: pairedLegs?.outLeg?.createdByUid ?? userUid,
          createdAt: pairedLegs?.outLeg?.createdAt ?? nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: pairedLegs?.outLeg?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
        };
        const inEntry: AllocationEntry = {
          id: inId,
          bucketId: toItem.bucket.id,
          monthKey,
          entryDate,
          entryAt,
          entryKind: 'transfer_in',
          amountPaise: parsedAmount.paise,
          transferGroupId: groupId,
          counterpartyBucketId: fromItem.bucket.id,
          counterpartyBucketName: fromItem.bucket.name.slice(0, 40),
          note,
          description,
          createdByUid: pairedLegs?.inLeg?.createdByUid ?? userUid,
          createdAt: pairedLegs?.inLeg?.createdAt ?? nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: pairedLegs?.inLeg?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
        };
        await onSaveTransfer(outEntry, inEntry);
        onClose();
        return;
      }

      if (!adjBucketId) {
        setError('Select a bucket to adjust.');
        return;
      }
      const signedPaise = adjDirection === 'credit' ? parsedAmount.paise : -parsedAmount.paise;
      const entry: AllocationEntry = {
        id: initialEditEntry && !isEditingTransfer ? initialEditEntry.id : `ae_adj_${generateId().slice(0, 10)}`,
        bucketId: adjBucketId,
        monthKey,
        entryDate,
        entryAt,
        entryKind: 'adjustment',
        amountPaise: signedPaise,
        transferGroupId: null,
        counterpartyBucketId: null,
        counterpartyBucketName: null,
        note,
        description,
        createdByUid:
          initialEditEntry && !isEditingTransfer ? initialEditEntry.createdByUid : userUid,
        createdAt:
          initialEditEntry && !isEditingTransfer ? initialEditEntry.createdAt : nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        schemaVersion:
          initialEditEntry && !isEditingTransfer
            ? initialEditEntry.schemaVersion
            : EXPENSE_SCHEMA_VERSION,
      };
      await onSaveAdjustment(entry);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.');
    }
  };

  const handleConfirmDelete = async () => {
    setConfirmDeleteOpen(false);
    setError(null);
    try {
      if (isEditingTransfer && pairedLegs?.outLeg && pairedLegs?.inLeg) {
        await onDeleteTransfer(pairedLegs.outLeg.id, pairedLegs.inLeg.id);
      } else if (initialEditEntry) {
        await onDeleteAdjustment(initialEditEntry.id);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete entry.');
    }
  };

  const title = isEditing
    ? isEditingTransfer
      ? 'Edit Transfer'
      : 'Edit Adjustment'
    : mode === 'transfer'
      ? 'Transfer Allocation'
      : 'Manual Adjustment';

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={onClose}
        title={title}
        footer={
          <View className="flex-row gap-2.5">
            {isEditing ? (
              <Button
                label="Delete"
                variant="destructive"
                disabled={isSaving}
                leftIcon={<Trash2 size={15} color={palette.destructiveForeground} />}
                onPress={() => setConfirmDeleteOpen(true)}
                className="flex-1"
              />
            ) : null}
            <Button
              label={
                isSaving
                  ? 'Saving...'
                  : isEditing
                    ? 'Save'
                    : mode === 'transfer'
                      ? 'Transfer Funds'
                      : 'Save Adjustment'
              }
              loading={isSaving}
              leftIcon={
                isEditing || mode !== 'transfer' ? (
                  <Check size={15} color={palette.primaryForeground} />
                ) : (
                  <ArrowLeftRight size={15} color={palette.primaryForeground} />
                )
              }
              onPress={() => void handleSave()}
              className="flex-1"
            />
          </View>
        }
      >
        {error ? <ErrorBanner message={error} /> : null}

        {mode === 'transfer' ? (
          <View className="gap-3">
            <AllocationBucketPickerField
              label="From Bucket *"
              items={items}
              selectedBucketId={fromBucketId}
              excludeBucketId={toBucketId}
              open={openPicker === 'from'}
              onToggleOpen={() => setOpenPicker((prev) => (prev === 'from' ? null : 'from'))}
              onSelect={(id) => {
                setFromBucketId(id);
                setOpenPicker(null);
              }}
            />
            <AllocationBucketPickerField
              label="To Bucket *"
              items={items}
              selectedBucketId={toBucketId}
              excludeBucketId={fromBucketId}
              open={openPicker === 'to'}
              onToggleOpen={() => setOpenPicker((prev) => (prev === 'to' ? null : 'to'))}
              onSelect={(id) => {
                setToBucketId(id);
                setOpenPicker(null);
              }}
            />
          </View>
        ) : (
          <View className="gap-3">
            <AllocationBucketPickerField
              label="Bucket *"
              items={items}
              selectedBucketId={adjBucketId}
              open={openPicker === 'adj'}
              onToggleOpen={() => setOpenPicker((prev) => (prev === 'adj' ? null : 'adj'))}
              onSelect={(id) => {
                setAdjBucketId(id);
                setOpenPicker(null);
              }}
            />
            <View className="gap-1.5">
              <Text variant="caption" className="font-medium">
                Direction *
              </Text>
              <SegmentedControl<AdjustmentDirection>
                accessibilityLabel="Adjustment direction"
                value={adjDirection}
                onChange={setAdjDirection}
                options={[
                  {
                    value: 'credit',
                    label: 'Credit (+)',
                    renderIcon: (selected) => (
                      <Plus
                        size={13}
                        color={selected ? palette.primary : palette.mutedForeground}
                      />
                    ),
                  },
                  {
                    value: 'debit',
                    label: 'Debit (−)',
                    renderIcon: (selected) => (
                      <Minus
                        size={13}
                        color={selected ? palette.primary : palette.mutedForeground}
                      />
                    ),
                  },
                ]}
              />
            </View>
          </View>
        )}

        <TextField
          label="Amount (₹) *"
          value={amountInput}
          onChangeText={setAmountInput}
          placeholder="0"
          keyboardType="decimal-pad"
          maxLength={16}
        />

        <View className="flex-row gap-2">
          <View className="flex-1 gap-1">
            <Text variant="caption" className="font-medium">
              Date *
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select entry date"
              onPress={() => setShowDatePicker(true)}
              className="min-h-[44px] flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
            >
              <Calendar size={16} color={palette.primary} />
              <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                {entryDate === todayIso
                  ? `${formatDisplayDate(entryDate).replace(/\s+\d{4}$/, '')} (Today)`
                  : formatDisplayDate(entryDate)}
              </Text>
            </Pressable>
          </View>

          <View className="w-[132px] gap-1">
            <Text variant="caption" className="font-medium">
              Time
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select entry time"
              onPress={() => setShowTimePicker(true)}
              className="min-h-[44px] flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
            >
              <Clock size={16} color={palette.primary} />
              <Text variant="body" tabular numberOfLines={1} className="flex-1 font-medium">
                {formatDisplayTime(entryAt) ?? 'Now'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View className="gap-1">
          <Text variant="caption" className="font-medium">
            Notes *
          </Text>
          <View className="min-h-[44px] flex-row items-center rounded-xl border border-input bg-muted px-3">
            <TextInput
              value={noteInput}
              onChangeText={setNoteInput}
              placeholder={mode === 'transfer' ? 'Transfer reason?' : 'Adjustment reason?'}
              placeholderTextColor={palette.mutedForeground}
              maxLength={240}
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
              style={{ color: palette.foreground }}
              className="flex-1 py-2 text-[15px]"
            />
            {noteInput.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear notes"
                onPress={() => setNoteInput('')}
                className="p-1"
              >
                <X size={16} color={palette.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <View className="gap-1">
          <Text variant="caption" className="font-medium">
            Description (optional)
          </Text>
          <View className="min-h-[88px] flex-row items-start rounded-xl border border-input bg-muted px-3 py-2">
            <TextInput
              value={descriptionInput}
              onChangeText={setDescriptionInput}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={240}
              placeholder="Add extra context or memo..."
              placeholderTextColor={palette.mutedForeground}
              style={{ color: palette.foreground, minHeight: 72 }}
              className="flex-1 text-[15px] leading-5"
            />
            {descriptionInput.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear description"
                onPress={() => setDescriptionInput('')}
                className="p-1"
              >
                <X size={16} color={palette.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <AllocationBalancePreviewCard
          rows={previewRows}
          entryDate={entryDate}
          entryAt={entryAt}
        />

        {showDatePicker ? (
          <DateTimePicker
            value={parseIsoDateToLocal(entryDate)}
            mode="date"
            display="default"
            onChange={handleDateChange}
          />
        ) : null}

        {showTimePicker ? (
          <DateTimePicker
            value={new Date(entryAt)}
            mode="time"
            display="default"
            onChange={handleTimeChange}
          />
        ) : null}
      </BottomSheet>

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title={isEditingTransfer ? 'Delete transfer?' : 'Delete adjustment?'}
        description={
          isEditingTransfer
            ? 'Both debit and credit legs will be removed from their bucket ledgers.'
            : 'This adjustment will be removed from the bucket ledger.'
        }
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
