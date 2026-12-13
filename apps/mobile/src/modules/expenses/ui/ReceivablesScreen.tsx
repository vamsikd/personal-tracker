import { useRouter } from 'expo-router';
import { ArrowDownLeft, Ban, Clock, HandCoins } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  AmountText,
  Badge,
  Button,
  Card,
  FloatingActionButton,
  ScreenHeader,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import {
  computePendingReceivablesPaise,
  computeReceivableRemainingPaise,
  filterReceivables,
  getReceivableParentKind,
  getReceivableStatusPresentation,
  type ReceivableFilter,
  type ReceivableParentTransaction,
} from '../domain';
import { useExpenseSpace, useExpensesRange, useWriteOffReceivable } from '../hooks';

const FILTER_OPTIONS: readonly { value: ReceivableFilter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'pending', label: 'Pending' },
  { value: 'partial', label: 'Partial' },
  { value: 'settled', label: 'Settled' },
];

export function ReceivablesScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { canRead, canWrite } = useExpenseSpace();
  const allExpensesQuery = useExpensesRange();
  const writeOffMutation = useWriteOffReceivable();

  const [filter, setFilter] = useState<ReceivableFilter>('open');
  const [writeOffTarget, setWriteOffTarget] = useState<ReceivableParentTransaction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const allTransactions = useMemo(
    () => allExpensesQuery.data ?? [],
    [allExpensesQuery.data],
  );

  const pendingTotalPaise = useMemo(
    () => computePendingReceivablesPaise(allTransactions),
    [allTransactions],
  );

  const openCount = useMemo(
    () => filterReceivables(allTransactions, 'open').length,
    [allTransactions],
  );
  const settledCount = useMemo(
    () => filterReceivables(allTransactions, 'settled').length,
    [allTransactions],
  );

  const visibleItems = useMemo(
    () => filterReceivables(allTransactions, filter),
    [allTransactions, filter],
  );

  if (!canRead) {
    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background p-4">
        <ScreenHeader title="Receivables" onBack={() => router.back()} backLabel="Back" bordered />
        <View className="flex-1 justify-center">
          <EmptyState
            icon={<Clock size={24} color={palette.primary} />}
            title="No access to Receivables"
            description="Ask the app administrator to verify your account access."
          />
        </View>
      </SafeAreaView>
    );
  }

  const handleConfirmWriteOff = async () => {
    if (!writeOffTarget) {
      return;
    }
    setActionError(null);
    try {
      await writeOffMutation.mutateAsync(writeOffTarget.id);
      setWriteOffTarget(null);
    } catch (err) {
      setWriteOffTarget(null);
      setActionError(err instanceof Error ? err.message : 'Unable to write off receivable.');
    }
  };

  const handleRecordReturn = (item: ReceivableParentTransaction) => {
    const remainingPaise = computeReceivableRemainingPaise(item.receivable);
    const isShared = item.type === 'expense';
    router.push({
      pathname: '/expenses/entry',
      params: {
        prefillType: isShared ? 'refund' : 'advance',
        ...(!isShared ? { prefillAdvanceDirection: 'received' } : {}),
        prefillLinkedTransactionId: item.id,
        prefillCounterparty: item.receivable.counterpartyName,
        ...(isShared ? { prefillCategoryId: item.categoryId } : {}),
        ...(remainingPaise > 0 ? { prefillAmount: String(remainingPaise / 100) } : {}),
      },
    });
  };

  const emptyMessage =
    filter === 'open'
      ? 'No open receivables right now.'
      : filter === 'pending'
        ? 'No pending receivables.'
        : filter === 'partial'
          ? 'No partially repaid receivables.'
          : 'No settled receivables yet.';

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Receivables"
        subtitle={`${openCount} open · ${settledCount} settled`}
        onBack={() => router.back()}
        backLabel="Back"
        bordered
        rightSlot={!canWrite ? <Badge label="Read-only" variant="warning" /> : undefined}
      />

      <ScrollView
        contentContainerClassName="gap-3 px-4 pb-24 pt-3"
        refreshControl={
          <RefreshControl
            refreshing={allExpensesQuery.isRefetching}
            onRefresh={() => void allExpensesQuery.refetch()}
            tintColor={palette.primary}
          />
        }
      >
        {actionError ? (
          <ErrorBanner
            message={actionError}
            onRetry={() => setActionError(null)}
            retryLabel="Dismiss"
          />
        ) : null}

        {allExpensesQuery.error ? (
          <ErrorBanner
            message={
              allExpensesQuery.error instanceof Error
                ? allExpensesQuery.error.message
                : 'Unable to load receivables.'
            }
            onRetry={() => void allExpensesQuery.refetch()}
          />
        ) : null}

        <Card className="flex-row items-center justify-between gap-3 p-3.5">
          <View className="gap-0.5">
            <Text variant="caption" className="font-medium">
              All-Time Pending
            </Text>
            <AmountText paise={pendingTotalPaise} round size="hero" sign="none" />
          </View>
          <View className="items-end gap-1">
            <Badge
              label={`${openCount} Open`}
              variant={openCount > 0 ? 'primary' : 'default'}
            />
            <Text variant="caption" tabular>
              {`${settledCount} settled`}
            </Text>
          </View>
        </Card>

        <View className="flex-row flex-wrap gap-2">
          {FILTER_OPTIONS.map((opt) => (
            <Pressable
              key={opt.value}
              accessibilityRole="button"
              onPress={() => setFilter(opt.value)}
              className="active:opacity-80"
            >
              <Badge
                label={opt.label}
                variant={filter === opt.value ? 'primary' : 'default'}
              />
            </Pressable>
          ))}
        </View>

        {allExpensesQuery.isLoading ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon={<HandCoins size={24} color={palette.primary} />}
            title={emptyMessage}
            description={
              canWrite && filter !== 'settled'
                ? 'Tap + below to record an advance given to a friend or family member.'
                : 'Advances and shared expenses tracked for recovery will appear here.'
            }
          />
        ) : (
          <View className="gap-2.5">
            {visibleItems.map((item) => {
              const rec = item.receivable;
              const remainingPaise = computeReceivableRemainingPaise(rec);
              const kindLabel = getReceivableParentKind(item) === 'advance' ? 'Advance' : 'Shared';
              const statusPresentation = getReceivableStatusPresentation(rec);
              const progressPct =
                rec.expectedAmountPaise > 0
                  ? Math.min(
                      100,
                      Math.round(
                        ((rec.receivedAmountPaise + rec.writtenOffAmountPaise) /
                          rec.expectedAmountPaise) *
                          100,
                      ),
                    )
                  : 0;
              const contextNote = item.description?.trim() || item.notes?.trim() || null;

              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open receivable for ${rec.counterpartyName}`}
                  onPress={() =>
                    router.push({ pathname: '/expenses/entry', params: { id: item.id } })
                  }
                  className="active:opacity-85"
                >
                  <Card className="gap-2.5 p-3.5">
                    <View className="flex-row items-start justify-between gap-2">
                      <View className="flex-1 gap-1">
                        <View className="flex-row flex-wrap items-center gap-1.5">
                          <Text variant="body" numberOfLines={1} className="font-semibold">
                            {rec.counterpartyName}
                          </Text>
                          <Badge label={kindLabel} variant="default" className="px-2 py-0.5" />
                        </View>
                        <Text variant="caption" numberOfLines={1}>
                          {`${formatDisplayDate(item.transactionDate)} · ${item.paymentSourceName}`}
                        </Text>
                        {contextNote ? (
                          <Text variant="caption" numberOfLines={1} className="text-foreground/80">
                            {contextNote}
                          </Text>
                        ) : null}
                      </View>

                      <View className="items-end gap-1">
                        <Badge
                          label={statusPresentation.label}
                          variant={statusPresentation.variant}
                          className="px-2.5 py-0.5"
                        />
                      </View>
                    </View>

                    <View className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      {progressPct > 0 ? (
                        <View
                          style={{
                            width: `${Math.max(4, progressPct)}%`,
                            backgroundColor:
                              rec.writtenOffAmountPaise > 0
                                ? palette.warning
                                : rec.status === 'settled'
                                  ? palette.success
                                  : palette.primary,
                          }}
                          className="h-full rounded-full"
                        />
                      ) : null}
                    </View>

                    <View className="flex-row items-center justify-between gap-2">
                      <View className="gap-0.5">
                        <Text variant="caption" tabular>
                          {`Received ${formatPaise(rec.receivedAmountPaise, { round: true, spaced: true })} of ${formatPaise(rec.expectedAmountPaise, { round: true, spaced: true })}`}
                        </Text>
                        {rec.writtenOffAmountPaise > 0 ? (
                          <Text variant="caption" tabular className="font-medium text-destructive">
                            {`Written off ${formatPaise(rec.writtenOffAmountPaise, { round: true, spaced: true })}`}
                          </Text>
                        ) : null}
                      </View>

                      <View className="items-end">
                        <Text variant="caption">Remaining</Text>
                        <AmountText
                          paise={remainingPaise}
                          round
                          size="md"
                          sign="none"
                          tone={remainingPaise > 0 ? 'default' : 'muted'}
                        />
                      </View>
                    </View>

                    {canWrite && rec.status !== 'settled' ? (
                      <View className="flex-row gap-2 pt-0.5">
                        <View className="flex-1">
                          <Button
                            label="Record Return"
                            size="sm"
                            leftIcon={<ArrowDownLeft size={14} color={palette.primaryForeground} />}
                            onPress={() => handleRecordReturn(item)}
                          />
                        </View>
                        <View className="flex-1">
                          <Button
                            label="Write Off"
                            size="sm"
                            variant="secondary"
                            leftIcon={<Ban size={14} color={palette.foreground} />}
                            onPress={() => setWriteOffTarget(item)}
                          />
                        </View>
                      </View>
                    ) : null}
                  </Card>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {canWrite ? (
        <FloatingActionButton
          accessibilityLabel="Add advance"
          onPress={() =>
            router.push({
              pathname: '/expenses/entry',
              params: { prefillType: 'advance', prefillAdvanceDirection: 'given' },
            })
          }
          respectSafeArea
        />
      ) : null}

      <ConfirmDialog
        visible={writeOffTarget !== null}
        title="Write off remaining balance?"
        description={
          writeOffTarget
            ? `Write off ${formatPaise(computeReceivableRemainingPaise(writeOffTarget.receivable), { round: true, spaced: true })} owed by ${writeOffTarget.receivable.counterpartyName}? This settles the receivable and records the loss in this month's Cash Flow without creating a bank/cash transaction.`
            : ''
        }
        confirmLabel={writeOffMutation.isPending ? 'Writing Off...' : 'Write Off'}
        destructive
        onCancel={() => setWriteOffTarget(null)}
        onConfirm={() => {
          void handleConfirmWriteOff();
        }}
      />
    </SafeAreaView>
  );
}
