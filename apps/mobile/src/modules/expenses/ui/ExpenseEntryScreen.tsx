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
  Clock,
  Copy,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  BottomSheet,
  Button,
  Card,
  InfoTip,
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
import {
  copyTextToClipboard,
  formatDisplayDate,
  formatDisplayTime,
  formatPaise,
  generateId,
  rupeesToPaise,
} from '@/core/utils';

import {
  buildTransaction,
  categoryKindForExpenseType,
  type EntryMethod,
  EXPENSE_SCHEMA_VERSION,
  EXPENSE_TYPES,
  type Expense,
  type ExpenseType,
  formatLocalDateIso,
  isOneTimeCategory,
  normalizeAliasKey,
  type ParsedSmsTransaction,
  parseFinancialSms,
  recognizeMerchantAndCategory,
  resolveExpenseTypeForCategory,
  type TransferDirection,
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

import { BankBadge } from './BankBadge';
import { CategoryPickerSheet } from './CategoryPickerSheet';
import { CategoryBadge } from './categoryVisuals';
import { PaymentSourcePickerSheet } from './PaymentSourcePickerSheet';
import { SmsDraftReviewRow } from './SmsDraftReviewRow';

type EntryTabMode = 'manual' | 'paste';
const ENTRY_TAB_ORDER: readonly EntryTabMode[] = ['manual', 'paste'];

interface DraftPrefill {
  draftHash: string;
  amount: string;
  type: ExpenseType;
  merchant: string;
  rawCounterparty: string | null;
  categoryId: string | null;
  date: string;
  receivedAt: string | null;
  transferDirection: TransferDirection | null;
  paymentSourceId: string;
  cardLastFour: string | null;
  sourceSms: string;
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
    prefillRawCounterparty?: string;
    prefillCategoryId?: string;
    prefillDate?: string;
    prefillReceivedAt?: string;
    prefillTransferDirection?: string;
    prefillSourceId?: string;
    prefillLastFour?: string;
    prefillSourceSms?: string;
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
        rawCounterparty: firstParam(params.prefillRawCounterparty) ?? null,
        categoryId: firstParam(params.prefillCategoryId) ?? null,
        date: firstParam(params.prefillDate) ?? formatLocalDateIso(new Date()),
        receivedAt: firstParam(params.prefillReceivedAt) ?? null,
        transferDirection:
          firstParam(params.prefillTransferDirection) === 'in'
            ? 'in'
            : firstParam(params.prefillTransferDirection) === 'out'
              ? 'out'
              : null,
        paymentSourceId: firstParam(params.prefillSourceId) ?? 'src_other',
        cardLastFour: firstParam(params.prefillLastFour) ?? null,
        sourceSms: firstParam(params.prefillSourceSms) ?? '',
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
  const [transferDirection, setTransferDirection] = useState<TransferDirection>(
    (existing?.type === 'transfer' ? existing.transferDirection : null) ??
      prefill?.transferDirection ??
      'out',
  );
  const [notesInput, setNotesInput] = useState(
    existing?.merchant ?? existing?.notes ?? prefill?.merchant ?? '',
  );
  const [descriptionInput, setDescriptionInput] = useState(existing?.description ?? '');
  const [categoryId, setCategoryId] = useState<string>(
    existing?.categoryId ?? prefill?.categoryId ?? 'cat_groceries',
  );
  const [subcategoryInput, setSubcategoryInput] = useState<string>(existing?.subcategory ?? '');
  const [categoryTouched, setCategoryTouched] = useState(
    Boolean(existing || prefill?.categoryId),
  );
  const [transactionDate, setTransactionDate] = useState<string>(
    existing?.transactionDate ?? prefill?.date ?? todayIso,
  );
  const [transactionAt, setTransactionAt] = useState<string>(
    () =>
      existing?.transactionAt ??
      existing?.createdAt ??
      prefill?.receivedAt ??
      combineLocalDateAndTimeIso(existing?.transactionDate ?? prefill?.date ?? todayIso),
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
  const [sourceSmsInput, setSourceSmsInput] = useState<string>(
    existing?.sourceSms ?? prefill?.sourceSms ?? '',
  );
  const [pendingDraftHash, setPendingDraftHash] = useState<string | null>(
    prefill?.draftHash ?? null,
  );
  const [rememberAlias, setRememberAlias] = useState(false);

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showSubcategoryPicker, setShowSubcategoryPicker] = useState(false);
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'manual' | 'paste'>('manual');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedSourceSms, setCopiedSourceSms] = useState(false);
  const copyFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) {
        clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  const handleCopySourceSms = async () => {
    const text = sourceSmsInput.trim();
    if (!text) {
      return;
    }
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      return;
    }
    setCopiedSourceSms(true);
    if (copyFeedbackTimerRef.current) {
      clearTimeout(copyFeedbackTimerRef.current);
    }
    copyFeedbackTimerRef.current = setTimeout(() => {
      setCopiedSourceSms(false);
      copyFeedbackTimerRef.current = null;
    }, 1800);
  };

  const [pastedSms, setPastedSms] = useState('');
  const [parsedPaste, setParsedPaste] = useState<ParsedSmsTransaction | null>(null);
  const [parsedPasteHash, setParsedPasteHash] = useState<string | null>(null);
  const [pasteRawCounterparty, setPasteRawCounterparty] = useState<string | null>(null);
  const [pasteParseError, setPasteParseError] = useState<string | null>(null);
  const [pasteDuplicateWarning, setPasteDuplicateWarning] = useState<string | null>(null);
  const [isParsingSms, setIsParsingSms] = useState(false);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories],
  );
  const categoriesForType = useMemo(() => {
    const targetKind = categoryKindForExpenseType(type);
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

  const suggestionMatchesType =
    Boolean(suggestion) && categoriesForType.some((c) => c.id === suggestion?.categoryId);
  const effectiveCategoryId =
    !categoryTouched && suggestion && suggestionMatchesType ? suggestion.categoryId : categoryId;
  const selectedCategory =
    categories.find((c) => c.id === effectiveCategoryId) ?? categoriesForType[0] ?? categories[0];
  const availableSubcategories = useMemo(
    () => selectedCategory?.subcategories ?? [],
    [selectedCategory],
  );
  const subcategoryOptions = useMemo(() => {
    if (!subcategoryInput || availableSubcategories.includes(subcategoryInput)) {
      return availableSubcategories;
    }
    return [subcategoryInput, ...availableSubcategories];
  }, [availableSubcategories, subcategoryInput]);
  const selectedSource =
    paymentSources.find((s) => s.id === paymentSourceId) ??
    paymentSources.find((s) => s.id === 'src_other') ??
    paymentSources[0];

  const trimmedNote = notesInput.trim();
  const rawSmsAliasSource = (prefill?.rawCounterparty ?? pasteRawCounterparty)?.trim() || null;
  // When approving an SMS draft or pasted SMS, learn the raw SMS counterparty → user's clean note & category
  // so future SMS with that raw counterparty auto-fill Notes & Category for 1-swipe approval.
  const aliasCandidate = (rawSmsAliasSource ?? trimmedNote).slice(0, 50);
  const aliasMerchantTarget = (trimmedNote || rawSmsAliasSource || '').slice(0, 60);
  const aliasCandidateKey = normalizeAliasKey(aliasCandidate);
  const existingMatchingAlias = useMemo(
    () => aliases.find((a) => a.normalizedAlias === aliasCandidateKey) ?? null,
    [aliasCandidateKey, aliases],
  );
  const canOfferRememberAlias =
    !readOnly &&
    aliasCandidateKey.length >= 2 &&
    aliasMerchantTarget.length >= 2 &&
    Boolean(selectedCategory);

  const handleParsePastedSms = async () => {
    Keyboard.dismiss();
    setFormError(null);
    setPasteParseError(null);
    setPasteDuplicateWarning(null);
    setParsedPaste(null);
    setParsedPasteHash(null);

    const trimmed = pastedSms.trim();
    if (trimmed.length < 10) {
      setPasteParseError('Paste a full bank transaction SMS to parse.');
      return;
    }

    const parsed = parseFinancialSms({
      body: trimmed,
      paymentSources: activeSources,
      aliases,
      categories: activeCategories,
    });
    if (!parsed) {
      setPasteParseError(
        'Could not extract a financial transaction from this message (OTPs and promotional messages are automatically ignored).',
      );
      return;
    }

    setIsParsingSms(true);
    try {
      const { hash, duplicate } = await smsQueue.computeSmsHashAndCheckDuplicate(
        parsed.normalizedSms,
      );
      if (duplicate) {
        setPasteDuplicateWarning(
          `Already recorded on ${formatDisplayDate(duplicate.transactionDate)} (${formatPaise(duplicate.amountPaise, { compact: true, spaced: true })}). Swipe right to save anyway, or tap to edit.`,
        );
      }
      setParsedPaste(parsed);
      setParsedPasteHash(hash);
    } finally {
      setIsParsingSms(false);
    }
  };

  const handleDateChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }
    if (event.type === 'set' && selected) {
      const nextDateIso = formatLocalDateIso(selected);
      setTransactionDate(nextDateIso);
      setTransactionAt((prev) => combineLocalDateAndTimeIso(nextDateIso, prev));
    }
  };

  const handleTimeChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setShowTimePicker(false);
    }
    if (event.type === 'set' && selected) {
      setTransactionAt(combineLocalDateAndTimeIso(transactionDate, selected.toISOString()));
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
    const trimmedDescription = descriptionInput.trim();
    const trimmedSubcategory = subcategoryInput.trim();

    const payload: Expense = buildTransaction({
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
      subcategory: trimmedSubcategory.length > 0 ? trimmedSubcategory.slice(0, 40) : null,
      merchant: resolvedMerchant,
      notes: trimmedNote.length > 0 ? trimmedNote.slice(0, 240) : null,
      description: trimmedDescription.length > 0 ? trimmedDescription.slice(0, 240) : null,
      transactionDate,
      transactionAt,
      transferDirection: type === 'transfer' ? transferDirection : null,
      advanceDirection: existing?.type === 'advance' ? existing.advanceDirection : undefined,
      receivable:
        existing && (existing.type === 'expense' || existing.type === 'advance')
          ? (existing.receivable ?? undefined)
          : undefined,
      linkedTransactionId:
        existing && (existing.type === 'refund' || existing.type === 'advance')
          ? (existing.linkedTransactionId ?? undefined)
          : undefined,
      paymentSourceId: selectedSource?.id ?? null,
      paymentSourceName: selectedSource?.friendlyName ?? 'Other',
      sourceType: selectedSource?.sourceType ?? 'other',
      cardLastFour: selectedSource?.lastFourDigits ?? cardLastFour,
      entryMethod,
      smsMessageHash,
      sourceSms: sourceSmsInput.trim().length > 0 ? sourceSmsInput.trim().slice(0, 600) : null,
    });

    Keyboard.dismiss();
    try {
      if (isEditing) {
        await updateMutation.mutateAsync(payload);
      } else if (pendingDraftHash) {
        await smsQueue.approveDraft({ smsMessageHash: pendingDraftHash, expense: payload });
      } else {
        await createMutation.mutateAsync(payload);
      }

      if (rememberAlias && canOfferRememberAlias && selectedCategory) {
        await upsertAliasMutation
          .mutateAsync({
            id: existingMatchingAlias?.id ?? aliasCandidateKey,
            alias: aliasCandidate,
            normalizedAlias: aliasCandidateKey,
            merchantName: aliasMerchantTarget,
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

  const handleLoadParsedIntoManual = (parsed: ParsedSmsTransaction, hash: string | null) => {
    setFormError(null);
    setAmountInput(String(parsed.amountPaise / 100));
    setType(parsed.type);
    setTransferDirection(
      parsed.transferDirection ??
        (parsed.type === 'income' || parsed.type === 'refund' ? 'in' : 'out'),
    );
    setNotesInput(parsed.merchant ?? '');
    setPasteRawCounterparty(parsed.rawCounterparty ?? parsed.merchant ?? null);
    if (parsed.suggestedCategoryId) {
      setCategoryId(parsed.suggestedCategoryId);
      setCategoryTouched(true);
    } else {
      setCategoryId(parsed.type === 'income' ? 'cat_other_income' : 'cat_other_expense');
      setCategoryTouched(true);
    }
    setTransactionDate(parsed.transactionDate);
    setPaymentSourceId(parsed.paymentSourceId ?? 'src_other');
    setCardLastFour(parsed.cardLastFour);
    setEntryMethod('sms_paste');
    setSmsMessageHash(hash);
    setSourceSmsInput(pastedSms.trim().slice(0, 600));
    setPendingDraftHash(null);
    setMode('manual');
  };

  const handleSavePastedDirect = async () => {
    if (!parsedPaste || readOnly) {
      return;
    }
    setFormError(null);

    try {
      const hash =
        parsedPasteHash ??
        (await smsQueue.computeSmsHashAndCheckDuplicate(parsedPaste.normalizedSms)).hash;

      const targetCategory =
        categories.find((c) => c.id === parsedPaste.suggestedCategoryId) ??
        categories.find((c) =>
          parsedPaste.type === 'income'
            ? c.id === 'cat_other_income'
            : parsedPaste.type === 'investment'
              ? c.id === 'cat_inv_other'
              : parsedPaste.type === 'transfer'
                ? c.id === 'cat_transfer'
                : c.id === 'cat_other_expense',
        ) ??
        categories[0];

      if (!targetCategory) {
        setFormError('No category available.');
        return;
      }

      const nowIso = new Date().toISOString();
      await createMutation.mutateAsync(
        buildTransaction({
          id: generateId(),
          createdByUid: userUid,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
          amountPaise: parsedPaste.amountPaise,
          type: parsedPaste.type,
          categoryId: targetCategory.id,
          categoryName: targetCategory.name,
          merchant: parsedPaste.merchant ?? parsedPaste.transferDirectionLabel ?? null,
          notes: parsedPaste.transferDirectionLabel ?? parsedPaste.merchant,
          transactionDate: parsedPaste.transactionDate,
          transactionAt: combineLocalDateAndTimeIso(parsedPaste.transactionDate, nowIso),
          transferDirection:
            parsedPaste.type === 'transfer' ? (parsedPaste.transferDirection ?? null) : null,
          paymentSourceId: parsedPaste.paymentSourceId,
          paymentSourceName: parsedPaste.paymentSourceName,
          sourceType: parsedPaste.sourceType,
          cardLastFour: parsedPaste.cardLastFour,
          entryMethod: 'sms_paste',
          smsMessageHash: hash,
          sourceSms: pastedSms.trim().length > 0 ? pastedSms.trim().slice(0, 600) : null,
        }),
      );
      router.back();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save pasted SMS.');
    }
  };

  const handleDiscardParsedPaste = () => {
    setParsedPaste(null);
    setParsedPasteHash(null);
    setPasteDuplicateWarning(null);
    setPasteParseError(null);
    setPastedSms('');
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

                    {suggestion && suggestionMatchesType && !readOnly ? (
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
                      columns={3}
                      value={type}
                      disabled={readOnly}
                      onChange={(nextType) => {
                        const prevType = type;
                        setType(nextType);
                        const nextKind = categoryKindForExpenseType(nextType);
                        const currentCat = categories.find((c) => c.id === effectiveCategoryId);
                        if (nextType === 'transfer') {
                          setCategoryId('cat_transfer');
                          setCategoryTouched(true);
                          if (prevType !== 'transfer') {
                            setTransferDirection(
                              prevType === 'income' || prevType === 'refund' ? 'in' : 'out',
                            );
                          }
                        } else if (!currentCat || currentCat.kind !== nextKind) {
                          const fallback =
                            (nextType === 'refund'
                              ? activeCategories.find((c) => c.id === 'cat_other_expense')
                              : nextType === 'investment'
                                ? activeCategories.find((c) => c.id === 'cat_inv_mutual_funds')
                                : nextKind === 'expense'
                                  ? activeCategories.find((c) => c.kind === 'expense' && !isOneTimeCategory(c))
                                  : undefined) ?? activeCategories.find((c) => c.kind === nextKind);
                          if (fallback) {
                            setCategoryId(fallback.id);
                            setCategoryTouched(false);
                            if (!fallback.subcategories?.includes(subcategoryInput)) {
                              setSubcategoryInput('');
                            }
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
                          value: 'investment',
                          label: 'Investment',
                          renderIcon: (selected) => (
                            <TrendingUp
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

                  {type === 'transfer' ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-medium">
                        Transfer Direction
                      </Text>
                      <SegmentedControl<TransferDirection>
                        accessibilityLabel="Transfer direction"
                        value={transferDirection}
                        disabled={readOnly}
                        onChange={setTransferDirection}
                        options={[
                          {
                            value: 'out',
                            label: 'Outgoing (−)',
                            renderIcon: (selected) => (
                              <ArrowUpRight
                                size={14}
                                color={selected ? palette.primary : palette.mutedForeground}
                              />
                            ),
                          },
                          {
                            value: 'in',
                            label: 'Incoming (+)',
                            renderIcon: (selected) => (
                              <ArrowDownLeft
                                size={14}
                                color={selected ? palette.primary : palette.mutedForeground}
                              />
                            ),
                          },
                        ]}
                      />
                    </View>
                  ) : null}

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Category *
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Select category"
                      disabled={readOnly}
                      onPress={() => {
                        setPickerTarget('manual');
                        setShowCategoryPicker(true);
                      }}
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

                  {subcategoryOptions.length > 0 ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-medium">
                        Subcategory (optional)
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Select subcategory"
                        disabled={readOnly}
                        onPress={() => setShowSubcategoryPicker(true)}
                        className="min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                      >
                        <Text
                          variant="body"
                          numberOfLines={1}
                          className={
                            subcategoryInput
                              ? 'flex-1 font-medium text-foreground'
                              : 'flex-1 text-muted-foreground'
                          }
                        >
                          {subcategoryInput || 'Select subcategory'}
                        </Text>
                        {!readOnly && subcategoryInput ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Clear subcategory"
                            hitSlop={8}
                            onPress={() => setSubcategoryInput('')}
                            className="p-0.5"
                          >
                            <X size={16} color={palette.mutedForeground} />
                          </Pressable>
                        ) : !readOnly ? (
                          <ChevronRight size={17} color={palette.mutedForeground} />
                        ) : null}
                      </Pressable>
                    </View>
                  ) : null}

                  <View className="flex-row gap-2">
                    <View className="flex-1 gap-1">
                      <Text variant="caption" className="font-medium">
                        Date *
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Select transaction date"
                        disabled={readOnly}
                        onPress={() => setShowDatePicker(true)}
                        className="min-h-[44px] flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                      >
                        <Calendar size={16} color={palette.primary} />
                        <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                          {transactionDate === todayIso
                            ? `${formatDisplayDate(transactionDate).replace(/\s+\d{4}$/, '')} (Today)`
                            : formatDisplayDate(transactionDate)}
                        </Text>
                      </Pressable>
                    </View>

                    <View className="w-[132px] gap-1">
                      <Text variant="caption" className="font-medium">
                        Time
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Select transaction time"
                        disabled={readOnly}
                        onPress={() => setShowTimePicker(true)}
                        className="min-h-[44px] flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                      >
                        <Clock size={16} color={palette.primary} />
                        <Text variant="body" tabular numberOfLines={1} className="flex-1 font-medium">
                          {formatDisplayTime(transactionAt) ?? 'Now'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Payment Source (optional)
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Select payment source"
                      disabled={readOnly}
                      onPress={() => {
                        setPickerTarget('manual');
                        setShowSourcePicker(true);
                      }}
                      className="min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                    >
                      <BankBadge
                        name={selectedSource?.friendlyName ?? 'Other'}
                        institutionName={selectedSource?.institutionName}
                        sourceType={selectedSource?.sourceType}
                        size="sm"
                      />
                      <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                        {selectedSource?.friendlyName ?? 'Other'}
                      </Text>
                      {!readOnly ? (
                        <ChevronRight size={17} color={palette.mutedForeground} />
                      ) : null}
                    </Pressable>
                  </View>

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Description (optional)
                    </Text>
                    <View className="min-h-[44px] flex-row items-center rounded-xl border border-input bg-muted px-3">
                      <TextInput
                        value={descriptionInput}
                        onChangeText={setDescriptionInput}
                        editable={!readOnly}
                        maxLength={240}
                        placeholder="Add extra context or memo..."
                        placeholderTextColor={palette.mutedForeground}
                        style={{ color: palette.foreground }}
                        className="flex-1 py-2 text-[15px]"
                      />
                      {!readOnly && descriptionInput.length > 0 ? (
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

                  {!readOnly && selectedCategory ? (
                    <>
                      <Separator />
                      <ListRow
                        icon={<Sparkles size={17} color={palette.primary} />}
                        iconContainer
                        title={
                          canOfferRememberAlias
                            ? aliasCandidate.toLowerCase() !== aliasMerchantTarget.toLowerCase()
                              ? `Map "${aliasCandidate}" → "${aliasMerchantTarget}"`
                              : existingMatchingAlias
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
                  {sourceSmsInput.trim().length > 0 ? (
                    <View className="gap-1">
                      <View className="flex-row items-center justify-between gap-2">
                        <View className="flex-row items-center gap-1">
                          <Text variant="caption" className="font-medium">
                            Source SMS
                          </Text>
                          <InfoTip
                            title="Source SMS"
                            message="Read-only original bank SMS text attached for quick reference. Auto-filled when approving from In Review or Paste SMS, and visible to members in a shared space."
                          />
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={copiedSourceSms ? 'Source SMS copied' : 'Copy Source SMS'}
                          hitSlop={10}
                          onPress={() => {
                            void handleCopySourceSms();
                          }}
                          className="flex-row items-center gap-1 rounded-lg px-2 py-1 active:opacity-70"
                        >
                          {copiedSourceSms ? (
                            <>
                              <Check size={14} color={palette.success} />
                              <Text variant="caption" className="font-medium text-success">
                                Copied
                              </Text>
                            </>
                          ) : (
                            <>
                              <Copy size={14} color={palette.mutedForeground} />
                              <Text variant="caption" className="text-muted-foreground">
                                Copy
                              </Text>
                            </>
                          )}
                        </Pressable>
                      </View>
                      <View className="rounded-xl border border-border bg-muted/60 px-3 py-2.5">
                        <Text
                          variant="caption"
                          selectable
                          className="text-[13px] leading-5 text-foreground/85"
                        >
                          {sourceSmsInput}
                        </Text>
                      </View>
                    </View>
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
                            : type === 'investment'
                              ? 'Save Investment'
                              : type === 'income'
                                ? 'Save Income'
                                : type === 'transfer'
                                  ? 'Save Transfer'
                                  : type === 'refund'
                                    ? 'Save Refund'
                                    : 'Save Expense'
                    }
                    loading={isSaving}
                    onPress={() => void handleSaveManual()}
                  />
                ) : null}
              </>
            ) : (
              <View className="gap-3">
                <SectionCard
                  title="Paste Bank SMS"
                  infoTip="Paste any Indian bank debit, credit, UPI, or card SMS. Parsing runs 100% locally on your phone; raw SMS is never uploaded."
                  icon={<MessageSquareText size={16} color={palette.primary} />}
                >
                  <TextInput
                    value={pastedSms}
                    onChangeText={(text) => {
                      setPastedSms(text);
                      setPasteParseError(null);
                      setPasteDuplicateWarning(null);
                      if (parsedPaste) {
                        setParsedPaste(null);
                        setParsedPasteHash(null);
                      }
                    }}
                    multiline
                    numberOfLines={4}
                    textAlignVertical="top"
                    placeholder="Paste bank transaction SMS here (e.g., ICICI Bank ACCT XX130 debited for Rs 10000 on 07-DEC-26...)"
                    placeholderTextColor={palette.mutedForeground}
                    style={{ color: palette.foreground }}
                    className="min-h-[110px] rounded-xl border border-input bg-muted p-3 text-[14px]"
                  />

                  <Button
                    label={isParsingSms ? 'Parsing...' : 'Parse SMS'}
                    loading={isParsingSms}
                    disabled={pastedSms.trim().length < 10}
                    leftIcon={<Sparkles size={15} color={palette.primaryForeground} />}
                    onPress={() => void handleParsePastedSms()}
                  />

                  {pasteParseError ? (
                    <Text variant="caption" className="text-warning">
                      {pasteParseError}
                    </Text>
                  ) : null}

                  {pasteDuplicateWarning ? (
                    <ErrorBanner
                      message={pasteDuplicateWarning}
                      onRetry={() => setPasteDuplicateWarning(null)}
                      retryLabel="Dismiss"
                    />
                  ) : null}
                </SectionCard>

                {parsedPaste ? (
                  <SectionCard
                    title="Parsed Transaction"
                    icon={<Sparkles size={16} color={palette.primary} />}
                    compact
                  >
                    <Text variant="caption" className="pb-1">
                      Swipe right to approve · Swipe left to delete · Tap chips to edit
                    </Text>
                    <SmsDraftReviewRow
                      key={parsedPasteHash ?? parsedPaste.normalizedSms}
                      item={{
                        amountPaise: parsedPaste.amountPaise,
                        type: parsedPaste.type,
                        merchant: parsedPaste.merchant,
                        dateIso: parsedPaste.transactionDate,
                        categoryName: parsedPaste.suggestedCategoryName,
                        paymentSourceId: parsedPaste.paymentSourceId,
                        paymentSourceName: parsedPaste.paymentSourceName,
                        cardLastFour: parsedPaste.cardLastFour,
                        transferDirection: parsedPaste.transferDirection ?? null,
                        transferDirectionLabel: parsedPaste.transferDirectionLabel ?? null,
                      }}
                      approving={createMutation.isPending}
                      onPress={() => handleLoadParsedIntoManual(parsedPaste, parsedPasteHash)}
                      onPressCategory={() => {
                        setPickerTarget('paste');
                        setShowCategoryPicker(true);
                      }}
                      onPressSource={() => {
                        setPickerTarget('paste');
                        setShowSourcePicker(true);
                      }}
                      onApprove={() => void handleSavePastedDirect()}
                      onDelete={handleDiscardParsedPaste}
                    />
                  </SectionCard>
                ) : null}
              </View>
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

      {showTimePicker ? (
        <DateTimePicker
          value={Number.isNaN(Date.parse(transactionAt)) ? new Date() : new Date(transactionAt)}
          mode="time"
          display="default"
          onChange={handleTimeChange}
        />
      ) : null}

      <CategoryPickerSheet
        visible={showCategoryPicker}
        categories={categories}
        transactionType={pickerTarget === 'paste' && parsedPaste ? parsedPaste.type : type}
        includeTransfers={pickerTarget === 'paste'}
        selectedCategoryId={
          pickerTarget === 'paste' && parsedPaste
            ? parsedPaste.suggestedCategoryId
            : effectiveCategoryId
        }
        onClose={() => setShowCategoryPicker(false)}
        onSelect={(cat) => {
          if (pickerTarget === 'paste') {
            setParsedPaste((prev) =>
              prev
                ? (() => {
                    const nextType = resolveExpenseTypeForCategory(prev.type, cat.id, cat.kind);
                    return {
                      ...prev,
                      type: nextType,
                      transferDirection:
                        nextType === 'transfer'
                          ? (prev.transferDirection ??
                            (prev.type === 'income' || prev.type === 'refund' ? 'in' : 'out'))
                          : null,
                      suggestedCategoryId: cat.id,
                      suggestedCategoryName: cat.name,
                    };
                  })()
                : prev,
            );
          } else {
            setCategoryId(cat.id);
            setCategoryTouched(true);
            if (!cat.subcategories?.includes(subcategoryInput)) {
              setSubcategoryInput('');
            }
          }
          setShowCategoryPicker(false);
        }}
      />

      <BottomSheet
        visible={showSubcategoryPicker}
        onClose={() => setShowSubcategoryPicker(false)}
        title={selectedCategory ? `${selectedCategory.name} Subcategory` : 'Select Subcategory'}
      >
        {subcategoryInput ? (
          <>
            <ListRow
              title="None"
              onPress={() => {
                setSubcategoryInput('');
                setShowSubcategoryPicker(false);
              }}
            />
            <Separator />
          </>
        ) : null}
        {subcategoryOptions.map((sub, idx) => (
          <React.Fragment key={sub}>
            {idx > 0 ? <Separator /> : null}
            <ListRow
              title={sub}
              rightSlot={
                sub === subcategoryInput ? <Check size={17} color={palette.primary} /> : undefined
              }
              onPress={() => {
                setSubcategoryInput(sub);
                setShowSubcategoryPicker(false);
              }}
            />
          </React.Fragment>
        ))}
      </BottomSheet>

      <PaymentSourcePickerSheet
        visible={showSourcePicker}
        sources={paymentSources}
        selectedSourceId={
          pickerTarget === 'paste' && parsedPaste ? parsedPaste.paymentSourceId : paymentSourceId
        }
        showLastFourInTitle={false}
        onClose={() => setShowSourcePicker(false)}
        onSelect={(src) => {
          if (pickerTarget === 'paste') {
            setParsedPaste((prev) =>
              prev
                ? {
                    ...prev,
                    paymentSourceId: src.id,
                    paymentSourceName: src.friendlyName,
                    sourceType: src.sourceType,
                    cardLastFour: src.lastFourDigits ?? prev.cardLastFour,
                  }
                : prev,
            );
          } else {
            setPaymentSourceId(src.id);
            setCardLastFour(src.lastFourDigits);
          }
          setShowSourcePicker(false);
        }}
      />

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
