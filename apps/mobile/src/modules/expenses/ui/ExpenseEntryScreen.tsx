import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Copy,
  HandCoins,
  Info,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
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
  ADVANCE_CATEGORY_ID,
  ADVANCE_OTHER_CATEGORY_ID,
  type AdvanceDirection,
  buildTransaction,
  categoryKindForExpenseType,
  computeReceivableRemainingPaise,
  DATE_ONLY_REGEX,
  deriveReceivableStatus,
  type EntryMethod,
  EXPENSE_SCHEMA_VERSION,
  EXPENSE_TYPES,
  type Expense,
  type ExpenseType,
  extractRecentCounterparties,
  filterReceivables,
  formatLocalDateIso,
  getLinkedTransactionId,
  getReceivableStatusPresentation,
  type InvestmentDirection,
  isOneTimeCategory,
  isReceivableParentTransaction,
  isUnassignedPaymentSource,
  normalizeAliasKey,
  type ParsedSmsTransaction,
  parseFinancialSms,
  parseSmsCashFlowDirection,
  type ReceivableDetails,
  recognizeMerchantAndCategory,
  resolveExpenseTypeForCategory,
  type TransferDirection,
} from '../domain';
import {
  useCreateExpense,
  useExpenseById,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  useMerchantAliases,
  usePaymentSources,
  useRemoveExpense,
  useSmsReviewQueue,
  useUpdateExpense,
  useUpsertMerchantAlias,
  useWriteOffReceivable,
} from '../hooks';

import { BankBadge } from './BankBadge';
import { CategoryPickerSheet } from './CategoryPickerSheet';
import { CategoryBadge } from './categoryVisuals';
import { PaymentSourcePickerSheet } from './PaymentSourcePickerSheet';
import { SmsDraftReviewRow } from './SmsDraftReviewRow';

type EntryTabMode = 'manual' | 'paste';
const ENTRY_TAB_ORDER: readonly EntryTabMode[] = ['manual', 'paste'];

interface EntryPrefill {
  draftHash: string | null;
  amount: string;
  type: ExpenseType;
  merchant: string;
  rawCounterparty: string | null;
  categoryId: string | null;
  date: string;
  receivedAt: string | null;
  investmentDirection: InvestmentDirection | null;
  transferDirection: TransferDirection | null;
  advanceDirection: AdvanceDirection | null;
  linkedTransactionId: string | null;
  counterpartyName: string | null;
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
    prefillInvestmentDirection?: string;
    prefillTransferDirection?: string;
    prefillAdvanceDirection?: string;
    prefillLinkedTransactionId?: string;
    prefillCounterparty?: string;
    prefillSourceId?: string;
    prefillLastFour?: string;
    prefillSourceSms?: string;
  }>();

  const expenseId = firstParam(params.id);
  const initialMode: EntryTabMode = firstParam(params.mode) === 'paste' ? 'paste' : 'manual';
  const draftHash = firstParam(params.draftHash) ?? null;
  const rawPrefillType = firstParam(params.prefillType);
  const rawPrefillAdvanceDir = firstParam(params.prefillAdvanceDirection);
  const rawPrefillLinkedId = firstParam(params.prefillLinkedTransactionId) ?? null;
  const rawPrefillCounterparty = firstParam(params.prefillCounterparty) ?? null;
  const rawPrefillSourceId = firstParam(params.prefillSourceId);
  const rawPrefillDate = firstParam(params.prefillDate);
  const validPrefillDate =
    rawPrefillDate && DATE_ONLY_REGEX.test(rawPrefillDate) ? rawPrefillDate : null;
  const hasPrefill = Boolean(
    draftHash ||
      rawPrefillType ||
      rawPrefillAdvanceDir ||
      rawPrefillLinkedId ||
      rawPrefillSourceId ||
      validPrefillDate,
  );

  const prefill: EntryPrefill | null = hasPrefill
    ? {
        draftHash,
        amount: firstParam(params.prefillAmount) ?? '',
        type: parseExpenseType(rawPrefillType),
        merchant: firstParam(params.prefillMerchant) ?? '',
        rawCounterparty: firstParam(params.prefillRawCounterparty) ?? null,
        categoryId: firstParam(params.prefillCategoryId) ?? null,
        date: validPrefillDate ?? formatLocalDateIso(new Date()),
        receivedAt: firstParam(params.prefillReceivedAt) ?? null,
        investmentDirection:
          firstParam(params.prefillInvestmentDirection) === 'in'
            ? 'in'
            : firstParam(params.prefillInvestmentDirection) === 'out'
              ? 'out'
              : null,
        transferDirection:
          firstParam(params.prefillTransferDirection) === 'in'
            ? 'in'
            : firstParam(params.prefillTransferDirection) === 'out'
              ? 'out'
              : null,
        advanceDirection:
          rawPrefillAdvanceDir === 'received'
            ? 'received'
            : rawPrefillAdvanceDir === 'given'
              ? 'given'
              : null,
        linkedTransactionId: rawPrefillLinkedId,
        counterpartyName: rawPrefillCounterparty,
        paymentSourceId: rawPrefillSourceId ?? 'src_other',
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
      key={
        existingQuery.data
          ? `${existingQuery.data.id}-${existingQuery.data.updatedAt}`
          : (prefill?.draftHash ??
              prefill?.linkedTransactionId ??
              `new-${prefill?.type ?? ''}-${prefill?.categoryId ?? ''}-${prefill?.paymentSourceId ?? ''}-${prefill?.date ?? ''}-${initialMode}`)
      }
      existing={existingQuery.data ?? null}
      prefill={prefill}
      initialMode={initialMode}
    />
  );
}

interface ExpenseEntryFormProps {
  existing: Expense | null;
  prefill: EntryPrefill | null;
  initialMode: EntryTabMode;
}

function ExpenseEntryForm({ existing, prefill, initialMode }: ExpenseEntryFormProps) {
  const router = useRouter();
  const { palette } = useTheme();
  const { userUid, canWrite } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const { data: aliases = [] } = useMerchantAliases();
  const allExpensesQuery = useExpensesRange();
  const smsQueue = useSmsReviewQueue();

  const createMutation = useCreateExpense();
  const updateMutation = useUpdateExpense();
  const removeMutation = useRemoveExpense();
  const upsertAliasMutation = useUpsertMerchantAlias();
  const writeOffMutation = useWriteOffReceivable();

  const isEditing = Boolean(existing);
  const readOnly = !canWrite;
  const todayIso = useMemo(() => formatLocalDateIso(new Date()), []);
  const amountInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const notesInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const advanceCounterpartyInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const expectedBackInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [mode, setMode] = useState<EntryTabMode>(
    isEditing || prefill ? 'manual' : initialMode,
  );
  const [amountInput, setAmountInput] = useState(
    existing ? String(existing.amountPaise / 100) : (prefill?.amount ?? ''),
  );
  const [type, setType] = useState<ExpenseType>(
    existing?.type ?? prefill?.type ?? 'expense',
  );
  const [investmentDirection, setInvestmentDirection] = useState<InvestmentDirection>(
    (existing?.type === 'investment' ? (existing.investmentDirection ?? 'out') : null) ??
      prefill?.investmentDirection ??
      'out',
  );
  const [transferDirection, setTransferDirection] = useState<TransferDirection>(
    (existing?.type === 'transfer' ? existing.transferDirection : null) ??
      prefill?.transferDirection ??
      'out',
  );
  const [advanceDirection, setAdvanceDirection] = useState<AdvanceDirection>(
    existing?.type === 'advance'
      ? existing.advanceDirection
      : (prefill?.advanceDirection ?? 'given'),
  );
  const [counterpartyInput, setCounterpartyInput] = useState(
    (existing?.type === 'advance' || existing?.type === 'expense') && existing.receivable
      ? existing.receivable.counterpartyName
      : existing?.type === 'advance'
        ? (existing.merchant ?? '')
        : (prefill?.counterpartyName ?? ''),
  );
  const [isSharedExpense, setIsSharedExpense] = useState(
    Boolean(existing?.type === 'expense' && existing.receivable),
  );
  const [expectedBackInput, setExpectedBackInput] = useState(
    existing?.type === 'expense' && existing.receivable
      ? String(existing.receivable.expectedAmountPaise / 100)
      : '',
  );
  const [linkedAdvanceId, setLinkedAdvanceId] = useState<string | null>(
    existing?.type === 'advance'
      ? (existing.linkedTransactionId ?? null)
      : prefill?.type === 'advance'
        ? (prefill.linkedTransactionId ?? null)
        : null,
  );
  const [linkedSharedExpenseId, setLinkedSharedExpenseId] = useState<string | null>(
    existing?.type === 'refund'
      ? (existing.linkedTransactionId ?? null)
      : prefill?.type === 'refund'
        ? (prefill.linkedTransactionId ?? null)
        : null,
  );
  const [notesInput, setNotesInput] = useState(
    existing?.merchant ?? existing?.notes ?? prefill?.merchant ?? '',
  );
  const [descriptionInput, setDescriptionInput] = useState(existing?.description ?? '');
  const [categoryId, setCategoryId] = useState<string>(
    existing
      ? existing.type === 'advance' && existing.categoryId === ADVANCE_CATEGORY_ID
        ? ADVANCE_OTHER_CATEGORY_ID
        : existing.categoryId
      : (prefill?.categoryId ??
          (prefill?.type === 'advance'
            ? ADVANCE_OTHER_CATEGORY_ID
            : prefill?.type === 'investment'
              ? 'cat_inv_mutual_funds'
              : 'cat_groceries')),
  );
  const [subcategoryInput, setSubcategoryInput] = useState<string>(existing?.subcategory ?? '');
  const [categoryTouched, setCategoryTouched] = useState(
    Boolean(existing || prefill?.categoryId || prefill?.type === 'advance'),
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
    existing?.entryMethod ?? (prefill?.draftHash ? 'sms_auto' : 'manual'),
  );
  const [smsMessageHash, setSmsMessageHash] = useState<string | null>(
    existing?.smsMessageHash ?? prefill?.draftHash ?? null,
  );
  const [sourceSmsInput, setSourceSmsInput] = useState<string>(prefill?.sourceSms ?? '');
  const [pendingDraftHash, setPendingDraftHash] = useState<string | null>(
    prefill?.draftHash ?? null,
  );
  const isReviewingDraft = !isEditing && Boolean(pendingDraftHash);
  const [rememberAlias, setRememberAlias] = useState(false);

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showSubcategoryPicker, setShowSubcategoryPicker] = useState(false);
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [showLinkAdvancePicker, setShowLinkAdvancePicker] = useState(false);
  const [linkAdvanceSearch, setLinkAdvanceSearch] = useState('');
  const [showLinkSharedPicker, setShowLinkSharedPicker] = useState(false);
  const [linkSharedSearch, setLinkSharedSearch] = useState('');
  const [pickerTarget, setPickerTarget] = useState<'manual' | 'paste'>('manual');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmWriteOff, setConfirmWriteOff] = useState(false);
  const [statusExpanded, setStatusExpanded] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveIntent, setSaveIntent] = useState<'save' | 'add_new' | null>(null);
  const [savedBannerMessage, setSavedBannerMessage] = useState<string | null>(null);
  const [copiedSourceSms, setCopiedSourceSms] = useState(false);
  const copyFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) {
        clearTimeout(copyFeedbackTimerRef.current);
      }
      if (savedBannerTimerRef.current) {
        clearTimeout(savedBannerTimerRef.current);
      }
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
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
  const hasUnassignedSource = isUnassignedPaymentSource(
    selectedSource?.id,
    selectedSource?.sourceType,
  );

  const allTransactions = useMemo(() => allExpensesQuery.data ?? [], [allExpensesQuery.data]);
  const recentCounterparties = useMemo(
    () => extractRecentCounterparties(allTransactions, 8),
    [allTransactions],
  );
  const linkedChildrenForExisting = useMemo(
    () =>
      existing && isReceivableParentTransaction(existing)
        ? allTransactions.filter(
            (t) => t.deletedAt === null && getLinkedTransactionId(t) === existing.id,
          )
        : [],
    [allTransactions, existing],
  );
  const isParentLocked = Boolean(
    existing &&
      isReceivableParentTransaction(existing) &&
      (existing.receivable.receivedAmountPaise > 0 ||
        existing.receivable.writtenOffAmountPaise > 0 ||
        linkedChildrenForExisting.length > 0),
  );
  const openAdvanceCandidates = useMemo(() => {
    const openAdvances = filterReceivables(allTransactions, 'open').filter(
      (item) => item.type === 'advance' && item.id !== existing?.id,
    );
    if (existing?.type === 'advance' && existing.linkedTransactionId) {
      const currentParent = allTransactions.find(
        (t) => t.id === existing.linkedTransactionId && isReceivableParentTransaction(t),
      );
      if (
        currentParent &&
        isReceivableParentTransaction(currentParent) &&
        !openAdvances.some((a) => a.id === currentParent.id)
      ) {
        return [currentParent, ...openAdvances];
      }
    }
    return openAdvances;
  }, [allTransactions, existing]);
  const selectedLinkedAdvance = useMemo(() => {
    if (!linkedAdvanceId) {
      return null;
    }
    const found = allTransactions.find(
      (t) => t.id === linkedAdvanceId && isReceivableParentTransaction(t),
    );
    return found && isReceivableParentTransaction(found) ? found : null;
  }, [allTransactions, linkedAdvanceId]);
  const openSharedExpenseCandidates = useMemo(() => {
    const openShared = filterReceivables(allTransactions, 'open').filter(
      (item) => item.type === 'expense' && item.id !== existing?.id,
    );
    if (existing?.type === 'refund' && existing.linkedTransactionId) {
      const currentParent = allTransactions.find(
        (t) => t.id === existing.linkedTransactionId && isReceivableParentTransaction(t),
      );
      if (
        currentParent &&
        isReceivableParentTransaction(currentParent) &&
        currentParent.type === 'expense' &&
        !openShared.some((e) => e.id === currentParent.id)
      ) {
        return [currentParent, ...openShared];
      }
    }
    return openShared;
  }, [allTransactions, existing]);
  const selectedLinkedSharedExpense = useMemo(() => {
    if (!linkedSharedExpenseId) {
      return null;
    }
    const found = allTransactions.find(
      (t) =>
        t.id === linkedSharedExpenseId &&
        t.type === 'expense' &&
        isReceivableParentTransaction(t),
    );
    return found && found.type === 'expense' && isReceivableParentTransaction(found) ? found : null;
  }, [allTransactions, linkedSharedExpenseId]);
  const parsedAmountPreviewRupees = Number(amountInput.replace(/,/g, '').trim());
  const parsedAmountPreviewPaise =
    Number.isFinite(parsedAmountPreviewRupees) && parsedAmountPreviewRupees > 0
      ? rupeesToPaise(parsedAmountPreviewRupees)
      : 0;
  const parsedExpectedBackRupees = Number(expectedBackInput.replace(/,/g, '').trim());
  const parsedExpectedBackPaise =
    Number.isFinite(parsedExpectedBackRupees) && parsedExpectedBackRupees > 0
      ? rupeesToPaise(parsedExpectedBackRupees)
      : 0;

  const trimmedNote = notesInput.trim();
  const rawSmsAliasSource = (prefill?.rawCounterparty ?? pasteRawCounterparty)?.trim() || null;
  // When approving an SMS draft or pasted SMS, learn the raw SMS counterparty → user's clean note & category
  // so future SMS with that raw counterparty auto-fill Notes & Category for 1-swipe approval.
  const aliasCandidate = (rawSmsAliasSource ?? trimmedNote).slice(0, 50);
  const aliasMerchantTarget = (trimmedNote || rawSmsAliasSource || '').slice(0, 60);
  const aliasCandidateKey = normalizeAliasKey(aliasCandidate);
  const existingMatchingAlias =
    aliases.find((a) => a.normalizedAlias === aliasCandidateKey) ?? null;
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
          `Already recorded on ${formatDisplayDate(duplicate.transactionDate)} (${formatPaise(duplicate.amountPaise, { compact: true })}). Swipe right to save anyway, or tap to edit.`,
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

  const handleSaveManual = async (options?: { addAnother?: boolean }) => {
    if (readOnly) {
      return;
    }
    const shouldAddAnother = Boolean(options?.addAnother && !isEditing && !isReviewingDraft);
    setFormError(null);
    setSavedBannerMessage(null);
    if (savedBannerTimerRef.current) {
      clearTimeout(savedBannerTimerRef.current);
      savedBannerTimerRef.current = null;
    }

    const parsedRupees = Number(amountInput.replace(/,/g, '').trim());
    if (!Number.isFinite(parsedRupees) || parsedRupees <= 0) {
      setFormError('Enter a valid amount greater than ₹0.');
      return;
    }
    if (type !== 'advance' && !trimmedNote) {
      setFormError('Enter notes describing what this transaction is for.');
      return;
    }
    const advanceDefaultCategory =
      categories.find((c) => c.id === ADVANCE_OTHER_CATEGORY_ID) ??
      activeCategories.find((c) => c.kind === 'advance') ??
      categories.find((c) => c.id === ADVANCE_CATEGORY_ID);
    const resolvedCategory =
      type === 'advance'
        ? selectedCategory &&
          selectedCategory.kind === 'advance' &&
          selectedCategory.id !== ADVANCE_CATEGORY_ID
          ? selectedCategory
          : (advanceDefaultCategory ?? selectedCategory)
        : selectedCategory;
    if (!resolvedCategory) {
      setFormError('Select a category.');
      return;
    }
    if (isReviewingDraft && hasUnassignedSource) {
      setFormError('Select a valid payment source (Other is not allowed when approving).');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    const amountPaise = rupeesToPaise(parsedRupees);
    const nowIso = new Date().toISOString();
    const trimmedCounterparty = counterpartyInput.trim();
    let advanceReceivable: ReceivableDetails | undefined;
    if (type === 'advance' && advanceDirection === 'given') {
      if (!trimmedCounterparty) {
        setFormError('Enter a counterparty name (e.g., friend or family member).');
        return;
      }
      const existingReceived =
        existing?.type === 'advance' && existing.advanceDirection === 'given'
          ? (existing.receivable?.receivedAmountPaise ?? 0)
          : 0;
      const existingWrittenOff =
        existing?.type === 'advance' && existing.advanceDirection === 'given'
          ? (existing.receivable?.writtenOffAmountPaise ?? 0)
          : 0;
      if (amountPaise < existingReceived + existingWrittenOff) {
        setFormError(
          `Amount cannot be less than already received and written off (${formatPaise(existingReceived + existingWrittenOff, { compact: true })}).`,
        );
        return;
      }
      advanceReceivable = {
        counterpartyName: trimmedCounterparty.slice(0, 80),
        expectedAmountPaise: amountPaise,
        receivedAmountPaise: existingReceived,
        writtenOffAmountPaise: existingWrittenOff,
        status: deriveReceivableStatus(amountPaise, existingReceived, existingWrittenOff),
        ...(existingWrittenOff > 0 &&
        existing?.type === 'advance' &&
        existing.receivable?.writtenOffAt
          ? {
              writtenOffAt: existing.receivable.writtenOffAt,
              writtenOffByUid: existing.receivable.writtenOffByUid ?? userUid,
            }
          : {}),
      };
    }

    let expenseReceivable: ReceivableDetails | undefined;
    if (type === 'expense' && isSharedExpense) {
      if (!trimmedCounterparty) {
        setFormError('Enter a counterparty or group name for this shared expense.');
        return;
      }
      if (parsedExpectedBackPaise <= 0 || parsedExpectedBackPaise >= amountPaise) {
        setFormError('Expected back must be greater than ₹0 and less than the total amount.');
        return;
      }
      const existingReceived =
        existing?.type === 'expense' ? (existing.receivable?.receivedAmountPaise ?? 0) : 0;
      const existingWrittenOff =
        existing?.type === 'expense' ? (existing.receivable?.writtenOffAmountPaise ?? 0) : 0;
      if (parsedExpectedBackPaise < existingReceived + existingWrittenOff) {
        setFormError(
          `Expected back cannot be less than already received and written off (${formatPaise(existingReceived + existingWrittenOff, { compact: true })}).`,
        );
        return;
      }
      expenseReceivable = {
        counterpartyName: trimmedCounterparty.slice(0, 80),
        expectedAmountPaise: parsedExpectedBackPaise,
        receivedAmountPaise: existingReceived,
        writtenOffAmountPaise: existingWrittenOff,
        status: deriveReceivableStatus(
          parsedExpectedBackPaise,
          existingReceived,
          existingWrittenOff,
        ),
        ...(existingWrittenOff > 0 && existing?.type === 'expense' && existing.receivable?.writtenOffAt
          ? {
              writtenOffAt: existing.receivable.writtenOffAt,
              writtenOffByUid: existing.receivable.writtenOffByUid ?? userUid,
            }
          : {}),
      };
    }

    const resolvedMerchant =
      type === 'advance'
        ? advanceDirection === 'given'
          ? (trimmedCounterparty || null)?.slice(0, 80) ?? null
          : (selectedLinkedAdvance?.receivable.counterpartyName ??
              existing?.merchant ??
              (trimmedNote.length > 0 ? trimmedNote : null))?.slice(0, 80) ?? null
        : suggestion?.merchantName ?? (trimmedNote.length > 0 ? trimmedNote.slice(0, 80) : null);
    const trimmedDescription = descriptionInput.trim();
    const trimmedSubcategory = type === 'advance' ? '' : subcategoryInput.trim();

    const payload: Expense = buildTransaction({
      id: existing?.id ?? generateId(),
      createdByUid: existing?.createdByUid ?? userUid,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      amountPaise,
      type,
      categoryId: resolvedCategory.id,
      categoryName: resolvedCategory.name,
      subcategory: trimmedSubcategory.length > 0 ? trimmedSubcategory.slice(0, 40) : null,
      merchant: resolvedMerchant,
      notes: type === 'advance' ? null : trimmedNote.length > 0 ? trimmedNote.slice(0, 240) : null,
      description: trimmedDescription.length > 0 ? trimmedDescription.slice(0, 240) : null,
      transactionDate,
      transactionAt,
      investmentDirection: type === 'investment' ? investmentDirection : undefined,
      transferDirection: type === 'transfer' ? transferDirection : null,
      advanceDirection: type === 'advance' ? advanceDirection : undefined,
      receivable:
        type === 'advance'
          ? advanceReceivable
          : type === 'expense'
            ? expenseReceivable
            : undefined,
      linkedTransactionId:
        type === 'advance'
          ? advanceDirection === 'received'
            ? linkedAdvanceId
            : null
          : type === 'refund'
            ? linkedSharedExpenseId
            : undefined,
      paymentSourceId: selectedSource?.id ?? null,
      paymentSourceName: selectedSource?.friendlyName ?? 'Other',
      sourceType: selectedSource?.sourceType ?? 'other',
      cardLastFour: selectedSource?.lastFourDigits ?? cardLastFour,
      entryMethod,
      smsMessageHash,
    });

    Keyboard.dismiss();
    setSaveIntent(shouldAddAnother ? 'add_new' : 'save');
    try {
      if (isEditing) {
        await updateMutation.mutateAsync(payload);
      } else if (pendingDraftHash) {
        await smsQueue.approveDraft({ smsMessageHash: pendingDraftHash, expense: payload });
      } else {
        await createMutation.mutateAsync(payload);
      }

      if (type !== 'advance' && rememberAlias && canOfferRememberAlias && selectedCategory) {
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

      if (shouldAddAnother) {
        setAmountInput('');
        setNotesInput('');
        setDescriptionInput('');
        setSubcategoryInput('');
        setCounterpartyInput('');
        setIsSharedExpense(false);
        setExpectedBackInput('');
        setLinkedAdvanceId(null);
        setLinkedSharedExpenseId(null);
        setCategoryTouched(false);
        setRememberAlias(false);
        setEntryMethod('manual');
        setSmsMessageHash(null);
        setSourceSmsInput('');
        setPendingDraftHash(null);
        setPasteRawCounterparty(null);
        setTransactionAt(combineLocalDateAndTimeIso(transactionDate));
        setFormError(null);
        setSavedBannerMessage(
          `Saved ${formatPaise(amountPaise, { round: true })} · Ready for next entry`,
        );
        savedBannerTimerRef.current = setTimeout(() => {
          setSavedBannerMessage(null);
        }, 2500);
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        focusTimerRef.current = setTimeout(() => {
          amountInputRef.current?.focus();
        }, 80);
        return;
      }

      router.back();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save transaction.');
    } finally {
      setSaveIntent(null);
    }
  };

  const handleLoadParsedIntoManual = (parsed: ParsedSmsTransaction, hash: string | null) => {
    setFormError(null);
    setAmountInput(String(parsed.amountPaise / 100));
    setType(parsed.type);
    setInvestmentDirection(
      parsed.investmentDirection ??
        (parsed.type === 'income' || parsed.type === 'refund' ? 'in' : 'out'),
    );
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
    if (isUnassignedPaymentSource(parsedPaste.paymentSourceId, parsedPaste.sourceType)) {
      setFormError('Select a valid payment source before approving.');
      setPickerTarget('paste');
      setShowSourcePicker(true);
      return;
    }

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
          merchant: parsedPaste.merchant ?? null,
          notes: parsedPaste.merchant,
          transactionDate: parsedPaste.transactionDate,
          transactionAt: combineLocalDateAndTimeIso(parsedPaste.transactionDate, nowIso),
          investmentDirection:
            parsedPaste.type === 'investment' ? (parsedPaste.investmentDirection ?? 'out') : undefined,
          transferDirection:
            parsedPaste.type === 'transfer' ? (parsedPaste.transferDirection ?? null) : null,
          paymentSourceId: parsedPaste.paymentSourceId,
          paymentSourceName: parsedPaste.paymentSourceName,
          sourceType: parsedPaste.sourceType,
          cardLastFour: parsedPaste.cardLastFour,
          entryMethod: 'sms_paste',
          smsMessageHash: hash,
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
    saveIntent !== null ||
    createMutation.isPending ||
    updateMutation.isPending ||
    removeMutation.isPending ||
    writeOffMutation.isPending;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScreenHeader
          title={
            isEditing
              ? readOnly
                ? 'Transaction Details'
                : 'Edit Transaction'
              : isReviewingDraft
                ? 'Review Expense'
                : prefill?.type === 'advance'
                  ? prefill.linkedTransactionId
                    ? 'Record Return'
                    : 'Add Advance'
                  : 'Add Expense'
          }
          subtitle={isEditing ? formatDisplayDate(transactionDate) : undefined}
          onBack={() => router.back()}
          backLabel="Back"
          bordered={isEditing || Boolean(prefill) || readOnly}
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
          ref={scrollViewRef}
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

          {savedBannerMessage ? (
            <View className="flex-row items-center gap-2 rounded-xl border border-success/30 bg-success/10 px-3 py-2">
              <CheckCircle2 size={15} color={palette.success} />
              <Text variant="caption" className="flex-1 font-medium text-foreground">
                {savedBannerMessage}
              </Text>
            </View>
          ) : null}

          <TabContent activeIndex={ENTRY_TAB_ORDER.indexOf(mode)} className="gap-3">
            {mode === 'manual' ? (
              <>
                {existing && isReceivableParentTransaction(existing) ? (
                  (() => {
                    const statusBadge = getReceivableStatusPresentation(existing.receivable);
                    return (
                  <Card className="-mb-1.5 overflow-hidden p-0">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: statusExpanded }}
                      accessibilityLabel={
                        statusExpanded ? 'Collapse status details' : 'Expand status details'
                      }
                      onPress={() => {
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        setStatusExpanded((prev) => !prev);
                      }}
                      className="flex-row items-center justify-between gap-2 px-3 py-2.5 active:opacity-80"
                    >
                      <View className="flex-row items-center gap-1.5">
                        <HandCoins size={16} color={palette.primary} />
                        <Text className="text-[15px] font-semibold leading-5 text-foreground">
                          Status
                        </Text>
                      </View>
                      <View className="flex-row items-center gap-1.5">
                        <Badge
                          label={statusBadge.label}
                          variant={statusBadge.variant}
                          className="px-2.5 py-0.5"
                        />
                        <View
                          style={{
                            transform: [{ rotate: statusExpanded ? '180deg' : '0deg' }],
                          }}
                        >
                          <ChevronDown size={17} color={palette.mutedForeground} />
                        </View>
                      </View>
                    </Pressable>

                    {statusExpanded ? (
                      <View className="gap-3 px-3 pb-3 pt-0.5">
                        <View className="flex-row items-start justify-between">
                          <View className="gap-0.5">
                            <Text variant="caption" className="text-muted-foreground">
                              Received
                            </Text>
                            <Text
                              variant="body"
                              tabular
                              className={
                                existing.receivable.receivedAmountPaise > 0
                                  ? 'font-medium text-success'
                                  : 'font-medium text-foreground'
                              }
                            >
                              {formatPaise(existing.receivable.receivedAmountPaise, {
                                round: true,
                              })}
                            </Text>
                          </View>
                          <View className="items-end gap-0.5">
                            <Text variant="caption" className="text-muted-foreground">
                              Written Off
                            </Text>
                            <Text
                              variant="body"
                              tabular
                              className={
                                existing.receivable.writtenOffAmountPaise > 0
                                  ? 'font-medium text-destructive'
                                  : 'font-medium text-foreground'
                              }
                            >
                              {formatPaise(existing.receivable.writtenOffAmountPaise, {
                                round: true,
                              })}
                            </Text>
                          </View>
                        </View>

                        {linkedChildrenForExisting.length > 0 ? (
                          <View className="gap-1">
                            <Text variant="caption" className="font-medium">
                              Linked Repayments
                            </Text>
                            {linkedChildrenForExisting.map((child, idx) => {
                              const rowName =
                                child.merchant?.trim() ||
                                child.notes?.trim() ||
                                existing.receivable.counterpartyName;
                              return (
                                <React.Fragment key={child.id}>
                                  {idx > 0 ? <Separator /> : null}
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={`Open ${rowName} repayment`}
                                    onPress={() =>
                                      router.push({
                                        pathname: '/expenses/entry',
                                        params: { id: child.id },
                                      })
                                    }
                                    className="gap-0.5 py-2 active:opacity-75"
                                  >
                                    <View className="flex-row items-center justify-between gap-2">
                                      <Text
                                        variant="body"
                                        numberOfLines={1}
                                        className="flex-1 font-medium text-foreground"
                                      >
                                        {rowName}
                                      </Text>
                                      <Text variant="caption" tabular className="font-semibold text-success">
                                        {`+${formatPaise(child.amountPaise, { round: true })}`}
                                      </Text>
                                    </View>
                                    <View className="flex-row items-center justify-between gap-2">
                                      <Text
                                        variant="caption"
                                        numberOfLines={1}
                                        className="flex-1 text-muted-foreground"
                                      >
                                        {child.paymentSourceName || 'Other'}
                                      </Text>
                                      <Text variant="caption" tabular className="text-muted-foreground">
                                        {formatDisplayDate(child.transactionDate)}
                                      </Text>
                                    </View>
                                  </Pressable>
                                </React.Fragment>
                              );
                            })}
                          </View>
                        ) : null}

                        {canWrite && existing.receivable.status !== 'settled' ? (
                          <View className="flex-row gap-2">
                            <View className="flex-1">
                              <Button
                                label="Record Return"
                                size="sm"
                                leftIcon={
                                  <ArrowDownLeft size={14} color={palette.primaryForeground} />
                                }
                                onPress={() => {
                                  const rem = computeReceivableRemainingPaise(existing.receivable);
                                  router.push({
                                    pathname: '/expenses/entry',
                                    params: {
                                      prefillType:
                                        existing.type === 'expense' ? 'refund' : 'advance',
                                      ...(existing.type === 'advance'
                                        ? { prefillAdvanceDirection: 'received' }
                                        : { prefillCategoryId: existing.categoryId }),
                                      prefillLinkedTransactionId: existing.id,
                                      prefillCounterparty: existing.receivable.counterpartyName,
                                      ...(rem > 0 ? { prefillAmount: String(rem / 100) } : {}),
                                    },
                                  });
                                }}
                              />
                            </View>
                            <View className="flex-1">
                              <Button
                                label="Write Off"
                                size="sm"
                                variant="secondary"
                                leftIcon={<Ban size={14} color={palette.foreground} />}
                                onPress={() => setConfirmWriteOff(true)}
                              />
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </Card>
                    );
                  })()
                ) : null}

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
                        autoFocus={!isEditing && !prefill && !readOnly}
                        placeholder="0.00"
                        placeholderTextColor={palette.mutedForeground}
                        keyboardType="decimal-pad"
                        returnKeyType={
                          type === 'advance' && advanceDirection !== 'given' ? 'done' : 'next'
                        }
                        submitBehavior={
                          type === 'advance' && advanceDirection !== 'given'
                            ? 'blurAndSubmit'
                            : 'submit'
                        }
                        onSubmitEditing={() => {
                          if (type !== 'advance') {
                            notesInputRef.current?.focus();
                          } else if (advanceDirection === 'given') {
                            advanceCounterpartyInputRef.current?.focus();
                          }
                        }}
                        style={{ color: palette.foreground, textAlign: 'center' }}
                        className="min-w-[68px] text-[24px] font-bold"
                      />
                    </Pressable>
                  </View>

                  {type !== 'advance' ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-medium">
                        Notes *
                      </Text>
                      <View className="min-h-[44px] flex-row items-center rounded-xl border border-input bg-muted px-3">
                        <TextInput
                          ref={notesInputRef}
                          value={notesInput}
                          onChangeText={setNotesInput}
                          editable={!readOnly}
                          placeholder="Transaction for?"
                          placeholderTextColor={palette.mutedForeground}
                          returnKeyType="done"
                          submitBehavior="blurAndSubmit"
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
                  ) : null}

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Transaction Type
                    </Text>
                    <SegmentedControl<ExpenseType>
                      accessibilityLabel="Transaction type"
                      variant="tiles"
                      columns={3}
                      value={type}
                      disabled={readOnly || isParentLocked}
                      onChange={(nextType) => {
                        const prevType = type;
                        setType(nextType);
                        if (nextType === 'advance') {
                          const currentCat = categories.find((c) => c.id === effectiveCategoryId);
                          if (
                            !currentCat ||
                            currentCat.kind !== 'advance' ||
                            currentCat.id === ADVANCE_CATEGORY_ID
                          ) {
                            const fallbackAdvance =
                              activeCategories.find((c) => c.id === ADVANCE_OTHER_CATEGORY_ID) ??
                              activeCategories.find((c) => c.kind === 'advance');
                            if (fallbackAdvance) {
                              setCategoryId(fallbackAdvance.id);
                            } else {
                              setCategoryId(ADVANCE_OTHER_CATEGORY_ID);
                            }
                          }
                          setSubcategoryInput('');
                          setCategoryTouched(true);
                          if (prevType !== 'advance') {
                            const inferredDir: AdvanceDirection =
                              prevType === 'income' ||
                              prevType === 'refund' ||
                              (prevType === 'investment' && investmentDirection === 'in') ||
                              (prevType === 'transfer' && transferDirection === 'in')
                                ? 'received'
                                : 'given';
                            setAdvanceDirection(inferredDir);
                            if (
                              inferredDir === 'given' &&
                              !counterpartyInput.trim() &&
                              notesInput.trim()
                            ) {
                              setCounterpartyInput(notesInput.trim().slice(0, 80));
                            }
                          }
                          return;
                        }
                        if (nextType === 'investment' && prevType !== 'investment') {
                          setInvestmentDirection(
                            prevType === 'income' ||
                              prevType === 'refund' ||
                              (prevType === 'transfer' && transferDirection === 'in') ||
                              (prevType === 'advance' && advanceDirection === 'received')
                              ? 'in'
                              : 'out',
                          );
                        }
                        const nextKind = categoryKindForExpenseType(nextType);
                        const currentCat = categories.find((c) => c.id === effectiveCategoryId);
                        if (nextType === 'transfer') {
                          setCategoryId('cat_transfer');
                          setCategoryTouched(true);
                          if (prevType !== 'transfer') {
                            setTransferDirection(
                              prevType === 'income' ||
                                prevType === 'refund' ||
                                (prevType === 'investment' && investmentDirection === 'in') ||
                                (prevType === 'advance' && advanceDirection === 'received')
                                ? 'in'
                                : 'out',
                            );
                          }
                        } else if (!currentCat || currentCat.kind !== nextKind || currentCat.id === ADVANCE_CATEGORY_ID) {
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
                        {
                          value: 'advance',
                          label: 'Advance',
                          renderIcon: (selected) => (
                            <HandCoins
                              size={16}
                              color={selected ? palette.primary : palette.mutedForeground}
                            />
                          ),
                        },
                      ]}
                    />
                    {isParentLocked ? (
                      <View className="mt-1 flex-row items-center gap-2 rounded-xl border border-border px-3 py-2">
                        <Info size={14} color={palette.mutedForeground} />
                        <Text variant="caption" className="flex-1 text-muted-foreground">
                          Type locked while linked repayments or a write-off exist.
                        </Text>
                      </View>
                    ) : null}
                  </View>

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

                  {type !== 'advance' && subcategoryOptions.length > 0 ? (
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

                  {type === 'refund' ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-medium">
                        Link to Shared Expense (optional)
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Select open shared expense to settle"
                        disabled={readOnly}
                        onPress={() => setShowLinkSharedPicker(true)}
                        className="min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                      >
                        <Users size={16} color={palette.primary} />
                        <View className="flex-1">
                          <Text
                            variant="body"
                            numberOfLines={1}
                            className={
                              selectedLinkedSharedExpense
                                ? 'font-medium text-foreground'
                                : 'text-muted-foreground'
                            }
                          >
                            {selectedLinkedSharedExpense
                              ? `${selectedLinkedSharedExpense.categoryName} · ${selectedLinkedSharedExpense.receivable.counterpartyName} · ${formatDisplayDate(selectedLinkedSharedExpense.transactionDate)}`
                              : 'Unlinked (reduces category spend)'}
                          </Text>
                          {selectedLinkedSharedExpense ? (
                            <Text variant="caption" tabular>
                              {`Remaining: ${formatPaise(computeReceivableRemainingPaise(selectedLinkedSharedExpense.receivable), { round: true })}`}
                            </Text>
                          ) : null}
                        </View>
                        {!readOnly && linkedSharedExpenseId ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Clear linked shared expense"
                            hitSlop={8}
                            onPress={() => setLinkedSharedExpenseId(null)}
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

                  {type === 'investment' ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-medium">
                        Direction
                      </Text>
                      <SegmentedControl<InvestmentDirection>
                        accessibilityLabel="Investment direction"
                        value={investmentDirection}
                        disabled={readOnly}
                        onChange={setInvestmentDirection}
                        options={[
                          {
                            value: 'out',
                            label: 'Sent',
                            renderIcon: (selected) => (
                              <ArrowUpRight
                                size={14}
                                color={selected ? palette.primary : palette.mutedForeground}
                              />
                            ),
                          },
                          {
                            value: 'in',
                            label: 'Received',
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

                  {type === 'transfer' ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-medium">
                        Direction
                      </Text>
                      <SegmentedControl<TransferDirection>
                        accessibilityLabel="Direction"
                        value={transferDirection}
                        disabled={readOnly}
                        onChange={setTransferDirection}
                        options={[
                          {
                            value: 'out',
                            label: 'Sent',
                            renderIcon: (selected) => (
                              <ArrowUpRight
                                size={14}
                                color={selected ? palette.primary : palette.mutedForeground}
                              />
                            ),
                          },
                          {
                            value: 'in',
                            label: 'Received',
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

                  {type === 'advance' ? (
                    <>
                      <View className="gap-1">
                        <Text variant="caption" className="font-medium">
                          Direction
                        </Text>
                        <SegmentedControl<AdvanceDirection>
                          accessibilityLabel="Direction"
                          value={advanceDirection}
                          disabled={readOnly || isParentLocked}
                          onChange={(dir) => {
                            setAdvanceDirection(dir);
                            if (dir === 'given' && !counterpartyInput.trim() && notesInput.trim()) {
                              setCounterpartyInput(notesInput.trim().slice(0, 80));
                            }
                          }}
                          options={[
                            {
                              value: 'given',
                              label: 'Sent',
                              renderIcon: (selected) => (
                                <ArrowUpRight
                                  size={14}
                                  color={selected ? palette.primary : palette.mutedForeground}
                                />
                              ),
                            },
                            {
                              value: 'received',
                              label: 'Received',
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

                      {advanceDirection === 'given' ? (
                        <View className="gap-1.5">
                          <Text variant="caption" className="font-medium">
                            Counterparty Name *
                          </Text>
                          <View className="min-h-[44px] flex-row items-center rounded-xl border border-input bg-muted px-3">
                            <TextInput
                              ref={advanceCounterpartyInputRef}
                              value={counterpartyInput}
                              onChangeText={setCounterpartyInput}
                              editable={!readOnly}
                              maxLength={80}
                              placeholder="Friend or person name..."
                              placeholderTextColor={palette.mutedForeground}
                              returnKeyType="done"
                              submitBehavior="blurAndSubmit"
                              style={{ color: palette.foreground }}
                              className="flex-1 py-2 text-[15px]"
                            />
                            {!readOnly && counterpartyInput.length > 0 ? (
                              <Pressable onPress={() => setCounterpartyInput('')} className="p-1">
                                <X size={16} color={palette.mutedForeground} />
                              </Pressable>
                            ) : null}
                          </View>

                          {!readOnly &&
                          counterpartyInput.trim().length === 0 &&
                          recentCounterparties.length > 0 ? (
                            <View className="flex-row flex-wrap items-center gap-1.5 pt-0.5">
                              <Text variant="caption" className="text-muted-foreground">
                                Recent:
                              </Text>
                              {recentCounterparties.map((name) => (
                                <Pressable
                                  key={name}
                                  accessibilityRole="button"
                                  onPress={() => setCounterpartyInput(name)}
                                  className="active:opacity-75"
                                >
                                  <Badge label={name} variant="default" className="px-2.5 py-0.5" />
                                </Pressable>
                              ))}
                            </View>
                          ) : null}
                        </View>
                      ) : (
                        <View className="gap-1">
                          <Text variant="caption" className="font-medium">
                            Link to Advance (optional)
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Select open advance to settle"
                            disabled={readOnly}
                            onPress={() => setShowLinkAdvancePicker(true)}
                            className="min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80"
                          >
                            <HandCoins size={16} color={palette.primary} />
                            <View className="flex-1">
                              <Text
                                variant="body"
                                numberOfLines={1}
                                className={
                                  selectedLinkedAdvance
                                    ? 'font-medium text-foreground'
                                    : 'text-muted-foreground'
                                }
                              >
                                {selectedLinkedAdvance
                                  ? `${selectedLinkedAdvance.receivable.counterpartyName} · ${formatDisplayDate(selectedLinkedAdvance.transactionDate)}`
                                  : 'Unlinked (standalone advance return)'}
                              </Text>
                              {selectedLinkedAdvance ? (
                                <Text variant="caption" tabular>
                                  {`Remaining: ${formatPaise(computeReceivableRemainingPaise(selectedLinkedAdvance.receivable), { round: true })}`}
                                </Text>
                              ) : null}
                            </View>
                            {!readOnly && linkedAdvanceId ? (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Clear linked advance"
                                hitSlop={8}
                                onPress={() => setLinkedAdvanceId(null)}
                                className="p-0.5"
                              >
                                <X size={16} color={palette.mutedForeground} />
                              </Pressable>
                            ) : !readOnly ? (
                              <ChevronRight size={17} color={palette.mutedForeground} />
                            ) : null}
                          </Pressable>
                        </View>
                      )}
                    </>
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
                      {isReviewingDraft ? 'Payment Source *' : 'Payment Source (optional)'}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Select payment source"
                      disabled={readOnly}
                      onPress={() => {
                        setPickerTarget('manual');
                        setShowSourcePicker(true);
                      }}
                      className={
                        isReviewingDraft && hasUnassignedSource
                          ? 'min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-warning/60 bg-warning/10 px-3 py-1.5 active:opacity-80'
                          : 'min-h-[44px] flex-row items-center gap-2.5 rounded-xl border border-input bg-muted px-3 py-1.5 active:opacity-80'
                      }
                    >
                      <BankBadge
                        name={selectedSource?.friendlyName ?? 'Other'}
                        institutionName={selectedSource?.institutionName}
                        sourceType={selectedSource?.sourceType}
                        size="sm"
                      />
                      <Text
                        variant="body"
                        numberOfLines={1}
                        className={
                          isReviewingDraft && hasUnassignedSource
                            ? 'flex-1 font-medium text-warning'
                            : 'flex-1 font-medium'
                        }
                      >
                        {isReviewingDraft && hasUnassignedSource
                          ? 'Select a payment source'
                          : (selectedSource?.friendlyName ?? 'Other')}
                      </Text>
                      {!readOnly ? (
                        <ChevronRight
                          size={17}
                          color={
                            isReviewingDraft && hasUnassignedSource
                              ? palette.warning
                              : palette.mutedForeground
                          }
                        />
                      ) : null}
                    </Pressable>
                    {isReviewingDraft && hasUnassignedSource ? (
                      <Text variant="caption" className="text-warning">
                        Required before approving — choose a configured card, bank account, or Cash.
                      </Text>
                    ) : null}
                  </View>

                  <View className="gap-1">
                    <Text variant="caption" className="font-medium">
                      Description (optional)
                    </Text>
                    <View className="min-h-[88px] flex-row items-start rounded-xl border border-input bg-muted px-3 py-2">
                      <TextInput
                        value={descriptionInput}
                        onChangeText={setDescriptionInput}
                        editable={!readOnly}
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                        maxLength={240}
                        placeholder="Add extra context or memo..."
                        placeholderTextColor={palette.mutedForeground}
                        style={{ color: palette.foreground, minHeight: 72 }}
                        className="flex-1 text-[15px] leading-5"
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

                  {!readOnly && type !== 'advance' && selectedCategory ? (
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
                            : `Enter notes above to auto-map to ${selectedCategory.name}`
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

                  {type === 'expense' ? (
                    <>
                      <Separator />
                      <View className="gap-2">
                        <ListRow
                          icon={<Users size={17} color={palette.primary} />}
                          iconContainer
                          title="Shared Expense"
                          subtitle="Track others' share in Receivables"
                          rightSlot={
                            <Toggle
                              accessibilityLabel="Toggle shared expense"
                              value={isSharedExpense}
                              disabled={readOnly || (isSharedExpense && isParentLocked)}
                              onValueChange={(next) => {
                                setIsSharedExpense(next);
                                if (!next) {
                                  setExpectedBackInput('');
                                }
                              }}
                            />
                          }
                        />

                        {isSharedExpense && isParentLocked ? (
                          <View className="flex-row items-center gap-2 rounded-xl border border-border px-3 py-2">
                            <Info size={14} color={palette.mutedForeground} />
                            <Text variant="caption" className="flex-1 text-muted-foreground">
                              Shared toggle locked while linked refunds or a write-off exist.
                            </Text>
                          </View>
                        ) : null}

                        {isSharedExpense ? (
                          <View className="gap-2.5">
                            <View className="gap-1.5">
                              <Text variant="caption" className="font-medium">
                                Counterparty / Group Name *
                              </Text>
                              <View className="min-h-[44px] flex-row items-center rounded-xl border border-input bg-muted px-3">
                                <TextInput
                                  value={counterpartyInput}
                                  onChangeText={setCounterpartyInput}
                                  editable={!readOnly}
                                  maxLength={80}
                                  placeholder="Friend, roommate, or group..."
                                  placeholderTextColor={palette.mutedForeground}
                                  returnKeyType="next"
                                  submitBehavior="submit"
                                  onSubmitEditing={() => expectedBackInputRef.current?.focus()}
                                  style={{ color: palette.foreground }}
                                  className="flex-1 py-2 text-[15px]"
                                />
                                {!readOnly && counterpartyInput.length > 0 ? (
                                  <Pressable onPress={() => setCounterpartyInput('')} className="p-1">
                                    <X size={16} color={palette.mutedForeground} />
                                  </Pressable>
                                ) : null}
                              </View>

                              {!readOnly &&
                              counterpartyInput.trim().length === 0 &&
                              recentCounterparties.length > 0 ? (
                                <View className="flex-row flex-wrap items-center gap-1.5 pt-0.5">
                                  <Text variant="caption" className="text-muted-foreground">
                                    Recent:
                                  </Text>
                                  {recentCounterparties.map((name) => (
                                    <Pressable
                                      key={name}
                                      accessibilityRole="button"
                                      onPress={() => setCounterpartyInput(name)}
                                      className="active:opacity-75"
                                    >
                                      <Badge label={name} variant="default" className="px-2.5 py-0.5" />
                                    </Pressable>
                                  ))}
                                </View>
                              ) : null}
                            </View>

                            <View className="gap-1.5">
                              <Text variant="caption" className="font-medium">
                                Expected Back *
                              </Text>
                              <View className="min-h-[44px] flex-row items-center rounded-xl border border-input bg-muted px-3">
                                <Text variant="body" className="mr-1 text-muted-foreground">
                                  ₹
                                </Text>
                                <TextInput
                                  ref={expectedBackInputRef}
                                  value={expectedBackInput}
                                  onChangeText={setExpectedBackInput}
                                  editable={!readOnly}
                                  placeholder="0.00"
                                  placeholderTextColor={palette.mutedForeground}
                                  keyboardType="decimal-pad"
                                  returnKeyType="done"
                                  submitBehavior="blurAndSubmit"
                                  style={{ color: palette.foreground }}
                                  className="flex-1 py-2 text-[15px]"
                                />
                                {!readOnly && expectedBackInput.length > 0 ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="Clear expected back amount"
                                    onPress={() => setExpectedBackInput('')}
                                    className="p-1"
                                  >
                                    <X size={16} color={palette.mutedForeground} />
                                  </Pressable>
                                ) : null}
                              </View>

                              {parsedAmountPreviewPaise > 0 && parsedExpectedBackPaise > 0 ? (
                                parsedExpectedBackPaise < parsedAmountPreviewPaise ? (
                                  <View className="-mt-0.5 flex-row items-start justify-between">
                                    <View className="gap-0.5">
                                      <Text variant="caption" className="text-muted-foreground">
                                        Your Share
                                      </Text>
                                      <Text
                                        variant="body"
                                        tabular
                                        className="font-medium text-foreground"
                                      >
                                        {formatPaise(
                                          parsedAmountPreviewPaise - parsedExpectedBackPaise,
                                          { round: true },
                                        )}
                                      </Text>
                                    </View>
                                    <View className="items-end gap-0.5">
                                      <Text variant="caption" className="text-muted-foreground">
                                        To Recover
                                      </Text>
                                      <Text
                                        variant="body"
                                        tabular
                                        className="font-medium text-foreground"
                                      >
                                        {formatPaise(parsedExpectedBackPaise, {
                                          round: true,
                                        })}
                                      </Text>
                                    </View>
                                  </View>
                                ) : (
                                  <Text variant="caption" className="text-destructive">
                                    Expected back must be less than total amount.
                                  </Text>
                                )
                              ) : null}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    </>
                  ) : null}
                  {!isEditing && sourceSmsInput.trim().length > 0 ? (
                    <View className="gap-1">
                      <View className="flex-row items-center justify-between gap-2">
                        <View className="flex-row items-center gap-1">
                          <Text variant="caption" className="font-medium">
                            Source SMS
                          </Text>
                          <InfoTip
                            title="Source SMS"
                            message="Read-only original bank SMS shown while reviewing or pasting. Never saved on the confirmed transaction."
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
                        sourceType: parsedPaste.sourceType,
                        cardLastFour: parsedPaste.cardLastFour,
                        investmentDirection: parsedPaste.investmentDirection ?? null,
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

        {mode === 'manual' && !readOnly ? (
          <View className="flex-row gap-2.5 border-t border-border bg-card px-4 py-3">
            {isEditing ? (
              <Button
                label="Delete"
                variant="destructive"
                disabled={isSaving || removeMutation.isPending}
                leftIcon={<Trash2 size={15} color={palette.destructiveForeground} />}
                onPress={() => setConfirmDelete(true)}
                className="flex-1"
              />
            ) : !isReviewingDraft ? (
              <Button
                label="Save & New"
                variant="secondary"
                disabled={isSaving}
                loading={isSaving && saveIntent === 'add_new'}
                leftIcon={<Plus size={15} color={palette.foreground} />}
                onPress={() => void handleSaveManual({ addAnother: true })}
                className="flex-1 px-3"
              />
            ) : null}
            <Button
              label={
                isReviewingDraft
                  ? isSaving
                    ? 'Approving...'
                    : 'Approve'
                  : isSaving && saveIntent !== 'add_new'
                    ? 'Saving...'
                    : 'Save'
              }
              disabled={isSaving}
              loading={isSaving && saveIntent !== 'add_new'}
              leftIcon={<Check size={15} color={palette.primaryForeground} />}
              onPress={() => void handleSaveManual({ addAnother: false })}
              className="flex-1"
            />
          </View>
        ) : null}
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
                    const pasteSmsBody = pastedSms.trim();
                    return {
                      ...prev,
                      type: nextType,
                      investmentDirection:
                        nextType === 'investment'
                          ? (prev.investmentDirection ??
                            (pasteSmsBody ? parseSmsCashFlowDirection(pasteSmsBody) : null) ??
                            (prev.type === 'income' || prev.type === 'refund' ? 'in' : 'out'))
                          : null,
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
        excludeOther={isReviewingDraft || pickerTarget === 'paste'}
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
          setFormError(null);
          setShowSourcePicker(false);
        }}
      />

      <BottomSheet
        visible={showLinkAdvancePicker}
        onClose={() => {
          setShowLinkAdvancePicker(false);
          setLinkAdvanceSearch('');
        }}
        title="Link to Advance"
      >
        {openAdvanceCandidates.length > 0 ? (
          <View className="mb-2 min-h-[42px] flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3">
            <Search size={15} color={palette.mutedForeground} />
            <TextInput
              value={linkAdvanceSearch}
              onChangeText={setLinkAdvanceSearch}
              placeholder="Search by name, date, or amount..."
              placeholderTextColor={palette.mutedForeground}
              style={{ color: palette.foreground }}
              className="flex-1 py-2 text-[14px]"
            />
            {linkAdvanceSearch.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear advance search"
                onPress={() => setLinkAdvanceSearch('')}
                className="p-1"
              >
                <X size={15} color={palette.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <ListRow
          title="Unlinked (standalone)"
          subtitle="Record return without linking to an open advance"
          rightSlot={
            linkedAdvanceId === null ? <Check size={17} color={palette.primary} /> : undefined
          }
          onPress={() => {
            setLinkedAdvanceId(null);
            setLinkAdvanceSearch('');
            setShowLinkAdvancePicker(false);
          }}
        />
        {(() => {
          const queryLower = linkAdvanceSearch.trim().toLowerCase();
          const filteredCandidates = queryLower
            ? openAdvanceCandidates.filter((adv) => {
                const rem = computeReceivableRemainingPaise(adv.receivable);
                const haystack = [
                  adv.receivable.counterpartyName,
                  adv.transactionDate,
                  formatDisplayDate(adv.transactionDate),
                  String(Math.round(adv.receivable.expectedAmountPaise / 100)),
                  String(Math.round(rem / 100)),
                ]
                  .join(' ')
                  .toLowerCase();
                return haystack.includes(queryLower);
              })
            : openAdvanceCandidates;

          if (openAdvanceCandidates.length === 0) {
            return (
              <>
                <Separator />
                <Text variant="caption" className="py-2">
                  No open advances found.
                </Text>
              </>
            );
          }

          if (filteredCandidates.length === 0) {
            return (
              <>
                <Separator />
                <Text variant="caption" className="py-2">
                  No matching open advances.
                </Text>
              </>
            );
          }

          return filteredCandidates.map((adv) => {
            const baseRemaining = computeReceivableRemainingPaise(adv.receivable);
            const effectiveRemaining =
              existing?.type === 'advance' && existing.linkedTransactionId === adv.id
                ? baseRemaining + existing.amountPaise
                : baseRemaining;
            const exceeds =
              parsedAmountPreviewPaise > 0 && parsedAmountPreviewPaise > effectiveRemaining;
            return (
              <React.Fragment key={adv.id}>
                <Separator />
                <ListRow
                  title={adv.receivable.counterpartyName}
                  subtitle={
                    exceeds
                      ? `Remaining ${formatPaise(effectiveRemaining, { round: true })} (amount exceeds balance)`
                      : `${formatDisplayDate(adv.transactionDate)} · Remaining ${formatPaise(effectiveRemaining, { round: true })} of ${formatPaise(adv.receivable.expectedAmountPaise, { round: true })}`
                  }
                  className={exceeds ? 'opacity-50' : undefined}
                  rightSlot={
                    linkedAdvanceId === adv.id ? (
                      <Check size={17} color={palette.primary} />
                    ) : !exceeds ? (
                      <ChevronRight size={16} color={palette.mutedForeground} />
                    ) : undefined
                  }
                  onPress={
                    exceeds
                      ? undefined
                      : () => {
                          setLinkedAdvanceId(adv.id);
                          setLinkAdvanceSearch('');
                          if (
                            categoryId === ADVANCE_OTHER_CATEGORY_ID &&
                            adv.categoryId !== ADVANCE_CATEGORY_ID &&
                            activeCategories.some(
                              (c) => c.id === adv.categoryId && c.kind === 'advance',
                            )
                          ) {
                            setCategoryId(adv.categoryId);
                          }
                          if (!notesInput.trim()) {
                            setNotesInput(adv.receivable.counterpartyName);
                          }
                          setShowLinkAdvancePicker(false);
                        }
                  }
                />
              </React.Fragment>
            );
          });
        })()}
      </BottomSheet>

      <BottomSheet
        visible={showLinkSharedPicker}
        onClose={() => {
          setShowLinkSharedPicker(false);
          setLinkSharedSearch('');
        }}
        title="Link to Shared Expense"
      >
        {openSharedExpenseCandidates.length > 0 ? (
          <View className="mb-2 min-h-[42px] flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3">
            <Search size={15} color={palette.mutedForeground} />
            <TextInput
              value={linkSharedSearch}
              onChangeText={setLinkSharedSearch}
              placeholder="Search by counterparty, category, date, or amount..."
              placeholderTextColor={palette.mutedForeground}
              style={{ color: palette.foreground }}
              className="flex-1 py-2 text-[14px]"
            />
            {linkSharedSearch.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear shared expense search"
                onPress={() => setLinkSharedSearch('')}
                className="p-1"
              >
                <X size={15} color={palette.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <ListRow
          title="Unlinked (standalone refund)"
          subtitle="Reduces category spend without linking to a shared expense"
          rightSlot={
            linkedSharedExpenseId === null ? <Check size={17} color={palette.primary} /> : undefined
          }
          onPress={() => {
            setLinkedSharedExpenseId(null);
            setLinkSharedSearch('');
            setShowLinkSharedPicker(false);
          }}
        />
        {(() => {
          const queryLower = linkSharedSearch.trim().toLowerCase();
          const filteredCandidates = queryLower
            ? openSharedExpenseCandidates.filter((exp) => {
                const rem = computeReceivableRemainingPaise(exp.receivable);
                const haystack = [
                  exp.receivable.counterpartyName,
                  exp.categoryName,
                  exp.merchant ?? '',
                  exp.transactionDate,
                  formatDisplayDate(exp.transactionDate),
                  String(Math.round(exp.receivable.expectedAmountPaise / 100)),
                  String(Math.round(rem / 100)),
                ]
                  .join(' ')
                  .toLowerCase();
                return haystack.includes(queryLower);
              })
            : openSharedExpenseCandidates;

          if (openSharedExpenseCandidates.length === 0) {
            return (
              <>
                <Separator />
                <Text variant="caption" className="py-2">
                  No open shared expenses found.
                </Text>
              </>
            );
          }

          if (filteredCandidates.length === 0) {
            return (
              <>
                <Separator />
                <Text variant="caption" className="py-2">
                  No matching open shared expenses.
                </Text>
              </>
            );
          }

          return filteredCandidates.map((exp) => {
            const baseRemaining = computeReceivableRemainingPaise(exp.receivable);
            const effectiveRemaining =
              existing?.type === 'refund' && existing.linkedTransactionId === exp.id
                ? baseRemaining + existing.amountPaise
                : baseRemaining;
            const exceeds =
              parsedAmountPreviewPaise > 0 && parsedAmountPreviewPaise > effectiveRemaining;
            return (
              <React.Fragment key={exp.id}>
                <Separator />
                <ListRow
                  title={`${exp.categoryName} · ${exp.receivable.counterpartyName}`}
                  subtitle={
                    exceeds
                      ? `Remaining ${formatPaise(effectiveRemaining, { round: true })} (amount exceeds balance)`
                      : `${formatDisplayDate(exp.transactionDate)} · Remaining ${formatPaise(effectiveRemaining, { round: true })} of ${formatPaise(exp.receivable.expectedAmountPaise, { round: true })}`
                  }
                  className={exceeds ? 'opacity-50' : undefined}
                  rightSlot={
                    linkedSharedExpenseId === exp.id ? (
                      <Check size={17} color={palette.primary} />
                    ) : !exceeds ? (
                      <ChevronRight size={16} color={palette.mutedForeground} />
                    ) : undefined
                  }
                  onPress={
                    exceeds
                      ? undefined
                      : () => {
                          setLinkedSharedExpenseId(exp.id);
                          setCategoryId(exp.categoryId);
                          setSubcategoryInput(exp.subcategory ?? '');
                          setCategoryTouched(true);
                          if (!notesInput.trim()) {
                            setNotesInput(exp.receivable.counterpartyName);
                          }
                          setLinkSharedSearch('');
                          setShowLinkSharedPicker(false);
                        }
                  }
                />
              </React.Fragment>
            );
          });
        })()}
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
            void removeMutation
              .mutateAsync(existing.id)
              .then(() => {
                setConfirmDelete(false);
                router.back();
              })
              .catch((err) => {
                setConfirmDelete(false);
                setFormError(
                  err instanceof Error ? err.message : 'Unable to delete transaction.',
                );
              });
          }
        }}
      />

      <ConfirmDialog
        visible={confirmWriteOff}
        title="Write off remaining balance?"
        description={
          existing && isReceivableParentTransaction(existing)
            ? `Write off ${formatPaise(computeReceivableRemainingPaise(existing.receivable), { round: true })} owed by ${existing.receivable.counterpartyName}? This settles the receivable and records the loss in this month's Cash Flow without creating a bank/cash transaction.`
            : ''
        }
        confirmLabel={writeOffMutation.isPending ? 'Writing Off...' : 'Write Off'}
        destructive
        onCancel={() => setConfirmWriteOff(false)}
        onConfirm={() => {
          if (existing) {
            void writeOffMutation
              .mutateAsync(existing.id)
              .then(() => {
                setConfirmWriteOff(false);
                router.back();
              })
              .catch((err) => {
                setConfirmWriteOff(false);
                setFormError(
                  err instanceof Error ? err.message : 'Unable to write off receivable.',
                );
              });
          }
        }}
      />
    </SafeAreaView>
  );
}
