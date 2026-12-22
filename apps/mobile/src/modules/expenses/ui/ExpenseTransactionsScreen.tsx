import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Filter,
  Layers,
  List,
  MessageSquareText,
  Receipt,
  RefreshCw,
  Search,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import { useResetOnTabPress } from '@/components/shell';
import {
  AmountText,
  Badge,
  BottomSheet,
  Button,
  Card,
  FloatingActionButton,
  SectionCard,
  Separator,
  TabBar,
  TabContent,
  Text,
} from '@/components/ui';
import {
  getSmsPermissionStatus,
  isSmsIngestionSupported,
  requestSmsReadPermission,
} from '@/core/sms';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, generateId } from '@/core/utils';

import {
  buildMonthRange,
  buildMonthWindow,
  buildTransaction,
  type CategoryKind,
  computeCategoryRolloverReport,
  type EntryMethod,
  EXPENSE_SCHEMA_VERSION,
  type ExpenseType,
  formatLocalDateIso,
  groupExpensesByDate,
  isReceivableParentTransaction,
  isUnassignedPaymentSource,
  matchesTransactionSearch,
  type MonthRange,
  parseSmsCashFlowDirection,
  type ReceivableStatus,
  resolveExpenseTypeForCategory,
  type SmsDraft,
} from '../domain';
import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  usePaymentSources,
  useSmsReviewQueue,
} from '../hooks';

import {
  CategoriesBreakdownTab,
  type CategoryDrilldown,
  resolveInitialCategoryDrilldown,
} from './CategoriesBreakdownTab';
import { CategoryPickerSheet } from './CategoryPickerSheet';
import { MonthRangeSwitcher } from './MonthSwitcher';
import { PaymentSourcePickerSheet } from './PaymentSourcePickerSheet';
import { SmsDraftReviewRow } from './SmsDraftReviewRow';
import { TransactionRow } from './TransactionRow';

type TransactionsTab = 'transactions' | 'categories' | 'review';
type TypeFilter = 'all' | ExpenseType;
const TAB_ORDER: readonly TransactionsTab[] = ['transactions', 'categories', 'review'];

function parseInitialTab(raw: string | string[] | undefined): TransactionsTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'categories' || val === 'review') {
    return val;
  }
  return 'transactions';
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

export function ExpenseTransactionsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; categoryId?: string; ts?: string }>();
  const { palette } = useTheme();
  const { userUid, permission, canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const paramTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const paramCategoryId = Array.isArray(params.categoryId)
    ? params.categoryId[0]
    : params.categoryId;
  const paramTs = Array.isArray(params.ts) ? params.ts[0] : params.ts;
  const paramTabKey = paramTab ? `${paramTab}:${paramCategoryId ?? ''}:${paramTs ?? ''}` : undefined;
  const [activeTab, setActiveTab] = useState<TransactionsTab>(() => parseInitialTab(paramTab));
  const [lastParamTabKey, setLastParamTabKey] = useState<string | undefined>(paramTabKey);
  const [categoryDrilldown, setCategoryDrilldown] = useState<CategoryDrilldown>(() =>
    resolveInitialCategoryDrilldown(paramCategoryId),
  );
  if (paramTab && paramTabKey !== lastParamTabKey) {
    setLastParamTabKey(paramTabKey);
    setActiveTab(parseInitialTab(paramTab));
    setCategoryDrilldown(resolveInitialCategoryDrilldown(paramCategoryId));
  }

  useResetOnTabPress(() => {
    setActiveTab('transactions');
    setCategoryDrilldown(null);
  });

  useEffect(() => {
    if (activeTab !== 'categories' || !categoryDrilldown) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setCategoryDrilldown(null);
      return true;
    });
    return () => sub.remove();
  }, [activeTab, categoryDrilldown]);
  const [selectedRange, setSelectedRange] = useState<MonthRange>(() =>
    buildMonthRange(currentMonth),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [receivableStatusFilter, setReceivableStatusFilter] = useState<
    ReceivableStatus | 'open' | null
  >(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [entryFilter, setEntryFilter] = useState<EntryMethod | null>(null);
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewInfo, setReviewInfo] = useState<string | null>(null);
  const [approvingHash, setApprovingHash] = useState<string | null>(null);
  const [categoryPickerDraft, setCategoryPickerDraft] = useState<SmsDraft | null>(null);
  const [sourcePickerDraft, setSourcePickerDraft] = useState<SmsDraft | null>(null);

  const expensesQuery = useExpensesRange(selectedRange.startDate, selectedRange.endDate);
  const allExpensesQuery = useExpensesRange();
  const budgetsQuery = useBudgetConfig();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const smsQueue = useSmsReviewQueue();

  const rollover = useMemo(
    () =>
      computeCategoryRolloverReport(
        expensesQuery.data ?? [],
        budgetsQuery.data ?? null,
        categories,
        selectedRange.monthCount,
      ),
    [budgetsQuery.data, categories, expensesQuery.data, selectedRange.monthCount],
  );

  const settledReceivableParentIds = useMemo(
    () =>
      new Set(
        (allExpensesQuery.data ?? [])
          .filter(
            (tx) =>
              tx.deletedAt === null &&
              isReceivableParentTransaction(tx) &&
              tx.receivable.status === 'settled',
          )
          .map((tx) => tx.id),
      ),
    [allExpensesQuery.data],
  );

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories],
  );
  const sourceById = useMemo(
    () => new Map(paymentSources.map((src) => [src.id, src])),
    [paymentSources],
  );

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    ((typeFilter === 'advance' || typeFilter === 'expense') && receivableStatusFilter ? 1 : 0) +
    (categoryFilter ? 1 : 0) +
    (sourceFilter ? 1 : 0) +
    (entryFilter ? 1 : 0);

  const filteredExpenses = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    return (expensesQuery.data ?? []).filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) {
        return false;
      }
      if ((typeFilter === 'advance' || typeFilter === 'expense') && receivableStatusFilter) {
        if (!isReceivableParentTransaction(item)) {
          return false;
        }
        const status = item.receivable.status;
        if (receivableStatusFilter === 'open') {
          if (status !== 'pending' && status !== 'partial') {
            return false;
          }
        } else if (status !== receivableStatusFilter) {
          return false;
        }
      }
      if (categoryFilter && item.categoryId !== categoryFilter) {
        return false;
      }
      if (sourceFilter && (item.paymentSourceId ?? 'src_other') !== sourceFilter) {
        return false;
      }
      if (entryFilter && item.entryMethod !== entryFilter) {
        return false;
      }
      if (
        queryLower.length > 0 &&
        !matchesTransactionSearch(item, searchQuery, {
          categoryName: categoryById.get(item.categoryId)?.name,
          paymentSourceName: item.paymentSourceId
            ? sourceById.get(item.paymentSourceId)?.friendlyName
            : undefined,
        })
      ) {
        return false;
      }
      return true;
    });
  }, [
    categoryById,
    categoryFilter,
    entryFilter,
    expensesQuery.data,
    receivableStatusFilter,
    searchQuery,
    sourceById,
    sourceFilter,
    typeFilter,
  ]);

  const groupedByDate = useMemo(() => groupExpensesByDate(filteredExpenses), [filteredExpenses]);

  const handleScanSms = async () => {
    setReviewError(null);
    setReviewInfo(null);

    if (!isSmsIngestionSupported()) {
      setReviewError('On-device SMS scanning is only supported on Android builds.');
      return;
    }

    const status = getSmsPermissionStatus();
    if (status !== 'granted') {
      const nextStatus = await requestSmsReadPermission(permission);
      if (nextStatus !== 'granted') {
        setReviewError(
          'SMS permission was not granted. Enable SMS under Expense Settings → SMS Detection or use Paste SMS.',
        );
        return;
      }
    }

    try {
      const result = await smsQueue.scanNow();
      setReviewInfo(
        result.addedCount > 0
          ? `Found ${result.addedCount} new ${result.addedCount === 1 ? 'transaction' : 'transactions'} from bank SMS.`
          : result.refreshedCount > 0
            ? `Refreshed ${result.refreshedCount} pending ${result.refreshedCount === 1 ? 'draft' : 'drafts'} with latest payment sources & rules.`
            : 'No new bank transactions found in recent SMS.',
      );
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'SMS scan failed.');
    }
  };

  const handleApproveDraft = async (draft: SmsDraft) => {
    if (!canWrite) {
      return;
    }
    if (isUnassignedPaymentSource(draft.paymentSourceId, draft.sourceType)) {
      setReviewError('Select a valid payment source before approving this draft.');
      setSourcePickerDraft(draft);
      return;
    }
    setReviewError(null);
    const targetCategory =
      categories.find((c) => c.id === draft.categoryId) ??
      categories.find((c) =>
        draft.type === 'income'
          ? c.id === 'cat_other_income'
          : draft.type === 'investment'
            ? c.id === 'cat_inv_other'
            : draft.type === 'transfer'
              ? c.id === 'cat_transfer'
              : c.id === 'cat_other_expense',
      ) ??
      categories[0];

    if (!targetCategory) {
      return;
    }

    setApprovingHash(draft.smsMessageHash);
    const nowIso = new Date().toISOString();
    try {
      await smsQueue.approveDraft({
        smsMessageHash: draft.smsMessageHash,
        expense: buildTransaction({
          id: generateId(),
          createdByUid: userUid,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
          amountPaise: draft.amountPaise,
          type: draft.type,
          categoryId: targetCategory.id,
          categoryName: targetCategory.name,
          subcategory: draft.subcategory ?? null,
          merchant: draft.merchant ?? null,
          notes: draft.merchant,
          description: draft.description ?? null,
          transactionDate: draft.transactionDate,
          transactionAt: draft.receivedAt,
          investmentDirection:
            draft.type === 'investment' ? (draft.investmentDirection ?? 'out') : undefined,
          transferDirection: draft.type === 'transfer' ? (draft.transferDirection ?? null) : null,
          paymentSourceId: draft.paymentSourceId,
          paymentSourceName: draft.paymentSourceName,
          sourceType: draft.sourceType,
          cardLastFour: draft.cardLastFour,
          entryMethod: 'sms_auto',
          smsMessageHash: draft.smsMessageHash,
        }),
      });
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to approve SMS draft.');
    } finally {
      setApprovingHash(null);
    }
  };

  const handleEditDraft = (draft: SmsDraft) => {
    if (!canWrite) {
      return;
    }
    router.push({
      pathname: '/expenses/entry',
      params: {
        draftHash: draft.smsMessageHash,
        prefillAmount: String(draft.amountPaise / 100),
        prefillType: draft.type,
        prefillMerchant: draft.merchant ?? '',
        ...((draft.rawCounterparty ?? draft.merchant)
          ? { prefillRawCounterparty: draft.rawCounterparty ?? draft.merchant ?? '' }
          : {}),
        ...(draft.categoryId ? { prefillCategoryId: draft.categoryId } : {}),
        prefillDate: draft.transactionDate,
        prefillReceivedAt: draft.receivedAt,
        ...(draft.investmentDirection
          ? { prefillInvestmentDirection: draft.investmentDirection }
          : {}),
        ...(draft.transferDirection ? { prefillTransferDirection: draft.transferDirection } : {}),
        prefillSourceId: draft.paymentSourceId ?? 'src_other',
        ...(draft.cardLastFour ? { prefillLastFour: draft.cardLastFour } : {}),
        ...(draft.sourceSms ? { prefillSourceSms: draft.sourceSms } : {}),
      },
    });
  };

  const handleInlineCategorySelect = async (
    draft: SmsDraft,
    categoryId: string,
    categoryName: string,
    categoryKind: CategoryKind,
  ) => {
    setCategoryPickerDraft(null);
    setReviewError(null);
    const nextType = resolveExpenseTypeForCategory(draft.type, categoryId, categoryKind);
    const nextInvestmentDirection =
      nextType === 'investment'
        ? (draft.investmentDirection ??
          (draft.sourceSms ? parseSmsCashFlowDirection(draft.sourceSms) : null) ??
          (draft.type === 'income' || draft.type === 'refund' ? 'in' : 'out'))
        : null;
    const nextDirection =
      nextType === 'transfer'
        ? (draft.transferDirection ??
          (draft.type === 'income' || draft.type === 'refund' ? 'in' : 'out'))
        : null;
    const nextDirectionLabel = nextType === 'transfer' ? draft.transferDirectionLabel : null;
    try {
      await smsQueue.updateDraft({
        ...draft,
        type: nextType,
        categoryId,
        categoryName,
        investmentDirection: nextInvestmentDirection,
        transferDirection: nextDirection,
        transferDirectionLabel: nextDirectionLabel,
        manuallyEdited: true,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to update draft category.');
    }
  };

  const handleInlineSourceSelect = async (
    draft: SmsDraft,
    sourceId: string,
    sourceName: string,
    sourceType: SmsDraft['sourceType'],
    lastFour: string | null,
  ) => {
    setSourcePickerDraft(null);
    setReviewError(null);
    try {
      await smsQueue.updateDraft({
        ...draft,
        paymentSourceId: sourceId,
        paymentSourceName: sourceName,
        sourceType,
        cardLastFour: lastFour ?? draft.cardLastFour,
        manuallyEdited: true,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to update payment source.');
    }
  };

  if (!canRead) {
    return (
      <View className="flex-1 justify-center bg-background px-4">
        <EmptyState
          icon={<Receipt size={24} color={palette.primary} />}
          title="No access to Transactions"
          description="Ask the app administrator to verify your account access."
        />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center justify-between gap-2 border-b border-border bg-card px-4 py-1">
        <MonthRangeSwitcher
          value={selectedRange}
          currentMonth={currentMonth}
          onChange={(next) => {
            setSelectedRange(next);
            setCategoryDrilldown(null);
          }}
        />
      </View>

      <TabBar<TransactionsTab>
        accessibilityLabel="Transactions view tabs"
        value={activeTab}
        onChange={(nextTab) => {
          setActiveTab(nextTab);
          if (nextTab !== 'categories') {
            setCategoryDrilldown(null);
          }
        }}
        options={[
          { value: 'transactions', label: 'All', count: filteredExpenses.length, Icon: List },
          { value: 'categories', label: 'Categories', Icon: Layers },
          {
            value: 'review',
            label: 'In Review',
            count: smsQueue.pendingCount,
            Icon: MessageSquareText,
          },
        ]}
      />

      {activeTab === 'transactions' ? (
        <View className="gap-2.5 border-b border-border bg-card px-4 py-2">
          <View className="flex-row items-center gap-2">
              <View className="h-10 flex-1 flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3">
                <Search size={15} color={palette.mutedForeground} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search notes, type, category, source, amount..."
                  placeholderTextColor={palette.mutedForeground}
                  style={{ color: palette.foreground }}
                  className="flex-1 text-[14px]"
                  returnKeyType="search"
                />
                {searchQuery.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                    onPress={() => setSearchQuery('')}
                    className="p-1"
                  >
                    <X size={15} color={palette.mutedForeground} />
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Filter transactions"
                onPress={() => setFilterModalOpen(true)}
                className={`h-10 flex-row items-center gap-1.5 rounded-xl border px-3 active:opacity-80 ${
                  activeFilterCount > 0
                    ? 'border-primary-soft-border bg-primary-soft'
                    : 'border-border bg-muted'
                }`}
              >
                <Filter
                  size={15}
                  color={activeFilterCount > 0 ? palette.primary : palette.foreground}
                />
                {activeFilterCount > 0 ? (
                  <Text variant="caption" className="font-semibold text-primary">
                    {String(activeFilterCount)}
                  </Text>
                ) : null}
              </Pressable>
            </View>

          {activeFilterCount > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row items-center gap-1.5"
            >
              {typeFilter !== 'all' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${typeFilter} filter`}
                  onPress={() => {
                    setTypeFilter('all');
                    setReceivableStatusFilter(null);
                  }}
                  className="flex-row items-center gap-1 rounded-full border border-primary-soft-border bg-primary-soft px-2.5 py-1 active:opacity-75"
                >
                  <Text variant="caption" className="font-medium capitalize text-primary">
                    {typeFilter}
                  </Text>
                  <X size={12} color={palette.primary} />
                </Pressable>
              ) : null}
              {categoryFilter ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove category filter"
                  onPress={() => setCategoryFilter(null)}
                  className="flex-row items-center gap-1 rounded-full border border-primary-soft-border bg-primary-soft px-2.5 py-1 active:opacity-75"
                >
                  <Text variant="caption" className="font-medium text-primary">
                    {categoryById.get(categoryFilter)?.name ?? 'Category'}
                  </Text>
                  <X size={12} color={palette.primary} />
                </Pressable>
              ) : null}
              {sourceFilter ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove payment source filter"
                  onPress={() => setSourceFilter(null)}
                  className="flex-row items-center gap-1 rounded-full border border-primary-soft-border bg-primary-soft px-2.5 py-1 active:opacity-75"
                >
                  <Text variant="caption" className="font-medium text-primary">
                    {paymentSources.find((s) => s.id === sourceFilter)?.friendlyName ?? 'Source'}
                  </Text>
                  <X size={12} color={palette.primary} />
                </Pressable>
              ) : null}
              {entryFilter ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove entry method filter"
                  onPress={() => setEntryFilter(null)}
                  className="flex-row items-center gap-1 rounded-full border border-primary-soft-border bg-primary-soft px-2.5 py-1 active:opacity-75"
                >
                  <Text variant="caption" className="font-medium text-primary">
                    {entryFilter === 'sms_auto'
                      ? 'Auto SMS'
                      : entryFilter === 'sms_paste'
                        ? 'Pasted SMS'
                        : 'Manual'}
                  </Text>
                  <X size={12} color={palette.primary} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear all filters"
                onPress={() => {
                  setTypeFilter('all');
                  setReceivableStatusFilter(null);
                  setCategoryFilter(null);
                  setSourceFilter(null);
                  setEntryFilter(null);
                }}
                className="px-2 py-1 active:opacity-75"
              >
                <Text variant="caption" className="font-semibold text-muted-foreground">
                  Clear all
                </Text>
              </Pressable>
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      <ScrollView
        contentContainerClassName="gap-3 px-4 pb-24 pt-3"
        refreshControl={
          <RefreshControl
            refreshing={
              activeTab === 'review'
                ? smsQueue.isRefetching
                : activeTab === 'categories'
                  ? expensesQuery.isRefetching || budgetsQuery.isRefetching
                  : expensesQuery.isRefetching
            }
            onRefresh={() => {
              if (activeTab === 'review') {
                void smsQueue.refetch();
              } else if (activeTab === 'categories') {
                void expensesQuery.refetch();
                void budgetsQuery.refetch();
              } else {
                void expensesQuery.refetch();
              }
            }}
            tintColor={palette.primary}
          />
        }
      >
        <TabContent activeIndex={TAB_ORDER.indexOf(activeTab)} className="gap-3">
          {activeTab === 'transactions' ? (
            <>
              {expensesQuery.error ? (
                <ErrorBanner
                  message={
                    expensesQuery.error instanceof Error
                      ? expensesQuery.error.message
                      : 'Could not load transactions.'
                  }
                  onRetry={() => void expensesQuery.refetch()}
                />
              ) : null}

              {expensesQuery.isLoading ? (
                <>
                  <CardSkeleton />
                  <CardSkeleton />
                </>
              ) : groupedByDate.length === 0 ? (
                <EmptyState
                  icon={<Receipt size={24} color={palette.primary} />}
                  title="No matching transactions"
                  description={
                    activeFilterCount > 0 || searchQuery.length > 0
                      ? 'Try clearing your search or filters.'
                      : `No entries recorded for ${selectedRange.label}.`
                  }
                  actionLabel={
                    activeFilterCount > 0 || searchQuery.length > 0 ? 'Reset Filters' : undefined
                  }
                  onAction={
                    activeFilterCount > 0 || searchQuery.length > 0
                      ? () => {
                          setSearchQuery('');
                          setTypeFilter('all');
                          setCategoryFilter(null);
                          setSourceFilter(null);
                          setEntryFilter(null);
                        }
                      : undefined
                  }
                />
              ) : (
                groupedByDate.map((group) => (
                  <View key={group.date} className="gap-1.5">
                    <View className="flex-row items-center justify-between px-1">
                      <Text variant="caption" className="font-semibold text-muted-foreground">
                        {formatSectionDateHeader(group.date)}
                      </Text>
                      {group.netFlowPaise !== 0 ? (
                        <AmountText
                          paise={group.netFlowPaise}
                          round
                          size="sm"
                          sign={group.netFlowPaise > 0 ? 'plus' : 'auto'}
                          tone={group.netFlowPaise > 0 ? 'income' : 'muted'}
                        />
                      ) : null}
                    </View>

                    <Card className="px-3 py-1">
                      {group.items.map((item, idx) => (
                        <React.Fragment key={item.id}>
                          {idx > 0 ? <Separator /> : null}
                          <TransactionRow
                            expense={item}
                            category={categoryById.get(item.categoryId)}
                            isMutedReceivable={
                              ((item.type === 'advance' && item.advanceDirection === 'received') ||
                                item.type === 'refund') &&
                              Boolean(
                                item.linkedTransactionId &&
                                  settledReceivableParentIds.has(item.linkedTransactionId),
                              )
                            }
                            onPress={() =>
                              router.push({
                                pathname: '/expenses/entry',
                                params: { id: item.id },
                              })
                            }
                          />
                        </React.Fragment>
                      ))}
                    </Card>
                  </View>
                ))
              )}
            </>
          ) : activeTab === 'categories' ? (
            <>
              {expensesQuery.error || budgetsQuery.error ? (
                <ErrorBanner
                  message={
                    (expensesQuery.error ?? budgetsQuery.error) instanceof Error
                      ? ((expensesQuery.error ?? budgetsQuery.error) as Error).message
                      : 'Could not load category breakdown.'
                  }
                  onRetry={() => {
                    void expensesQuery.refetch();
                    void budgetsQuery.refetch();
                  }}
                />
              ) : null}

              {expensesQuery.isLoading || budgetsQuery.isLoading ? (
                <>
                  <CardSkeleton />
                  <CardSkeleton />
                </>
              ) : (
                <TabContent activeIndex={categoryDrilldown ? 1 : 0}>
                  <CategoriesBreakdownTab
                    periodLabel={selectedRange.label}
                    rollover={rollover}
                    monthExpenses={expensesQuery.data ?? []}
                    categoryById={categoryById}
                    categoryDrilldown={categoryDrilldown}
                    onSelectDrilldown={setCategoryDrilldown}
                    onSelectTransaction={(id) =>
                      router.push({ pathname: '/expenses/entry', params: { id } })
                    }
                  />
                </TabContent>
              )}
            </>
          ) : (
            <SectionCard
              title="Detected Bank SMS"
              infoTip="OTPs and non-financial SMS are filtered strictly on your phone. Parsed bank drafts sync to this space's shared In Review queue and are deleted once approved or removed."
              icon={<MessageSquareText size={16} color={palette.primary} />}
              compact
              rightSlot={
                <Button
                  label={smsQueue.isScanning ? 'Scanning...' : 'Scan'}
                  variant="secondary"
                  size="xs"
                  loading={smsQueue.isScanning}
                  leftIcon={<RefreshCw size={13} color={palette.secondaryForeground} />}
                  onPress={() => void handleScanSms()}
                />
              }
            >
              {reviewError ? (
                <ErrorBanner
                  message={reviewError}
                  onRetry={() => setReviewError(null)}
                  retryLabel="Dismiss"
                />
              ) : null}

              {reviewInfo ? (
                <Text variant="caption" className="font-medium text-primary">
                  {reviewInfo}
                </Text>
              ) : null}

              {smsQueue.isLoading ? (
                <CardSkeleton />
              ) : smsQueue.pendingDrafts.length === 0 ? (
                <EmptyState
                  icon={<MessageSquareText size={20} color={palette.primary} />}
                  title="No pending SMS drafts"
                  description={
                    canWrite
                      ? 'Tap Scan above to check recent bank SMS, or tap + below to add manually / paste SMS.'
                      : 'Tap Scan above to sync recent bank SMS from your phone for the space owner to review.'
                  }
                />
              ) : (
                <View className="pt-1">
                  <Text variant="caption" className="pb-2">
                    {canWrite
                      ? 'Swipe right to approve · Swipe left to delete · Tap chips to edit'
                      : 'Read-only · Tap Scan above to sync bank SMS from your phone'}
                  </Text>
                  {smsQueue.pendingDrafts.map((draft, idx) => {
                    const cat = categoryById.get(draft.categoryId ?? '');
                    const isApproving = approvingHash === draft.smsMessageHash;
                    return (
                      <React.Fragment key={draft.smsMessageHash}>
                        {idx > 0 ? <Separator /> : null}
                        <SmsDraftReviewRow
                          readOnly={!canWrite}
                          item={{
                            amountPaise: draft.amountPaise,
                            type: draft.type,
                            merchant: draft.merchant,
                            senderFallback: draft.sender,
                            dateIso: draft.transactionDate,
                            receivedAtIso: draft.receivedAt,
                            categoryName: cat?.name ?? draft.categoryName ?? null,
                            paymentSourceId: draft.paymentSourceId,
                            paymentSourceName: draft.paymentSourceName,
                            sourceType: draft.sourceType,
                            cardLastFour: draft.cardLastFour,
                            investmentDirection: draft.investmentDirection ?? null,
                            transferDirection: draft.transferDirection ?? null,
                            transferDirectionLabel: draft.transferDirectionLabel ?? null,
                          }}
                          approving={isApproving}
                          onPress={canWrite ? () => handleEditDraft(draft) : undefined}
                          onPressCategory={
                            canWrite ? () => setCategoryPickerDraft(draft) : undefined
                          }
                          onPressSource={canWrite ? () => setSourcePickerDraft(draft) : undefined}
                          onApprove={canWrite ? () => void handleApproveDraft(draft) : undefined}
                          onDelete={
                            canWrite ? () => void smsQueue.dismissDraft(draft.smsMessageHash) : undefined
                          }
                        />
                      </React.Fragment>
                    );
                  })}
                </View>
              )}
            </SectionCard>
          )}
        </TabContent>
      </ScrollView>

      {canWrite && !(activeTab === 'categories' && categoryDrilldown) ? (
        <FloatingActionButton
          accessibilityLabel="Add transaction"
          onPress={() => router.push('/expenses/entry')}
        />
      ) : null}

      <BottomSheet
        visible={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        title="Filter Transactions"
        footer={
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button
                label="Clear"
                variant="secondary"
                onPress={() => {
                  setTypeFilter('all');
                  setReceivableStatusFilter(null);
                  setCategoryFilter(null);
                  setSourceFilter(null);
                  setEntryFilter(null);
                }}
              />
            </View>
            <View className="flex-1">
              <Button label="Apply" onPress={() => setFilterModalOpen(false)} />
            </View>
          </View>
        }
      >
        <View className="gap-2">
          <Text variant="caption" className="font-semibold">
            Type
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {(
              [
                { value: 'all', label: 'All' },
                { value: 'expense', label: 'Expense' },
                { value: 'income', label: 'Income' },
                { value: 'investment', label: 'Investment' },
                { value: 'transfer', label: 'Transfer' },
                { value: 'refund', label: 'Refund' },
                { value: 'advance', label: 'Advance' },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.value}
                onPress={() => {
                  setTypeFilter(opt.value);
                  if (opt.value !== 'advance' && opt.value !== 'expense') {
                    setReceivableStatusFilter(null);
                  }
                }}
              >
                <Badge
                  label={opt.label}
                  variant={typeFilter === opt.value ? 'primary' : 'default'}
                />
              </Pressable>
            ))}
          </View>
        </View>

        {typeFilter === 'advance' || typeFilter === 'expense' ? (
          <View className="gap-2">
            <Text variant="caption" className="font-semibold">
              Receivable Status
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {(
                [
                  { value: null, label: 'All' },
                  { value: 'open', label: 'Open' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'partial', label: 'Partial' },
                  { value: 'settled', label: 'Settled' },
                ] as const
              ).map((opt) => (
                <Pressable
                  key={opt.label}
                  onPress={() => setReceivableStatusFilter(opt.value)}
                >
                  <Badge
                    label={opt.label}
                    variant={receivableStatusFilter === opt.value ? 'primary' : 'default'}
                  />
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View className="gap-2">
          <Text variant="caption" className="font-semibold">
            Category
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Pressable onPress={() => setCategoryFilter(null)}>
              <Badge label="All" variant={categoryFilter === null ? 'primary' : 'default'} />
            </Pressable>
            {categories
              .filter((c) => c.isActive)
              .map((cat) => (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategoryFilter(categoryFilter === cat.id ? null : cat.id)}
                >
                  <Badge
                    label={cat.name}
                    variant={categoryFilter === cat.id ? 'primary' : 'default'}
                  />
                </Pressable>
              ))}
          </View>
        </View>

        <View className="gap-2">
          <Text variant="caption" className="font-semibold">
            Payment Source
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Pressable onPress={() => setSourceFilter(null)}>
              <Badge label="All" variant={sourceFilter === null ? 'primary' : 'default'} />
            </Pressable>
            {paymentSources
              .filter((s) => s.isActive)
              .map((src) => (
                <Pressable
                  key={src.id}
                  onPress={() => setSourceFilter(sourceFilter === src.id ? null : src.id)}
                >
                  <Badge
                    label={src.friendlyName}
                    variant={sourceFilter === src.id ? 'primary' : 'default'}
                  />
                </Pressable>
              ))}
          </View>
        </View>

        <View className="gap-2">
          <Text variant="caption" className="font-semibold">
            Entry Method
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {(
              [
                { value: null, label: 'All' },
                { value: 'manual', label: 'Manual' },
                { value: 'sms_auto', label: 'Auto SMS' },
                { value: 'sms_paste', label: 'Pasted SMS' },
              ] as const
            ).map((opt) => (
              <Pressable key={opt.label} onPress={() => setEntryFilter(opt.value)}>
                <Badge
                  label={opt.label}
                  variant={entryFilter === opt.value ? 'primary' : 'default'}
                />
              </Pressable>
            ))}
          </View>
        </View>
      </BottomSheet>

      <CategoryPickerSheet
        visible={categoryPickerDraft !== null}
        categories={categories}
        transactionType={categoryPickerDraft?.type}
        includeTransfers
        selectedCategoryId={categoryPickerDraft?.categoryId}
        onClose={() => setCategoryPickerDraft(null)}
        onSelect={(cat) => {
          if (categoryPickerDraft) {
            void handleInlineCategorySelect(categoryPickerDraft, cat.id, cat.name, cat.kind);
          }
        }}
      />

      <PaymentSourcePickerSheet
        visible={sourcePickerDraft !== null}
        sources={paymentSources}
        selectedSourceId={sourcePickerDraft?.paymentSourceId}
        excludeOther
        onClose={() => setSourcePickerDraft(null)}
        onSelect={(src) => {
          if (sourcePickerDraft) {
            void handleInlineSourceSelect(
              sourcePickerDraft,
              src.id,
              src.friendlyName,
              src.sourceType,
              src.lastFourDigits,
            );
          }
        }}
      />
    </View>
  );
}
