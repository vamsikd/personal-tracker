import { useRouter } from 'expo-router';
import { Filter, Plus, Receipt, Search, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  Badge,
  Button,
  Card,
  SegmentedControl,
  Separator,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import {
  buildMonthWindow,
  type EntryMethod,
  type ExpenseType,
  formatLocalDateIso,
  groupExpensesByDate,
} from '../domain';
import {
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  usePaymentSources,
} from '../hooks';

import { MonthSwitcher } from './MonthSwitcher';
import { TransactionRow } from './TransactionRow';

type TypeFilter = 'all' | ExpenseType;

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
  const { palette } = useTheme();
  const { canRead, canWrite } = useExpenseSpace();

  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(
    () => buildMonthWindow(now.getFullYear(), now.getMonth() + 1),
    [now],
  );
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [entryFilter, setEntryFilter] = useState<EntryMethod | null>(null);
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const expensesQuery = useExpensesRange(selectedMonth.startDate, selectedMonth.endDate);
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories],
  );

  const activeExtraFilterCount =
    (categoryFilter ? 1 : 0) + (sourceFilter ? 1 : 0) + (entryFilter ? 1 : 0);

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

  const grouped = useMemo(() => groupExpensesByDate(filteredExpenses), [filteredExpenses]);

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
      <View className="gap-2.5 border-b border-border bg-card px-4 py-3">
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
              activeExtraFilterCount > 0
                ? 'border-primary-soft-border bg-primary-soft'
                : 'border-border bg-muted'
            }`}
          >
            <Filter
              size={15}
              color={activeExtraFilterCount > 0 ? palette.primary : palette.foreground}
            />
            {activeExtraFilterCount > 0 ? (
              <Text variant="caption" className="font-semibold text-primary">
                {String(activeExtraFilterCount)}
              </Text>
            ) : null}
          </Pressable>
        </View>

        <SegmentedControl<TypeFilter>
          accessibilityLabel="Filter by transaction type"
          value={typeFilter}
          onChange={setTypeFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
            { value: 'transfer', label: 'Transfer' },
          ]}
        />

        <View className="flex-row items-center justify-between">
          <MonthSwitcher
            value={selectedMonth}
            onChange={setSelectedMonth}
            isCurrentMonth={isCurrentMonth}
            onResetCurrent={() => setSelectedMonth(currentMonth)}
          />
          <Text variant="caption" tabular>
            {`${filteredExpenses.length} ${filteredExpenses.length === 1 ? 'entry' : 'entries'}`}
          </Text>
        </View>
      </View>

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
        ) : grouped.length === 0 ? (
          <EmptyState
            icon={<Receipt size={24} color={palette.primary} />}
            title="No matching transactions"
            description={
              activeExtraFilterCount > 0 || searchQuery.length > 0 || typeFilter !== 'all'
                ? 'Try clearing your search or filters.'
                : `No entries recorded for ${selectedMonth.fullLabel}.`
            }
            actionLabel={
              activeExtraFilterCount > 0 || searchQuery.length > 0 || typeFilter !== 'all'
                ? 'Reset Filters'
                : undefined
            }
            onAction={
              activeExtraFilterCount > 0 || searchQuery.length > 0 || typeFilter !== 'all'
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
          grouped.map((group) => (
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
      </ScrollView>

      {canWrite ? (
        <View className="absolute bottom-4 right-4">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add transaction"
            onPress={() => router.push('/expenses/entry')}
            className="h-13 w-13 items-center justify-center rounded-full bg-primary p-3.5 shadow-md active:opacity-85"
          >
            <Plus size={22} color={palette.primaryForeground} strokeWidth={2.5} />
          </Pressable>
        </View>
      ) : null}

      <Modal
        visible={filterModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterModalOpen(false)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <View className="max-h-[80%] gap-3 rounded-t-3xl border-t border-border bg-card px-4 pb-6 pt-4">
            <View className="flex-row items-center justify-between">
              <Text variant="heading">Filter Transactions</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setFilterModalOpen(false)}
                className="p-2"
              >
                <X size={20} color={palette.mutedForeground} />
              </Pressable>
            </View>

            <ScrollView contentContainerClassName="gap-4 pb-2">
              <View className="gap-2">
                <Text variant="caption" className="font-semibold">
                  Category
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Pressable onPress={() => setCategoryFilter(null)}>
                    <Badge
                      label="All"
                      variant={categoryFilter === null ? 'primary' : 'default'}
                    />
                  </Pressable>
                  {categories
                    .filter((c) => c.isActive)
                    .map((cat) => (
                      <Pressable
                        key={cat.id}
                        onPress={() =>
                          setCategoryFilter(categoryFilter === cat.id ? null : cat.id)
                        }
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
                    <Badge
                      label="All"
                      variant={sourceFilter === null ? 'primary' : 'default'}
                    />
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
            </ScrollView>

            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label="Clear"
                  variant="secondary"
                  onPress={() => {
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
          </View>
        </View>
      </Modal>
    </View>
  );
}
