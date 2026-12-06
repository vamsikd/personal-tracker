import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  MessageSquareText,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  Badge,
  Button,
  Card,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  Text,
  Toggle,
} from '@/components/ui';
import {
  getSmsPermissionStatus,
  isSmsIngestionSupported,
  requestSmsReadPermission,
} from '@/core/sms';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise, generateId, rupeesToPaise } from '@/core/utils';

import {
  type EntryMethod,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type ExpenseType,
  formatLocalDateIso,
  type LocalSmsDraft,
  normalizeAliasKey,
  parseFinancialSms,
  recognizeMerchantAndCategory,
} from '../domain';
import {
  useCreateExpense,
  useExpenseById,
  useExpenseCategories,
  useExpenseSpace,
  useMerchantAliases,
  usePaymentSources,
  useRemoveExpense,
  useSmsReviewQueue,
  useUpdateExpense,
  useUpsertMerchantAlias,
} from '../hooks';

import { CategoryBadge } from './categoryVisuals';

type EntryTabMode = 'manual' | 'paste' | 'sms';

function parseIsoDateToLocal(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (y && m && d) {
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  return new Date();
}

function parseInitialMode(raw: string | string[] | undefined): EntryTabMode {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'paste' || val === 'sms') {
    return val;
  }
  return 'manual';
}

export function ExpenseEntryScreen() {
  const params = useLocalSearchParams<{ id?: string; mode?: string }>();
  const expenseId = Array.isArray(params.id) ? params.id[0] : params.id;
  const initialMode = parseInitialMode(params.mode);

  const existingQuery = useExpenseById(expenseId ?? null);

  if (expenseId && existingQuery.isLoading) {
    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
        <View className="p-4">
          <CardSkeleton />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <ExpenseEntryForm
      key={existingQuery.data?.id ?? `new-${initialMode}`}
      existing={existingQuery.data ?? null}
      initialMode={initialMode}
    />
  );
}

interface ExpenseEntryFormProps {
  existing: Expense | null;
  initialMode: EntryTabMode;
}

function ExpenseEntryForm({ existing, initialMode }: ExpenseEntryFormProps) {
  const router = useRouter();
  const { palette } = useTheme();
  const { userUid, permission, canWrite } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const { data: aliases = [] } = useMerchantAliases();
  const smsQueue = useSmsReviewQueue();

  const createMutation = useCreateExpense();
  const updateMutation = useUpdateExpense();
  const removeMutation = useRemoveExpense();
  const upsertAliasMutation = useUpsertMerchantAlias();

  const isEditing = Boolean(existing);
  const readOnly = !canWrite;
  const todayIso = useMemo(() => formatLocalDateIso(new Date()), []);

  const [mode, setMode] = useState<EntryTabMode>(isEditing ? 'manual' : initialMode);
  const [amountInput, setAmountInput] = useState(
    existing ? String(existing.amountPaise / 100) : '',
  );
  const [type, setType] = useState<ExpenseType>(existing?.type ?? 'expense');
  const [notesInput, setNotesInput] = useState(
    existing?.merchant ?? existing?.notes ?? '',
  );
  const [categoryId, setCategoryId] = useState<string>(
    existing?.categoryId ?? 'cat_groceries',
  );
  const [categoryTouched, setCategoryTouched] = useState(Boolean(existing));
  const [transactionDate, setTransactionDate] = useState<string>(
    existing?.transactionDate ?? todayIso,
  );
  const [paymentSourceId, setPaymentSourceId] = useState<string>(
    existing?.paymentSourceId ?? 'src_other',
  );
  const [cardLastFour, setCardLastFour] = useState<string | null>(
    existing?.cardLastFour ?? null,
  );
  const [entryMethod, setEntryMethod] = useState<EntryMethod>(
    existing?.entryMethod ?? 'manual',
  );
  const [smsMessageHash, setSmsMessageHash] = useState<string | null>(
    existing?.smsMessageHash ?? null,
  );
  const [pendingDraftHash, setPendingDraftHash] = useState<string | null>(null);
  const [rememberAlias, setRememberAlias] = useState(false);

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Paste SMS state
  const [pastedSms, setPastedSms] = useState('');
  const [pasteDuplicateWarning, setPasteDuplicateWarning] = useState<string | null>(null);

  // SMS disclosure modal state
  const [showSmsDisclosure, setShowSmsDisclosure] = useState(false);
  const [smsInfoBanner, setSmsInfoBanner] = useState<string | null>(null);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories],
  );
  const categoriesForType = useMemo(() => {
    const targetKind = type === 'income' || type === 'refund' ? 'income' : 'expense';
    const filtered = activeCategories.filter((c) => c.kind === targetKind);
    return filtered.length > 0 ? filtered : activeCategories;
  }, [activeCategories, type]);

  const activeSources = useMemo(
    () => paymentSources.filter((s) => s.isActive),
    [paymentSources],
  );

  const suggestion = useMemo(
    () => recognizeMerchantAndCategory(notesInput, aliases, activeCategories),
    [activeCategories, aliases, notesInput],
  );

  const effectiveCategoryId =
    !categoryTouched && suggestion ? suggestion.categoryId : categoryId;
  const selectedCategory =
    categories.find((c) => c.id === effectiveCategoryId) ?? categoriesForType[0] ?? categories[0];
  const selectedSource =
    paymentSources.find((s) => s.id === paymentSourceId) ??
    paymentSources.find((s) => s.id === 'src_other') ??
    paymentSources[0];

  const trimmedNote = notesInput.trim();
  const canOfferRememberAlias =
    !isEditing &&
    !readOnly &&
    trimmedNote.length >= 2 &&
    trimmedNote.length <= 32 &&
    !suggestion &&
    Boolean(selectedCategory);

  const pastedPreview = useMemo(() => {
    if (pastedSms.trim().length < 10) {
      return null;
    }
    return parseFinancialSms({
      body: pastedSms,
      paymentSources: activeSources,
      aliases,
      categories: activeCategories,
    });
  }, [activeCategories, activeSources, aliases, pastedSms]);

  const handleDateChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }
    if (event.type === 'set' && selected) {
      setTransactionDate(formatLocalDateIso(selected));
    }
  };

  const handleSaveManual = async () => {
    if (readOnly) {
      return;
    }
    setFormError(null);

    const parsedRupees = Number(amountInput.replace(/,/g, '').trim());
    if (!Number.isFinite(parsedRupees) || parsedRupees <= 0) {
      setFormError('Enter a valid amount greater than ₹0.');
      return;
    }
    if (!selectedCategory) {
      setFormError('Select a category.');
      return;
    }

    const amountPaise = rupeesToPaise(parsedRupees);
    const nowIso = new Date().toISOString();
    const resolvedMerchant =
      suggestion?.merchantName ?? (trimmedNote.length > 0 ? trimmedNote.slice(0, 80) : null);

    const payload: Expense = {
      id: existing?.id ?? generateId(),
      createdByUid: existing?.createdByUid ?? userUid,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      amountPaise,
      type,
      categoryId: selectedCategory.id,
      categoryName: selectedCategory.name,
      merchant: resolvedMerchant,
      notes: trimmedNote.length > 0 ? trimmedNote.slice(0, 240) : null,
      transactionDate,
      paymentSourceId: selectedSource?.id ?? null,
      paymentSourceName: selectedSource?.friendlyName ?? 'Other',
      sourceType: selectedSource?.sourceType ?? 'other',
      cardLastFour: selectedSource?.lastFourDigits ?? cardLastFour,
      entryMethod,
      smsMessageHash,
    };

    try {
      if (isEditing) {
        await updateMutation.mutateAsync(payload);
      } else {
        await createMutation.mutateAsync(payload);
      }

      if (pendingDraftHash) {
        await smsQueue.markApproved(pendingDraftHash);
      }

      if (rememberAlias && canOfferRememberAlias && selectedCategory) {
        const key = normalizeAliasKey(trimmedNote);
        if (key.length >= 2) {
          await upsertAliasMutation
            .mutateAsync({
              id: key,
              alias: trimmedNote,
              normalizedAlias: key,
              merchantName: trimmedNote,
              categoryId: selectedCategory.id,
              usageCount: 1,
              createdByUid: userUid,
              createdAt: nowIso,
              updatedAt: nowIso,
              deletedAt: null,
              schemaVersion: EXPENSE_SCHEMA_VERSION,
            })
            .catch(() => undefined);
        }
      }

      router.back();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save transaction.');
    }
  };

  const handleLoadParsedIntoManual = async (
    parsed: NonNullable<typeof pastedPreview>,
    targetEntryMethod: EntryMethod,
    draftHash?: string,
  ) => {
    setFormError(null);
    setPasteDuplicateWarning(null);
    const { hash, duplicate } = await smsQueue.computeSmsHashAndCheckDuplicate(
      parsed.normalizedSms,
    );
    if (duplicate) {
      setPasteDuplicateWarning(
        `Already recorded on ${formatDisplayDate(duplicate.transactionDate)} (${formatPaise(duplicate.amountPaise, { compact: true })}).`,
      );
    }
    setAmountInput(String(parsed.amountPaise / 100));
    setType(parsed.type);
    setNotesInput(parsed.merchant ?? '');
    if (parsed.suggestedCategoryId) {
      setCategoryId(parsed.suggestedCategoryId);
      setCategoryTouched(true);
    }
    setTransactionDate(parsed.transactionDate);
    setPaymentSourceId(parsed.paymentSourceId ?? 'src_other');
    setCardLastFour(parsed.cardLastFour);
    setEntryMethod(targetEntryMethod);
    setSmsMessageHash(hash);
    setPendingDraftHash(draftHash ?? null);
    setMode('manual');
  };

  const handleSavePastedDirect = async () => {
    if (!pastedPreview || readOnly) {
      return;
    }
    setFormError(null);
    setPasteDuplicateWarning(null);

    try {
      const { hash, duplicate } = await smsQueue.computeSmsHashAndCheckDuplicate(
        pastedPreview.normalizedSms,
      );
      if (duplicate && !pasteDuplicateWarning) {
        setPasteDuplicateWarning(
          `Duplicate detected: already logged on ${formatDisplayDate(duplicate.transactionDate)} for ${formatPaise(duplicate.amountPaise, { compact: true })}. Tap Save Expense again to save anyway, or Edit Details.`,
        );
        return;
      }

      const targetCategory =
        categories.find((c) => c.id === pastedPreview.suggestedCategoryId) ??
        categories.find((c) =>
          pastedPreview.type === 'income' ? c.id === 'cat_other_income' : c.id === 'cat_other_expense',
        ) ??
        categories[0];

      if (!targetCategory) {
        setFormError('No category available.');
        return;
      }

      const nowIso = new Date().toISOString();
      await createMutation.mutateAsync({
        id: generateId(),
        createdByUid: userUid,
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        amountPaise: pastedPreview.amountPaise,
        type: pastedPreview.type,
        categoryId: targetCategory.id,
        categoryName: targetCategory.name,
        merchant: pastedPreview.merchant,
        notes: pastedPreview.merchant,
        transactionDate: pastedPreview.transactionDate,
        paymentSourceId: pastedPreview.paymentSourceId,
        paymentSourceName: pastedPreview.paymentSourceName,
        sourceType: pastedPreview.sourceType,
        cardLastFour: pastedPreview.cardLastFour,
        entryMethod: 'sms_paste',
        smsMessageHash: hash,
      });
      router.back();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save pasted SMS.');
    }
  };

  const handleApproveDraft = async (draft: LocalSmsDraft) => {
    setFormError(null);
    const targetCategory =
      categories.find((c) => c.id === draft.suggestedCategoryId) ??
      categories.find((c) =>
        draft.parsedType === 'income' ? c.id === 'cat_other_income' : c.id === 'cat_other_expense',
      ) ??
      categories[0];

    if (!targetCategory) {
      return;
    }

    const nowIso = new Date().toISOString();
    try {
      await createMutation.mutateAsync({
        id: generateId(),
        createdByUid: userUid,
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        amountPaise: draft.parsedAmountPaise,
        type: draft.parsedType,
        categoryId: targetCategory.id,
        categoryName: targetCategory.name,
        merchant: draft.parsedMerchant,
        notes: draft.parsedMerchant,
        transactionDate: draft.parsedDate,
        paymentSourceId: draft.matchedPaymentSourceId,
        paymentSourceName: draft.matchedPaymentSourceName,
        sourceType: draft.matchedSourceType,
        cardLastFour: draft.parsedLastFour,
        entryMethod: 'sms_auto',
        smsMessageHash: draft.messageHash,
      });
      await smsQueue.markApproved(draft.messageHash);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to approve SMS draft.');
    }
  };

  const handleEditDraft = (draft: LocalSmsDraft) => {
    setAmountInput(String(draft.parsedAmountPaise / 100));
    setType(draft.parsedType);
    setNotesInput(draft.parsedMerchant ?? '');
    if (draft.suggestedCategoryId) {
      setCategoryId(draft.suggestedCategoryId);
      setCategoryTouched(true);
    }
    setTransactionDate(draft.parsedDate);
    setPaymentSourceId(draft.matchedPaymentSourceId ?? 'src_other');
    setCardLastFour(draft.parsedLastFour);
    setEntryMethod('sms_auto');
    setSmsMessageHash(draft.messageHash);
    setPendingDraftHash(draft.messageHash);
    setMode('manual');
  };

  const handleScanSmsClick = async () => {
    setFormError(null);
    setSmsInfoBanner(null);

    if (!isSmsIngestionSupported()) {
      setFormError('On-device SMS scanning is only supported on Android builds.');
      return;
    }

    const status = getSmsPermissionStatus();
    if (status !== 'granted') {
      setShowSmsDisclosure(true);
      return;
    }

    try {
      const result = await smsQueue.scanNow();
      setSmsInfoBanner(
        result.addedCount > 0
          ? `Found ${result.addedCount} new ${result.addedCount === 1 ? 'transaction' : 'transactions'} from bank SMS.`
          : 'No new bank transactions found in recent SMS.',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'SMS scan failed.');
    }
  };

  const handleConfirmSmsDisclosure = async () => {
    setShowSmsDisclosure(false);
    const nextStatus = await requestSmsReadPermission(permission);
    if (nextStatus !== 'granted') {
      setFormError(
        'SMS permission was not granted. You can still use Paste SMS or allow permission later in Android Settings.',
      );
      return;
    }
    try {
      const result = await smsQueue.scanNow();
      setSmsInfoBanner(
        result.addedCount > 0
          ? `Found ${result.addedCount} new ${result.addedCount === 1 ? 'transaction' : 'transactions'} from bank SMS.`
          : 'No new bank transactions found in the last 7 days.',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'SMS scan failed.');
    }
  };

  const isSaving =
    createMutation.isPending || updateMutation.isPending || removeMutation.isPending;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScreenHeader
          title={isEditing ? (readOnly ? 'Transaction Details' : 'Edit Transaction') : 'Add Expense'}
          subtitle={isEditing ? formatDisplayDate(transactionDate) : undefined}
          onBack={() => router.back()}
          backLabel="Back"
          bordered
          rightSlot={
            isEditing && !readOnly ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete transaction"
                onPress={() => setConfirmDelete(true)}
                className="h-10 w-10 items-center justify-center rounded-xl active:opacity-75"
              >
                <Trash2 size={18} color={palette.destructive} />
              </Pressable>
            ) : !isEditing && mode === 'manual' && !readOnly ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save transaction"
                disabled={isSaving}
                onPress={() => void handleSaveManual()}
                className="rounded-xl px-2.5 py-1.5 active:opacity-75"
              >
                <Text variant="body" className="font-semibold text-primary">
                  Save
                </Text>
              </Pressable>
            ) : undefined
          }
        />

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-3 px-4 pb-10 pt-3"
        >
          {!isEditing && !readOnly ? (
            <SegmentedControl<EntryTabMode>
              accessibilityLabel="Entry method"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setFormError(null);
              }}
              options={[
                { value: 'manual', label: 'Manual' },
                { value: 'paste', label: 'Paste SMS' },
                {
                  value: 'sms',
                  label:
                    smsQueue.pendingCount > 0 ? `From SMS (${smsQueue.pendingCount})` : 'From SMS',
                },
              ]}
            />
          ) : null}

          {formError ? (
            <ErrorBanner message={formError} onRetry={() => setFormError(null)} retryLabel="Dismiss" />
          ) : null}

          {mode === 'manual' ? (
            <>
              <Card className="gap-3.5">
                <View className="gap-1.5">
                  <Text variant="caption" className="font-medium">
                    Amount *
                  </Text>
                  <View className="h-14 flex-row items-center rounded-xl border border-input bg-muted px-3.5">
                    <Text variant="title" className="mr-2 text-muted-foreground">
                      ₹
                    </Text>
                    <TextInput
                      value={amountInput}
                      onChangeText={setAmountInput}
                      editable={!readOnly}
                      placeholder="0.00"
                      placeholderTextColor={palette.mutedForeground}
                      keyboardType="decimal-pad"
                      style={{ color: palette.foreground }}
                      className="flex-1 text-[24px] font-bold"
                    />
                  </View>
                </View>

                <View className="gap-1.5">
                  <Text variant="caption" className="font-medium">
                    Notes / Merchant (optional)
                  </Text>
                  <View className="min-h-[46px] flex-row items-center rounded-xl border border-input bg-muted px-3">
                    <TextInput
                      value={notesInput}
                      onChangeText={setNotesInput}
                      editable={!readOnly}
                      placeholder="e.g., BB, Swiggy, Amazon, Petrol..."
                      placeholderTextColor={palette.mutedForeground}
                      style={{ color: palette.foreground }}
                      className="flex-1 py-2.5 text-[15px]"
                    />
                    {!readOnly && notesInput.length > 0 ? (
                      <Pressable onPress={() => setNotesInput('')} className="p-1">
                        <X size={16} color={palette.mutedForeground} />
                      </Pressable>
                    ) : null}
                  </View>

                  {suggestion && !readOnly ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setCategoryId(suggestion.categoryId);
                        setCategoryTouched(true);
                      }}
                      className="flex-row items-center gap-2 rounded-xl border border-primary-soft-border bg-primary-soft px-3 py-2 active:opacity-80"
                    >
                      <Sparkles size={14} color={palette.primary} />
                      <Text variant="caption" className="flex-1 font-medium text-foreground">
                        {`Suggested: ${suggestion.categoryName} (${suggestion.merchantName})`}
                      </Text>
                      <CheckCircle2 size={15} color={palette.success} />
                    </Pressable>
                  ) : null}
                </View>

                <View className="gap-1.5">
                  <Text variant="caption" className="font-medium">
                    Transaction Type
                  </Text>
                  <SegmentedControl<ExpenseType>
                    accessibilityLabel="Transaction type"
                    value={type}
                    disabled={readOnly}
                    onChange={(nextType) => {
                      setType(nextType);
                      const nextKind =
                        nextType === 'income' || nextType === 'refund' ? 'income' : 'expense';
                      const currentCat = categories.find((c) => c.id === effectiveCategoryId);
                      if (nextType === 'transfer') {
                        setCategoryId('cat_transfer');
                        setCategoryTouched(true);
                      } else if (nextType === 'refund') {
                        setCategoryId('cat_refund');
                        setCategoryTouched(true);
                      } else if (currentCat && currentCat.kind !== nextKind) {
                        const fallback = activeCategories.find((c) => c.kind === nextKind);
                        if (fallback) {
                          setCategoryId(fallback.id);
                          setCategoryTouched(false);
                        }
                      }
                    }}
                    options={[
                      { value: 'expense', label: 'Expense' },
                      { value: 'income', label: 'Income' },
                      { value: 'transfer', label: 'Transfer' },
                      { value: 'refund', label: 'Refund' },
                    ]}
                  />
                </View>

                <Separator />

                <ListRow
                  icon={
                    selectedCategory ? (
                      <CategoryBadge
                        icon={selectedCategory.icon}
                        colorToken={selectedCategory.colorToken}
                        size="sm"
                      />
                    ) : undefined
                  }
                  title={selectedCategory?.name ?? 'Select Category'}
                  subtitle="Category *"
                  showChevron={!readOnly}
                  onPress={!readOnly ? () => setShowCategoryPicker(true) : undefined}
                />

                <Separator />

                <ListRow
                  icon={<Calendar size={17} color={palette.primary} />}
                  iconContainer
                  title={
                    transactionDate === todayIso
                      ? `${formatDisplayDate(transactionDate)} (Today)`
                      : formatDisplayDate(transactionDate)
                  }
                  subtitle="Date *"
                  showChevron={!readOnly}
                  onPress={!readOnly ? () => setShowDatePicker(true) : undefined}
                />

                <Separator />

                <ListRow
                  icon={<CreditCard size={17} color={palette.primary} />}
                  iconContainer
                  title={
                    selectedSource?.lastFourDigits
                      ? `${selectedSource.friendlyName} ••${selectedSource.lastFourDigits}`
                      : cardLastFour
                        ? `${selectedSource?.friendlyName ?? 'Other'} ••${cardLastFour}`
                        : (selectedSource?.friendlyName ?? 'Other')
                  }
                  subtitle="Payment Source (optional)"
                  showChevron={!readOnly}
                  onPress={!readOnly ? () => setShowSourcePicker(true) : undefined}
                />
              </Card>

              {canOfferRememberAlias && selectedCategory ? (
                <Card className="px-3.5 py-2">
                  <ListRow
                    title={`Remember "${trimmedNote}"`}
                    subtitle={`Auto-select ${selectedCategory.name} next time`}
                    rightSlot={
                      <Toggle
                        accessibilityLabel={`Remember ${trimmedNote} alias`}
                        value={rememberAlias}
                        onValueChange={setRememberAlias}
                      />
                    }
                  />
                </Card>
              ) : null}

              {!readOnly ? (
                <Button
                  label={
                    isSaving
                      ? 'Saving...'
                      : isEditing
                        ? 'Update Transaction'
                        : 'Save Expense'
                  }
                  disabled={isSaving}
                  onPress={() => void handleSaveManual()}
                />
              ) : null}
            </>
          ) : mode === 'paste' ? (
            <SectionCard
              title="Paste Bank SMS"
              infoTip="Paste any Indian bank debit, credit, UPI, or card SMS. Parsing runs 100% locally on your phone; raw SMS is never uploaded."
              icon={<MessageSquareText size={16} color={palette.primary} />}
            >
              <TextInput
                value={pastedSms}
                onChangeText={(text) => {
                  setPastedSms(text);
                  setPasteDuplicateWarning(null);
                }}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                placeholder="Paste bank transaction SMS here (e.g., Rs. 2,499 spent on HDFC Credit Card ending 4521 at AMAZON on 06-Dec-2026)"
                placeholderTextColor={palette.mutedForeground}
                style={{ color: palette.foreground }}
                className="min-h-[110px] rounded-xl border border-input bg-muted p-3 text-[14px]"
              />

              {pasteDuplicateWarning ? (
                <ErrorBanner
                  message={pasteDuplicateWarning}
                  onRetry={() => setPasteDuplicateWarning(null)}
                  retryLabel="Dismiss"
                />
              ) : null}

              {pastedSms.trim().length >= 10 && !pastedPreview ? (
                <Text variant="caption" className="text-warning">
                  Could not extract a financial transaction from this message (OTPs and promotional
                  messages are automatically ignored).
                </Text>
              ) : null}

              {pastedPreview ? (
                <Card className="gap-2.5 bg-muted/40">
                  <View className="flex-row items-center justify-between">
                    <Text variant="title" tabular>
                      {formatPaise(pastedPreview.amountPaise, { compact: true })}
                    </Text>
                    <Badge
                      label={pastedPreview.type.toUpperCase()}
                      variant={pastedPreview.type === 'income' ? 'success' : 'primary'}
                    />
                  </View>

                  <Separator />

                  <View className="gap-1">
                    <Text variant="caption">
                      Merchant:{' '}
                      <Text variant="caption" className="font-semibold text-foreground">
                        {pastedPreview.merchant ?? 'Unspecified'}
                      </Text>
                    </Text>
                    <Text variant="caption">
                      Suggested Category:{' '}
                      <Text variant="caption" className="font-semibold text-foreground">
                        {pastedPreview.suggestedCategoryName ?? 'Select in Edit'}
                      </Text>
                    </Text>
                    <Text variant="caption">
                      Payment Source:{' '}
                      <Text variant="caption" className="font-semibold text-foreground">
                        {pastedPreview.cardLastFour &&
                        !pastedPreview.paymentSourceName.includes(pastedPreview.cardLastFour)
                          ? `${pastedPreview.paymentSourceName} (••${pastedPreview.cardLastFour})`
                          : pastedPreview.paymentSourceName}
                      </Text>
                    </Text>
                    <Text variant="caption">
                      Date:{' '}
                      <Text variant="caption" className="font-semibold text-foreground">
                        {formatDisplayDate(pastedPreview.transactionDate)}
                      </Text>
                    </Text>
                  </View>

                  <View className="flex-row gap-2 pt-1">
                    <View className="flex-1">
                      <Button
                        label="Edit Details"
                        variant="secondary"
                        leftIcon={<Pencil size={15} color={palette.secondaryForeground} />}
                        onPress={() => void handleLoadParsedIntoManual(pastedPreview, 'sms_paste')}
                      />
                    </View>
                    <View className="flex-1">
                      <Button
                        label={createMutation.isPending ? 'Saving...' : 'Save Expense'}
                        disabled={createMutation.isPending}
                        leftIcon={<Check size={15} color={palette.primaryForeground} />}
                        onPress={() => void handleSavePastedDirect()}
                      />
                    </View>
                  </View>
                </Card>
              ) : null}
            </SectionCard>
          ) : (
            <SectionCard
              title="Detected Bank SMS"
              infoTip="Bank SMS messages are parsed strictly on your phone. Pending drafts stay local until you tap Approve & Save."
              icon={<MessageSquareText size={16} color={palette.primary} />}
              count={smsQueue.pendingCount}
            >
              <Button
                label={smsQueue.isScanning ? 'Scanning SMS...' : 'Scan Inbox Now'}
                variant="secondary"
                disabled={smsQueue.isScanning}
                leftIcon={<RefreshCw size={15} color={palette.secondaryForeground} />}
                onPress={() => void handleScanSmsClick()}
              />

              {smsInfoBanner ? (
                <Text variant="caption" className="font-medium text-primary">
                  {smsInfoBanner}
                </Text>
              ) : null}

              {smsQueue.pendingDrafts.length === 0 ? (
                <EmptyState
                  icon={<MessageSquareText size={22} color={palette.primary} />}
                  title="No pending SMS drafts"
                  description="Tap Scan Inbox Now to detect recent bank debit/credit SMS, or use Paste SMS."
                />
              ) : (
                <View className="gap-3 pt-1">
                  {smsQueue.pendingDrafts.map((draft) => {
                    const cat = categories.find((c) => c.id === draft.suggestedCategoryId);
                    return (
                      <Card key={draft.messageHash} className="gap-2.5 bg-muted/40">
                        <View className="flex-row items-center justify-between gap-2">
                          <View className="flex-1">
                            <Text variant="body" className="font-semibold">
                              {draft.parsedMerchant ?? draft.sender}
                            </Text>
                            <Text variant="caption">
                              {`${draft.sender} · ${formatDisplayDate(draft.parsedDate)}`}
                            </Text>
                          </View>
                          <Text variant="heading" tabular className="font-bold">
                            {formatPaise(draft.parsedAmountPaise, { compact: true })}
                          </Text>
                        </View>

                        <View className="flex-row flex-wrap gap-1.5">
                          <Badge
                            label={cat?.name ?? 'Uncategorized'}
                            variant={cat ? 'primary' : 'warning'}
                          />
                          <Badge
                            label={
                              draft.parsedLastFour &&
                              !draft.matchedPaymentSourceName.includes(draft.parsedLastFour)
                                ? `${draft.matchedPaymentSourceName} ••${draft.parsedLastFour}`
                                : draft.matchedPaymentSourceName
                            }
                            variant="default"
                          />
                        </View>

                        <View className="flex-row gap-2">
                          <View className="flex-1">
                            <Button
                              label="Approve"
                              disabled={createMutation.isPending}
                              leftIcon={<Check size={14} color={palette.primaryForeground} />}
                              onPress={() => void handleApproveDraft(draft)}
                            />
                          </View>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Edit draft"
                            onPress={() => handleEditDraft(draft)}
                            className="h-12 items-center justify-center rounded-xl border border-border bg-card px-3.5 active:opacity-80"
                          >
                            <Pencil size={16} color={palette.foreground} />
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Dismiss draft"
                            onPress={() => void smsQueue.dismissDraft(draft.messageHash)}
                            className="h-12 items-center justify-center rounded-xl border border-border bg-card px-3.5 active:opacity-80"
                          >
                            <X size={16} color={palette.destructive} />
                          </Pressable>
                        </View>
                      </Card>
                    );
                  })}
                </View>
              )}
            </SectionCard>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {showDatePicker ? (
        <DateTimePicker
          value={parseIsoDateToLocal(transactionDate)}
          mode="date"
          display="default"
          onChange={handleDateChange}
        />
      ) : null}

      <Modal
        visible={showCategoryPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCategoryPicker(false)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <View className="max-h-[75%] gap-3 rounded-t-3xl border-t border-border bg-card px-4 pb-6 pt-4">
            <View className="flex-row items-center justify-between">
              <Text variant="heading">Select Category</Text>
              <Pressable onPress={() => setShowCategoryPicker(false)} className="p-2">
                <X size={20} color={palette.mutedForeground} />
              </Pressable>
            </View>
            <ScrollView>
              {categoriesForType.map((cat, idx) => (
                <React.Fragment key={cat.id}>
                  {idx > 0 ? <Separator /> : null}
                  <ListRow
                    icon={
                      <CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />
                    }
                    title={cat.name}
                    rightSlot={
                      cat.id === effectiveCategoryId ? (
                        <Check size={17} color={palette.primary} />
                      ) : undefined
                    }
                    onPress={() => {
                      setCategoryId(cat.id);
                      setCategoryTouched(true);
                      setShowCategoryPicker(false);
                    }}
                  />
                </React.Fragment>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showSourcePicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSourcePicker(false)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <View className="max-h-[70%] gap-3 rounded-t-3xl border-t border-border bg-card px-4 pb-6 pt-4">
            <View className="flex-row items-center justify-between">
              <Text variant="heading">Payment Source</Text>
              <Pressable onPress={() => setShowSourcePicker(false)} className="p-2">
                <X size={20} color={palette.mutedForeground} />
              </Pressable>
            </View>
            <ScrollView>
              {activeSources.map((src, idx) => (
                <React.Fragment key={src.id}>
                  {idx > 0 ? <Separator /> : null}
                  <ListRow
                    icon={<CreditCard size={16} color={palette.primary} />}
                    iconContainer
                    title={
                      src.lastFourDigits
                        ? `${src.friendlyName} ••${src.lastFourDigits}`
                        : src.friendlyName
                    }
                    subtitle={src.institutionName ?? src.sourceType.replace('_', ' ')}
                    rightSlot={
                      src.id === paymentSourceId ? (
                        <Check size={17} color={palette.primary} />
                      ) : (
                        <ChevronRight size={16} color={palette.mutedForeground} />
                      )
                    }
                    onPress={() => {
                      setPaymentSourceId(src.id);
                      setCardLastFour(src.lastFourDigits);
                      setShowSourcePicker(false);
                    }}
                  />
                </React.Fragment>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showSmsDisclosure}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSmsDisclosure(false)}
      >
        <View className="flex-1 items-center justify-center bg-black/60 px-5">
          <Card className="w-full max-w-md gap-3">
            <View className="flex-row items-center gap-2.5">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary-soft">
                <ShieldCheck size={20} color={palette.primary} />
              </View>
              <Text variant="heading" className="flex-1">
                On-Device SMS Privacy
              </Text>
            </View>
            <Text variant="caption" className="leading-5">
              Personal Tracker reads recent bank transaction SMS strictly on your phone to draft
              entries for your approval. Raw SMS messages and OTPs are never uploaded to Firebase
              or shared with family members—only transactions you explicitly approve are saved.
            </Text>
            <View className="flex-row gap-2 pt-1">
              <View className="flex-1">
                <Button
                  label="Not Now"
                  variant="secondary"
                  onPress={() => setShowSmsDisclosure(false)}
                />
              </View>
              <View className="flex-1">
                <Button label="Allow SMS Read" onPress={() => void handleConfirmSmsDisclosure()} />
              </View>
            </View>
          </Card>
        </View>
      </Modal>

      <ConfirmDialog
        visible={confirmDelete}
        title="Delete transaction?"
        description="This removes the transaction from your totals and transaction list."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (existing) {
            void removeMutation.mutateAsync(existing.id).then(() => {
              setConfirmDelete(false);
              router.back();
            });
          }
        }}
      />
    </SafeAreaView>
  );
}
