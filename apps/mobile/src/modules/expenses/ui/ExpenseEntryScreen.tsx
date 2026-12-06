import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  CreditCard,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react-native';
import React, { useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ConfirmDialog, ErrorBanner } from '@/components/feedback';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  TabBar,
  TabContent,
  Text,
  Toggle,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise, generateId, rupeesToPaise } from '@/core/utils';

import {
  type EntryMethod,
  EXPENSE_SCHEMA_VERSION,
  EXPENSE_TYPES,
  type Expense,
  type ExpenseType,
  formatLocalDateIso,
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

type EntryTabMode = 'manual' | 'paste';
const ENTRY_TAB_ORDER: readonly EntryTabMode[] = ['manual', 'paste'];

interface DraftPrefill {
  draftHash: string;
  amount: string;
  type: ExpenseType;
  merchant: string;
  categoryId: string | null;
  date: string;
  paymentSourceId: string;
  cardLastFour: string | null;
}

function firstParam(raw: string | string[] | undefined): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}

function parseIsoDateToLocal(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (y && m && d) {
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  return new Date();
}

function parseExpenseType(raw: string | undefined): ExpenseType {
  if (raw && (EXPENSE_TYPES as readonly string[]).includes(raw)) {
    return raw as ExpenseType;
  }
  return 'expense';
}

export function ExpenseEntryScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    mode?: string;
    draftHash?: string;
    prefillAmount?: string;
    prefillType?: string;
    prefillMerchant?: string;
    prefillCategoryId?: string;
    prefillDate?: string;
    prefillSourceId?: string;
    prefillLastFour?: string;
  }>();

  const expenseId = firstParam(params.id);
  const initialMode: EntryTabMode = firstParam(params.mode) === 'paste' ? 'paste' : 'manual';
  const draftHash = firstParam(params.draftHash);

  const prefill: DraftPrefill | null = draftHash
    ? {
        draftHash,
        amount: firstParam(params.prefillAmount) ?? '',
        type: parseExpenseType(firstParam(params.prefillType)),
        merchant: firstParam(params.prefillMerchant) ?? '',
        categoryId: firstParam(params.prefillCategoryId) ?? null,
        date: firstParam(params.prefillDate) ?? formatLocalDateIso(new Date()),
        paymentSourceId: firstParam(params.prefillSourceId) ?? 'src_other',
        cardLastFour: firstParam(params.prefillLastFour) ?? null,
      }
    : null;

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
      key={existingQuery.data?.id ?? prefill?.draftHash ?? `new-${initialMode}`}
      existing={existingQuery.data ?? null}
      prefill={prefill}
      initialMode={initialMode}
    />
  );
}

interface ExpenseEntryFormProps {
  existing: Expense | null;
  prefill: DraftPrefill | null;
  initialMode: EntryTabMode;
}

function ExpenseEntryForm({ existing, prefill, initialMode }: ExpenseEntryFormProps) {
  const router = useRouter();
  const { palette } = useTheme();
  const { userUid, canWrite } = useExpenseSpace();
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
  const amountInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [mode, setMode] = useState<EntryTabMode>(
    isEditing || prefill ? 'manual' : initialMode,
  );
  const [amountInput, setAmountInput] = useState(
    existing ? String(existing.amountPaise / 100) : (prefill?.amount ?? ''),
  );
  const [type, setType] = useState<ExpenseType>(
    existing?.type ?? prefill?.type ?? 'expense',
  );
  const [notesInput, setNotesInput] = useState(
    existing?.merchant ?? existing?.notes ?? prefill?.merchant ?? '',
  );
  const [categoryId, setCategoryId] = useState<string>(
    existing?.categoryId ?? prefill?.categoryId ?? 'cat_groceries',
  );
  const [categoryTouched, setCategoryTouched] = useState(
    Boolean(existing || prefill?.categoryId),
  );
  const [transactionDate, setTransactionDate] = useState<string>(
    existing?.transactionDate ?? prefill?.date ?? todayIso,
  );
  const [paymentSourceId, setPaymentSourceId] = useState<string>(
    existing?.paymentSourceId ?? prefill?.paymentSourceId ?? 'src_other',
  );
  const [cardLastFour, setCardLastFour] = useState<string | null>(
    existing?.cardLastFour ?? prefill?.cardLastFour ?? null,
  );
  const [entryMethod, setEntryMethod] = useState<EntryMethod>(
    existing?.entryMethod ?? (prefill ? 'sms_auto' : 'manual'),
  );
  const [smsMessageHash, setSmsMessageHash] = useState<string | null>(
    existing?.smsMessageHash ?? prefill?.draftHash ?? null,
  );
  const [pendingDraftHash, setPendingDraftHash] = useState<string | null>(
    prefill?.draftHash ?? null,
  );
  const [rememberAlias, setRememberAlias] = useState(false);

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [pastedSms, setPastedSms] = useState('');
  const [pasteDuplicateWarning, setPasteDuplicateWarning] = useState<string | null>(null);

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
  const aliasCandidate = trimmedNote.slice(0, 50);
  const aliasCandidateKey = normalizeAliasKey(aliasCandidate);
  const existingMatchingAlias = useMemo(
    () => aliases.find((a) => a.normalizedAlias === aliasCandidateKey) ?? null,
    [aliasCandidateKey, aliases],
  );
  const canOfferRememberAlias =
    !readOnly && aliasCandidateKey.length >= 2 && Boolean(selectedCategory);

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

    Keyboard.dismiss();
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
        await upsertAliasMutation
          .mutateAsync({
            id: existingMatchingAlias?.id ?? aliasCandidateKey,
            alias: aliasCandidate,
            normalizedAlias: aliasCandidateKey,
            merchantName: trimmedNote.slice(0, 60),
            categoryId: selectedCategory.id,
            usageCount: (existingMatchingAlias?.usageCount ?? 0) + 1,
            createdByUid: existingMatchingAlias?.createdByUid ?? userUid,
            createdAt: existingMatchingAlias?.createdAt ?? nowIso,
            updatedAt: nowIso,
            deletedAt: null,
            schemaVersion: EXPENSE_SCHEMA_VERSION,
          })
          .catch(() => undefined);
      }

      router.back();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save transaction.');
    }
  };

  const handleLoadParsedIntoManual = async (parsed: NonNullable<typeof pastedPreview>) => {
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
    setEntryMethod('sms_paste');
    setSmsMessageHash(hash);
    setPendingDraftHash(null);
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
          pastedPreview.type === 'income'
            ? c.id === 'cat_other_income'
            : c.id === 'cat_other_expense',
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

  const isSaving =
    createMutation.isPending || updateMutation.isPending || removeMutation.isPending;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScreenHeader
          title={
            isEditing
              ? readOnly
                ? 'Transaction Details'
                : 'Edit Transaction'
              : prefill
                ? 'Review & Save Expense'
                : 'Add Expense'
          }
          subtitle={isEditing ? formatDisplayDate(transactionDate) : undefined}
          onBack={() => router.back()}
          backLabel="Back"
          bordered={isEditing || Boolean(prefill) || readOnly}
          rightSlot={
            isEditing && !readOnly ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete transaction"
                onPress={() => setConfirmDelete(true)}
                className="rounded-xl px-2.5 py-1.5 active:opacity-75"
              >
                <Text variant="body" className="font-semibold text-destructive">
                  Delete
                </Text>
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
                  {isSaving ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            ) : undefined
          }
        />

        {!isEditing && !prefill && !readOnly ? (
          <TabBar<EntryTabMode>
            accessibilityLabel="Entry method tabs"
            value={mode}
            onChange={(next) => {
              setMode(next);
              setFormError(null);
            }}
            options={[
              { value: 'manual', label: 'Manual', Icon: Pencil },
              { value: 'paste', label: 'Paste SMS', Icon: ClipboardPaste },
            ]}
          />
        ) : null}

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-3 px-4 pb-10 pt-3"
        >
          {formError ? (
            <ErrorBanner
              message={formError}
              onRetry={() => setFormError(null)}
              retryLabel="Dismiss"
            />
          ) : null}

          <TabContent activeIndex={ENTRY_TAB_ORDER.indexOf(mode)} className="gap-3">
            {mode === 'manual' ? (
              <>
                <Card className="gap-2.5">
                  <View className="gap-1">
                    <Text variant="caption" className="text-center font-medium">
                      Amount *
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Enter amount"
                      disabled={readOnly}
                      onPress={() => amountInputRef.current?.focus()}
                      className="h-[52px] flex-row items-center justify-center rounded-xl border border-input bg-muted px-3.5"
                    >
                      <Text variant="title" className="mr-1.5 text-muted-foreground">
                        ₹
                      </Text>
                      <TextInput
                        ref={amountInputRef}
                        value={amountInput}
                        onChangeText={setAmountInput}
                        editable={!readOnly}
                        placeholder="0.00"
                        placeholderTextColor={palette.mutedForeground}
                        keyboardType="decimal-pad"
                        style={{ color: palette.foreground, textAlign: 'center' }}
                        className="min-w-[68px] text-[24px] font-bold"
                      />
                    </Pressable>
                  </View>

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Notes / Merchant (optional)
                    </Text>
                    <View className="min-h-[44px] flex-row items-center rounded-xl border border-input bg-muted px-3">
                      <TextInput
                        value={notesInput}
                        onChangeText={setNotesInput}
                        editable={!readOnly}
                        placeholder="e.g., BB, Swiggy, Amazon, EMI..."
                        placeholderTextColor={palette.mutedForeground}
                        style={{ color: palette.foreground }}
                        className="flex-1 py-2 text-[15px]"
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

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Transaction Type
                    </Text>
                    <SegmentedControl<ExpenseType>
                      accessibilityLabel="Transaction type"
                      variant="tiles"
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
                        {
                          value: 'expense',
                          label: 'Expense',
                          renderIcon: (selected) => (
                            <ArrowUpRight
                              size={16}
                              color={selected ? palette.primary : palette.mutedForeground}
                            />
                          ),
                        },
                        {
                          value: 'income',
                          label: 'Income',
                          renderIcon: (selected) => (
                            <ArrowDownLeft
                              size={16}
                              color={selected ? palette.primary : palette.mutedForeground}
                            />
                          ),
                        },
                        {
                          value: 'transfer',
                          label: 'Transfer',
                          renderIcon: (selected) => (
                            <ArrowLeftRight
                              size={16}
                              color={selected ? palette.primary : palette.mutedForeground}
                            />
                          ),
                        },
                        {
                          value: 'refund',
                          label: 'Refund',
                          renderIcon: (selected) => (
                            <RotateCcw
                              size={16}
                              color={selected ? palette.primary : palette.mutedForeground}
                            />
                          ),
                        },
                      ]}
                    />
                  </View>

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Category *
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Select category"
                      disabled={readOnly}
                      onPress={() => setShowCategoryPicker(true)}
                      className="min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                    >
                      {selectedCategory ? (
                        <CategoryBadge
                          icon={selectedCategory.icon}
                          colorToken={selectedCategory.colorToken}
                          size="sm"
                        />
                      ) : null}
                      <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                        {selectedCategory?.name ?? 'Select Category'}
                      </Text>
                      {!readOnly ? (
                        <ChevronRight size={17} color={palette.mutedForeground} />
                      ) : null}
                    </Pressable>
                  </View>

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Date *
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Select transaction date"
                      disabled={readOnly}
                      onPress={() => setShowDatePicker(true)}
                      className="min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                    >
                      <Calendar size={17} color={palette.primary} />
                      <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                        {transactionDate === todayIso
                          ? `${formatDisplayDate(transactionDate)} (Today)`
                          : formatDisplayDate(transactionDate)}
                      </Text>
                      {!readOnly ? (
                        <ChevronRight size={17} color={palette.mutedForeground} />
                      ) : null}
                    </Pressable>
                  </View>

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Payment Source (optional)
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Select payment source"
                      disabled={readOnly}
                      onPress={() => setShowSourcePicker(true)}
                      className="min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                    >
                      <CreditCard size={17} color={palette.primary} />
                      <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                        {selectedSource?.lastFourDigits
                          ? `${selectedSource.friendlyName} ••${selectedSource.lastFourDigits}`
                          : cardLastFour
                            ? `${selectedSource?.friendlyName ?? 'Other'} ••${cardLastFour}`
                            : (selectedSource?.friendlyName ?? 'Other')}
                      </Text>
                      {!readOnly ? (
                        <ChevronRight size={17} color={palette.mutedForeground} />
                      ) : null}
                    </Pressable>
                  </View>

                  {!readOnly && selectedCategory ? (
                    <>
                      <Separator />
                      <ListRow
                        icon={<Sparkles size={17} color={palette.primary} />}
                        iconContainer
                        title={
                          canOfferRememberAlias
                            ? existingMatchingAlias
                              ? `Update alias "${aliasCandidate}"`
                              : `Remember "${aliasCandidate}"`
                            : 'Remember as alias'
                        }
                        subtitle={
                          canOfferRememberAlias
                            ? `Auto-map to ${selectedCategory.name} for future entries & SMS`
                            : `Enter notes / merchant above to auto-map to ${selectedCategory.name}`
                        }
                        rightSlot={
                          <Toggle
                            accessibilityLabel="Remember merchant alias"
                            value={canOfferRememberAlias ? rememberAlias : false}
                            disabled={!canOfferRememberAlias}
                            onValueChange={setRememberAlias}
                          />
                        }
                      />
                    </>
                  ) : null}
                </Card>

                {!readOnly ? (
                  <Button
                    label={
                      isSaving
                        ? 'Saving...'
                        : isEditing
                          ? 'Update Transaction'
                          : prefill
                            ? 'Save & Approve'
                            : 'Save Expense'
                    }
                    loading={isSaving}
                    onPress={() => void handleSaveManual()}
                  />
                ) : null}
              </>
            ) : (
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
                    Could not extract a financial transaction from this message (OTPs and
                    promotional messages are automatically ignored).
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
                          onPress={() => void handleLoadParsedIntoManual(pastedPreview)}
                        />
                      </View>
                      <View className="flex-1">
                        <Button
                          label={createMutation.isPending ? 'Saving...' : 'Save Expense'}
                          loading={createMutation.isPending}
                          leftIcon={<Check size={15} color={palette.primaryForeground} />}
                          onPress={() => void handleSavePastedDirect()}
                        />
                      </View>
                    </View>
                  </Card>
                ) : null}
              </SectionCard>
            )}
          </TabContent>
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

      <BottomSheet
        visible={showCategoryPicker}
        onClose={() => setShowCategoryPicker(false)}
        title="Select Category"
      >
        {categoriesForType.map((cat, idx) => (
          <React.Fragment key={cat.id}>
            {idx > 0 ? <Separator /> : null}
            <ListRow
              icon={<CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />}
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
      </BottomSheet>

      <BottomSheet
        visible={showSourcePicker}
        onClose={() => setShowSourcePicker(false)}
        title="Payment Source"
      >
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
      </BottomSheet>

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
