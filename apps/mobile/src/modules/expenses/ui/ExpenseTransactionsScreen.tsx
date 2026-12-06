import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  List,
  MessageSquareText,
  Receipt,
  RefreshCw,
  Search,
  Tag,
  Trash2,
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
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  FloatingActionButton,
  SectionCard,
  Separator,
  SwipeableRow,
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
import { formatDisplayDate, formatPaise, generateId } from '@/core/utils';

import {
  buildMonthWindow,
  type EntryMethod,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type ExpenseType,
  formatLocalDateIso,
  groupExpensesByDate,
  type LocalSmsDraft,
} from '../domain';
import {
  useCreateExpense,
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  usePaymentSources,
  useSmsReviewQueue,
} from '../hooks';

import { CategoryBadge } from './categoryVisuals';
import { MonthSwitcher } from './MonthSwitcher';
import { TransactionRow } from './TransactionRow';

type TransactionsTab = 'transactions' | 'review' | 'categories';
type TypeFilter = 'all' | ExpenseType;
const TAB_ORDER: readonly TransactionsTab[] = ['transactions', 'review', 'categories'];

function parseInitialTab(raw: string | string[] | undefined): TransactionsTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'review' || val === 'categories') {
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
  const params = useLocalSearchParams<{ tab?: string; ts?: string }>();
  const { palette } = useTheme();
  const { userUid, permission, canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const paramTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const paramTs = Array.isArray(params.ts) ? params.ts[0] : params.ts;
  const paramTabKey = paramTab ? `${paramTab}:${paramTs ?? ''}` : undefined;
  const [activeTab, setActiveTab] = useState<TransactionsTab>(() => parseInitialTab(paramTab));
  const [lastParamTabKey, setLastParamTabKey] = useState<string | undefined>(paramTabKey);
  if (paramTab && paramTabKey !== lastParamTabKey) {
    setLastParamTabKey(paramTabKey);
    setActiveTab(parseInitialTab(paramTab));
  }
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [entryFilter, setEntryFilter] = useState<EntryMethod | null>(null);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [selectedCategoryGroupId, setSelectedCategoryGroupId] = useState<string | null>(null);

  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewInfo, setReviewInfo] = useState<string | null>(null);
  const [approvingHash, setApprovingHash] = useState<string | null>(null);

  const expensesQuery = useExpensesRange(selectedMonth.startDate, selectedMonth.endDate);
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const smsQueue = useSmsReviewQueue();
  const createMutation = useCreateExpense();

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories],
  );

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (categoryFilter ? 1 : 0) +
    (sourceFilter ? 1 : 0) +
    (entryFilter ? 1 : 0);

  const filteredExpenses = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    return (expensesQuery.data ?? []).filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) {
        return false;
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
      if (queryLower.length > 0) {
        const haystack = [
          item.merchant ?? '',
          item.notes ?? '',
          item.categoryName,
          item.paymentSourceName,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(queryLower)) {
          return false;
        }
      }
      return true;
    });
  }, [categoryFilter, entryFilter, expensesQuery.data, searchQuery, sourceFilter, typeFilter]);

  const groupedByDate = useMemo(() => groupExpensesByDate(filteredExpenses), [filteredExpenses]);

  const groupedByCategory = useMemo(() => {
    const map = new Map<string, { categoryId: string; totalPaise: number; items: Expense[] }>();
    for (const item of expensesQuery.data ?? []) {
      const bucket = map.get(item.categoryId) ?? {
        categoryId: item.categoryId,
        totalPaise: 0,
        items: [],
      };
      bucket.totalPaise += item.amountPaise;
      bucket.items.push(item);
      map.set(item.categoryId, bucket);
    }
    return Array.from(map.values()).sort((a, b) => b.totalPaise - a.totalPaise);
  }, [expensesQuery.data]);

  const totalCategoryActivityPaise = useMemo(
    () => groupedByCategory.reduce((sum, group) => sum + group.totalPaise, 0),
    [groupedByCategory],
  );

  const selectedCategoryGroup = useMemo(
    () =>
      selectedCategoryGroupId
        ? (groupedByCategory.find((g) => g.categoryId === selectedCategoryGroupId) ?? null)
        : null,
    [groupedByCategory, selectedCategoryGroupId],
  );

  useEffect(() => {
    if (activeTab !== 'categories' || !selectedCategoryGroupId) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedCategoryGroupId(null);
      return true;
    });
    return () => sub.remove();
  }, [activeTab, selectedCategoryGroupId]);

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
          : 'No new bank transactions found in recent SMS.',
      );
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'SMS scan failed.');
    }
  };

  const handleApproveDraft = async (draft: LocalSmsDraft) => {
    setReviewError(null);
    const targetCategory =
      categories.find((c) => c.id === draft.suggestedCategoryId) ??
      categories.find((c) =>
        draft.parsedType === 'income' ? c.id === 'cat_other_income' : c.id === 'cat_other_expense',
      ) ??
      categories[0];

    if (!targetCategory) {
      return;
    }

    setApprovingHash(draft.messageHash);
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
      setReviewError(err instanceof Error ? err.message : 'Unable to approve SMS draft.');
    } finally {
      setApprovingHash(null);
    }
  };

  const handleEditDraft = (draft: LocalSmsDraft) => {
    router.push({
      pathname: '/expenses/entry',
      params: {
        draftHash: draft.messageHash,
        prefillAmount: String(draft.parsedAmountPaise / 100),
        prefillType: draft.parsedType,
        prefillMerchant: draft.parsedMerchant ?? '',
        ...(draft.suggestedCategoryId ? { prefillCategoryId: draft.suggestedCategoryId } : {}),
        prefillDate: draft.parsedDate,
        prefillSourceId: draft.matchedPaymentSourceId ?? 'src_other',
        ...(draft.parsedLastFour ? { prefillLastFour: draft.parsedLastFour } : {}),
      },
    });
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

  const isCurrentMonth = selectedMonth.monthKey === currentMonth.monthKey;

  return (
    <View className="flex-1 bg-background">
      <TabBar<TransactionsTab>
        accessibilityLabel="Transactions view tabs"
        value={activeTab}
        onChange={(nextTab) => {
          setActiveTab(nextTab);
          if (nextTab !== 'categories') {
            setSelectedCategoryGroupId(null);
          }
        }}
        options={[
          { value: 'transactions', label: 'Transactions', Icon: List },
          {
            value: 'review',
            label: 'In Review',
            Icon: MessageSquareText,
          },
          { value: 'categories', label: 'Categories', Icon: Tag },
        ]}
      />

      {activeTab !== 'review' ? (
        <View className="gap-2.5 border-b border-border bg-card px-4 py-2.5">
          {activeTab === 'transactions' ? (
            <View className="flex-row items-center gap-2">
              <View className="h-10 flex-1 flex-row items-center gap-2 rounded-xl border border-input bg-muted px-3">
                <Search size={15} color={palette.mutedForeground} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search merchant, notes, category..."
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
          ) : null}

          <View className="flex-row items-center justify-between">
            <MonthSwitcher
              value={selectedMonth}
              onChange={(nextMonth) => {
                setSelectedMonth(nextMonth);
                setSelectedCategoryGroupId(null);
              }}
              isCurrentMonth={isCurrentMonth}
              onResetCurrent={() => {
                setSelectedMonth(currentMonth);
                setSelectedCategoryGroupId(null);
              }}
            />
            <Text variant="caption" tabular>
              {activeTab === 'transactions'
                ? `${filteredExpenses.length} ${filteredExpenses.length === 1 ? 'entry' : 'entries'}`
                : `${groupedByCategory.length} ${groupedByCategory.length === 1 ? 'category' : 'categories'}`}
            </Text>
          </View>
        </View>
      ) : null}

      <ScrollView
        contentContainerClassName="gap-3 px-4 pb-24 pt-3"
        refreshControl={
          <RefreshControl
            refreshing={expensesQuery.isRefetching}
            onRefresh={() => void expensesQuery.refetch()}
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
                      : `No entries recorded for ${selectedMonth.fullLabel}.`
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
                        <Text
                          variant="caption"
                          tabular
                          className={`font-semibold ${
                            group.netFlowPaise > 0 ? 'text-success' : 'text-muted-foreground'
                          }`}
                        >
                          {`${group.netFlowPaise > 0 ? '+' : ''}${formatPaise(group.netFlowPaise, { compact: true })}`}
                        </Text>
                      ) : null}
                    </View>

                    <Card className="px-3 py-1">
                      {group.items.map((item, idx) => (
                        <React.Fragment key={item.id}>
                          {idx > 0 ? <Separator /> : null}
                          <TransactionRow
                            expense={item}
                            category={categoryById.get(item.categoryId)}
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
          ) : activeTab === 'review' ? (
            !canWrite ? (
              <EmptyState
                icon={<MessageSquareText size={22} color={palette.primary} />}
                title="Read-only access"
                description="SMS Review Queue is only available to Expense owners and editors."
              />
            ) : (
              <SectionCard
                title="Detected Bank SMS"
                infoTip="Bank SMS messages are parsed strictly on your phone. Pending drafts stay local until you tap Approve."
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

                {smsQueue.pendingDrafts.length === 0 ? (
                  <EmptyState
                    icon={<MessageSquareText size={20} color={palette.primary} />}
                    title="No pending SMS drafts"
                    description="Tap Scan above to check recent bank SMS, or tap + below to add manually / paste SMS."
                  />
                ) : (
                  <View className="pt-1">
                    <Text variant="caption" className="pb-2">
                      Swipe right to approve · Swipe left to delete · Tap to edit
                    </Text>
                    {smsQueue.pendingDrafts.map((draft, idx) => {
                      const cat = categoryById.get(draft.suggestedCategoryId ?? '');
                      const isApproving = approvingHash === draft.messageHash;
                      const sourceLabel =
                        draft.parsedLastFour &&
                        !draft.matchedPaymentSourceName.includes(draft.parsedLastFour)
                          ? `${draft.matchedPaymentSourceName} ••${draft.parsedLastFour}`
                          : draft.matchedPaymentSourceName;
                      return (
                        <React.Fragment key={draft.messageHash}>
                          {idx > 0 ? <Separator /> : null}
                          <SwipeableRow
                            accessibilityLabel={`Review ${draft.parsedMerchant ?? draft.sender}`}
                            onPress={() => handleEditDraft(draft)}
                            leftActions={[
                              {
                                key: 'approve',
                                label: 'Approve',
                                backgroundColor: palette.success,
                                foregroundColor: palette.successForeground,
                                icon: (
                                  <Check
                                    size={16}
                                    color={palette.successForeground}
                                    strokeWidth={2.5}
                                  />
                                ),
                                loading: isApproving,
                                exitDirection: 'right',
                                onPress: () => void handleApproveDraft(draft),
                              },
                            ]}
                            rightActions={[
                              {
                                key: 'delete',
                                label: 'Delete',
                                backgroundColor: palette.destructive,
                                foregroundColor: palette.destructiveForeground,
                                icon: <Trash2 size={15} color={palette.destructiveForeground} />,
                                exitDirection: 'left',
                                onPress: () => void smsQueue.dismissDraft(draft.messageHash),
                              },
                            ]}
                          >
                            <View className="min-h-[58px] flex-row items-center gap-2.5 py-2.5">
                              <CategoryBadge
                                icon={cat?.icon ?? 'tag'}
                                colorToken={cat?.colorToken ?? 'blue'}
                                size="sm"
                              />
                              <View className="flex-1 gap-0.5">
                                <Text variant="body" numberOfLines={1} className="font-medium">
                                  {draft.parsedMerchant ?? draft.sender}
                                </Text>
                                <Text variant="caption" numberOfLines={1}>
                                  {`${cat?.name ?? 'Uncategorized'} · ${sourceLabel} · ${formatDisplayDate(draft.parsedDate)}`}
                                </Text>
                              </View>
                              <Text variant="body" tabular className="font-semibold">
                                {formatPaise(draft.parsedAmountPaise, { compact: true })}
                              </Text>
                            </View>
                          </SwipeableRow>
                        </React.Fragment>
                      );
                    })}
                  </View>
                )}
              </SectionCard>
            )
          ) : expensesQuery.isLoading ? (
            <>
              <CardSkeleton />
              <CardSkeleton />
            </>
          ) : groupedByCategory.length === 0 ? (
            <EmptyState
              icon={<Tag size={24} color={palette.primary} />}
              title={`No category activity in ${selectedMonth.fullLabel}`}
              description="Add transactions to see them grouped by category here."
            />
          ) : (
            <TabContent activeIndex={selectedCategoryGroup ? 1 : 0} className="gap-2">
              {selectedCategoryGroup
                ? (() => {
                    const cat = categoryById.get(selectedCategoryGroup.categoryId);
                    return (
                      <View className="gap-2.5">
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Back to all categories"
                          onPress={() => setSelectedCategoryGroupId(null)}
                          className="flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
                        >
                          <ChevronLeft size={16} color={palette.primary} />
                          <Text variant="caption" className="font-semibold text-primary">
                            All Categories
                          </Text>
                        </Pressable>

                        <SectionCard
                          title={
                            cat?.name ?? selectedCategoryGroup.items[0]?.categoryName ?? 'Category'
                          }
                          subtitle={`${selectedCategoryGroup.items.length} ${selectedCategoryGroup.items.length === 1 ? 'transaction' : 'transactions'}`}
                          icon={
                            cat ? (
                              <CategoryBadge
                                icon={cat.icon}
                                colorToken={cat.colorToken}
                                size="sm"
                              />
                            ) : undefined
                          }
                          rightSlot={
                            <Text variant="body" tabular className="font-semibold">
                              {formatPaise(selectedCategoryGroup.totalPaise, { compact: true })}
                            </Text>
                          }
                          compact
                        >
                          <View>
                            {selectedCategoryGroup.items.map((item, idx) => (
                              <React.Fragment key={item.id}>
                                {idx > 0 ? <Separator /> : null}
                                <TransactionRow
                                  expense={item}
                                  category={cat}
                                  showDate
                                  onPress={() =>
                                    router.push({
                                      pathname: '/expenses/entry',
                                      params: { id: item.id },
                                    })
                                  }
                                />
                              </React.Fragment>
                            ))}
                          </View>
                        </SectionCard>
                      </View>
                    );
                  })()
                : groupedByCategory.map((group) => {
                    const cat = categoryById.get(group.categoryId);
                    const sharePct =
                      totalCategoryActivityPaise > 0
                        ? Math.round((group.totalPaise / totalCategoryActivityPaise) * 100)
                        : 0;
                    const categoryName = cat?.name ?? group.items[0]?.categoryName ?? 'Category';
                    return (
                      <Pressable
                        key={group.categoryId}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${categoryName} transactions`}
                        onPress={() => setSelectedCategoryGroupId(group.categoryId)}
                        className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 active:opacity-80"
                      >
                        <CategoryBadge
                          icon={cat?.icon ?? 'tag'}
                          colorToken={cat?.colorToken ?? 'blue'}
                          size="sm"
                        />
                        <View className="flex-1 gap-0.5">
                          <Text variant="body" numberOfLines={1} className="font-semibold">
                            {categoryName}
                          </Text>
                          <Text variant="caption" numberOfLines={1}>
                            {`${group.items.length} ${group.items.length === 1 ? 'transaction' : 'transactions'} · ${sharePct}%`}
                          </Text>
                        </View>
                        <View className="flex-row items-center gap-1.5">
                          <Text variant="body" tabular className="font-semibold">
                            {formatPaise(group.totalPaise, { compact: true })}
                          </Text>
                          <ChevronRight size={17} color={palette.mutedForeground} />
                        </View>
                      </Pressable>
                    );
                  })}
            </TabContent>
          )}
        </TabContent>
      </ScrollView>

      {canWrite ? (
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
                { value: 'transfer', label: 'Transfer' },
                { value: 'refund', label: 'Refund' },
              ] as const
            ).map((opt) => (
              <Pressable key={opt.value} onPress={() => setTypeFilter(opt.value)}>
                <Badge
                  label={opt.label}
                  variant={typeFilter === opt.value ? 'primary' : 'default'}
                />
              </Pressable>
            ))}
          </View>
        </View>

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
                    label={
                      src.lastFourDigits
                        ? `${src.friendlyName} ••${src.lastFourDigits}`
                        : src.friendlyName
                    }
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
    </View>
  );
}
