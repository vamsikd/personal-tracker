import {
  AlertTriangle,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Pencil,
  PieChart,
  Plus,
  Receipt,
} from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/feedback';
import {
  AmountText,
  Badge,
  Button,
  Card,
  InfoTip,
  SectionCard,
  SegmentedControl,
  Separator,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

import {
  type AccountLedgersReport,
  type AccountStatement,
  type AccountStatementEntry,
  compareExpensesByRecency,
  type Expense,
  type ExpenseCategory,
  type MonthWindow,
  type PaymentSource,
  type PaymentSourceBreakdownItem,
} from '../domain';

import { BankBadge } from './BankBadge';
import { CategoryBadge } from './categoryVisuals';
import {
  BreakdownDrilldownView,
  BreakdownListRow,
  BreakdownSummaryRow,
} from './SpendBreakdownRow';

export type AccountsTabMode = 'ledger' | 'spend_only';

export interface AccountsLedgerTabProps {
  selectedMonth: MonthWindow;
  ledgers: AccountLedgersReport;
  spendBreakdown: readonly PaymentSourceBreakdownItem[];
  monthExpenses: readonly Expense[];
  categoryById: ReadonlyMap<string, ExpenseCategory>;
  sourceById: ReadonlyMap<string, PaymentSource>;
  canWrite: boolean;
  mode: AccountsTabMode;
  onModeChange: (next: AccountsTabMode) => void;
  selectedLedgerAccountId: string | null;
  onSelectLedgerAccount: (sourceId: string | null) => void;
  selectedSpendSourceId: string | null;
  onSelectSpendSource: (sourceId: string | null) => void;
  onOpenOpeningBalances: (focusSourceId?: string | null) => void;
  onAddMissingTransaction: (sourceId: string) => void;
  onSelectTransaction: (expenseId: string) => void;
  isMonthClosed?: boolean;
  nextMonthShortLabel?: string;
  onOpenCloseMonth?: () => void;
}

function formatTxnCount(count: number): string {
  return `${count} ${count === 1 ? 'txn' : 'txns'}`;
}

function formatCreditBalanceCaption(paise: number): string {
  if (paise < 0) {
    return `Due ${formatPaise(Math.abs(paise), { round: true, spaced: true })}`;
  }
  if (paise > 0) {
    return `Cr ${formatPaise(paise, { round: true, spaced: true })}`;
  }
  return 'Settled';
}

function formatRunningBalanceCaption(paise: number, isCreditCard: boolean): string {
  if (isCreditCard) {
    if (paise < 0) {
      return `Due ${formatPaise(Math.abs(paise), { spaced: true })}`;
    }
    if (paise > 0) {
      return `Cr ${formatPaise(paise, { spaced: true })}`;
    }
    return `Bal ${formatPaise(0, { spaced: true })}`;
  }
  return `Bal ${formatPaise(paise, { spaced: true })}`;
}

function CreditLimitBar({
  creditLimitPaise,
  availableCreditPaise,
  creditUtilizationPct,
}: {
  creditLimitPaise: number;
  availableCreditPaise: number;
  creditUtilizationPct: number;
}) {
  const { palette } = useTheme();
  const barPct = Math.min(100, Math.max(0, creditUtilizationPct));
  const barColor =
    creditUtilizationPct >= 90
      ? palette.destructive
      : creditUtilizationPct >= 75
        ? palette.warning
        : palette.primary;

  return (
    <View className="gap-1 pt-1">
      <View className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        {barPct > 0 ? (
          <View
            style={{ width: `${Math.max(3, barPct)}%`, backgroundColor: barColor }}
            className="h-full rounded-full"
          />
        ) : null}
      </View>
      <View className="flex-row items-center justify-between gap-2">
        <Text variant="caption" tabular className="font-medium">
          {`Avail. to swipe: ${formatPaise(availableCreditPaise, { round: true, spaced: true })}`}
        </Text>
        <Text variant="caption" tabular>
          {`${creditUtilizationPct}% of ${formatPaise(creditLimitPaise, { round: true, spaced: true })}`}
        </Text>
      </View>
    </View>
  );
}

function StatementEntryRow({
  entry,
  category,
  isCreditCard,
  showRunningBalance,
  onPress,
}: {
  entry: AccountStatementEntry;
  category?: ExpenseCategory;
  isCreditCard: boolean;
  showRunningBalance: boolean;
  onPress: () => void;
}) {
  const tx = entry.transaction;
  const title =
    tx.type === 'advance'
      ? tx.receivable?.counterpartyName || tx.merchant?.trim() || tx.notes?.trim() || 'Advance'
      : tx.merchant?.trim() || tx.notes?.trim() || tx.categoryName;
  const dateLabel = formatDisplayDate(tx.transactionDate);
  const categoryLabel = category?.name ?? tx.categoryName;
  const isInflow = entry.direction === 'inflow';
  const isOutflow = entry.direction === 'outflow';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${title} transaction`}
      onPress={onPress}
      className="min-h-[54px] flex-row items-center gap-3 py-2 active:opacity-75"
    >
      <CategoryBadge
        icon={category?.icon ?? (tx.type === 'advance' ? 'arrow-left-right' : 'tag')}
        colorToken={category?.colorToken ?? (tx.type === 'advance' ? 'amber' : 'blue')}
        size="md"
      />
      <View className="flex-1 gap-0.5">
        <Text
          variant="body"
          numberOfLines={1}
          className={
            entry.isMissingTransferDirection
              ? 'font-medium uppercase text-muted-foreground'
              : 'font-medium uppercase'
          }
        >
          {title}
        </Text>
        <View className="flex-row items-center gap-1.5">
          <Text variant="caption" numberOfLines={1} tabular className="shrink">
            {`${dateLabel} · ${categoryLabel}`}
          </Text>
          {entry.isMissingTransferDirection ? (
            <Badge label="Set In/Out" variant="warning" />
          ) : null}
        </View>
      </View>
      <View className="items-end gap-0.5">
        <AmountText
          paise={tx.amountPaise}
          sign={isInflow ? 'plus' : isOutflow ? 'minus' : 'none'}
          tone={isInflow ? 'income' : isOutflow ? 'expense' : 'muted'}
        />
        {showRunningBalance ? (
          <Text variant="caption" tabular>
            {formatRunningBalanceCaption(entry.runningBalanceAfterPaise, isCreditCard)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function AccountsLedgerTab({
  selectedMonth,
  ledgers,
  spendBreakdown,
  monthExpenses,
  categoryById,
  sourceById,
  canWrite,
  mode,
  onModeChange,
  selectedLedgerAccountId,
  onSelectLedgerAccount,
  selectedSpendSourceId,
  onSelectSpendSource,
  onOpenOpeningBalances,
  onAddMissingTransaction,
  onSelectTransaction,
  isMonthClosed = false,
  nextMonthShortLabel,
  onOpenCloseMonth,
}: AccountsLedgerTabProps) {
  const { palette } = useTheme();

  const totalSourceOutflowPaise = useMemo(
    () => spendBreakdown.reduce((sum, src) => sum + src.amountPaise, 0),
    [spendBreakdown],
  );

  const selectedSpendSummary = useMemo(
    () =>
      selectedSpendSourceId
        ? (spendBreakdown.find((s) => s.paymentSourceId === selectedSpendSourceId) ?? null)
        : null,
    [selectedSpendSourceId, spendBreakdown],
  );

  const selectedSpendTransactions = useMemo(
    () =>
      selectedSpendSourceId
        ? monthExpenses
            .filter(
              (item) =>
                (item.type === 'expense' ||
                  (item.type === 'advance' && item.advanceDirection === 'given')) &&
                (item.paymentSourceId ?? 'src_other') === selectedSpendSourceId,
            )
            .sort(compareExpensesByRecency)
        : [],
    [monthExpenses, selectedSpendSourceId],
  );

  const selectedAccountStatement: AccountStatement | null = useMemo(() => {
    if (!selectedLedgerAccountId || selectedLedgerAccountId === 'src_other') {
      return null;
    }
    return ledgers.allAccounts.find((a) => a.sourceId === selectedLedgerAccountId) ?? null;
  }, [ledgers.allAccounts, selectedLedgerAccountId]);

  const isViewingOther = selectedLedgerAccountId === 'src_other';

  // Drill-down: Account Ledger statement (normal account or Other)
  if (mode === 'ledger' && (selectedAccountStatement || isViewingOther)) {
    const isCreditCard = selectedAccountStatement?.sourceType === 'credit_card';
    const entries = isViewingOther
      ? ledgers.otherSourceSummary.entries
      : (selectedAccountStatement?.entries ?? []);
    const inflowsPaise = isViewingOther
      ? ledgers.otherSourceSummary.inflowsPaise
      : (selectedAccountStatement?.inflowsPaise ?? 0);
    const outflowsPaise = isViewingOther
      ? ledgers.otherSourceSummary.outflowsPaise
      : (selectedAccountStatement?.outflowsPaise ?? 0);
    const missingCount = isViewingOther
      ? ledgers.otherSourceSummary.missingTransferDirectionCount
      : (selectedAccountStatement?.missingTransferDirectionCount ?? 0);

    return (
      <View className="gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to accounts"
          onPress={() => onSelectLedgerAccount(null)}
          className="min-h-[40px] flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
        >
          <ChevronLeft size={16} color={palette.primary} />
          <Text variant="caption" className="font-semibold text-primary">
            Back to Accounts
          </Text>
        </Pressable>

        <Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <BankBadge
              name={isViewingOther ? 'Other' : (selectedAccountStatement?.sourceName ?? '')}
              institutionName={selectedAccountStatement?.institutionName}
              sourceType={isViewingOther ? 'other' : selectedAccountStatement?.sourceType}
              size="md"
            />
            <View className="flex-1 gap-0.5">
              <Text variant="body" numberOfLines={1} className="font-semibold">
                {isViewingOther ? 'Other (Unassigned)' : selectedAccountStatement?.sourceName}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {isViewingOther
                  ? `Excluded from Bank & Cash totals · ${formatTxnCount(entries.length)}`
                  : [
                      selectedAccountStatement?.institutionName,
                      selectedAccountStatement?.lastFourDigits
                        ? `•••• ${selectedAccountStatement.lastFourDigits}`
                        : null,
                      selectedMonth.fullLabel,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </Text>
            </View>
          </View>

          {!isViewingOther && selectedAccountStatement ? (
            <View className="flex-row items-end justify-between gap-2">
              <View className="gap-0.5">
                <Text variant="caption">
                  {isCreditCard
                    ? selectedAccountStatement.closingBalancePaise < 0
                      ? 'Outstanding Due'
                      : selectedAccountStatement.closingBalancePaise > 0
                        ? 'Credit Balance'
                        : 'Closing Balance'
                    : 'Closing Balance'}
                </Text>
                <AmountText
                  paise={
                    isCreditCard
                      ? Math.abs(selectedAccountStatement.closingBalancePaise)
                      : selectedAccountStatement.closingBalancePaise
                  }
                  size="hero"
                  sign={
                    isCreditCard
                      ? selectedAccountStatement.closingBalancePaise > 0
                        ? 'plus'
                        : 'none'
                      : 'auto'
                  }
                  tone={
                    isCreditCard
                      ? selectedAccountStatement.closingBalancePaise < 0
                        ? 'destructive'
                        : selectedAccountStatement.closingBalancePaise > 0
                          ? 'income'
                          : 'default'
                      : selectedAccountStatement.closingBalancePaise < 0
                        ? 'destructive'
                        : 'default'
                  }
                />
              </View>
              <View className="items-end gap-0.5">
                <Text variant="caption">Opening</Text>
                <AmountText
                  paise={selectedAccountStatement.openingBalancePaise}
                  size="sm"
                  sign="auto"
                  tone="muted"
                />
              </View>
            </View>
          ) : null}

          <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption">Inflows</Text>
              <AmountText
                paise={inflowsPaise}
                size="sm"
                sign={inflowsPaise > 0 ? 'plus' : 'none'}
                tone={inflowsPaise > 0 ? 'income' : 'muted'}
              />
            </View>
            <View className="mx-2 h-7 w-px bg-border" />
            <View className="flex-1 items-center gap-0.5">
              <Text variant="caption">Outflows</Text>
              <AmountText
                paise={outflowsPaise}
                size="sm"
                sign={outflowsPaise > 0 ? 'minus' : 'none'}
                tone={outflowsPaise > 0 ? 'destructive' : 'muted'}
              />
            </View>
          </View>

          {selectedAccountStatement &&
          isCreditCard &&
          selectedAccountStatement.creditLimitPaise !== null &&
          selectedAccountStatement.availableCreditPaise !== null &&
          selectedAccountStatement.creditUtilizationPct !== null ? (
            <CreditLimitBar
              creditLimitPaise={selectedAccountStatement.creditLimitPaise}
              availableCreditPaise={selectedAccountStatement.availableCreditPaise}
              creditUtilizationPct={selectedAccountStatement.creditUtilizationPct}
            />
          ) : null}

          {isViewingOther ? (
            <Text variant="caption">
              Tap any entry below to assign its real bank account, credit card, or Cash source so
              statement balances stay accurate.
            </Text>
          ) : canWrite && selectedAccountStatement ? (
            <View className="flex-row gap-2.5 pt-1">
              <Button
                label="Edit Opening"
                variant="secondary"
                size="sm"
                leftIcon={<Pencil size={14} color={palette.foreground} />}
                onPress={() => onOpenOpeningBalances(selectedAccountStatement.sourceId)}
                className="flex-1"
              />
              <Button
                label="Add Missing"
                variant="primary"
                size="sm"
                leftIcon={<Plus size={14} color={palette.primaryForeground} />}
                onPress={() => onAddMissingTransaction(selectedAccountStatement.sourceId)}
                className="flex-1"
              />
            </View>
          ) : null}
        </Card>

        {missingCount > 0 ? (
          <View className="flex-row items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5">
            <View className="mt-0.5">
              <AlertTriangle size={16} color={palette.warning} />
            </View>
            <Text variant="caption" className="flex-1 text-foreground">
              {`${missingCount} ${missingCount === 1 ? 'transfer is' : 'transfers are'} missing an In/Out direction and currently count as ₹ 0. Tap the entry below to set its direction.`}
            </Text>
          </View>
        ) : null}

        <SectionCard
          title="Statement Entries"
          icon={<Receipt size={16} color={palette.primary} />}
          count={entries.length}
          compact
        >
          {!isViewingOther && selectedAccountStatement ? (
            <View className="flex-row items-center justify-between border-b border-border py-2">
              <Text variant="caption" className="font-medium">
                {`Opening Balance (${selectedMonth.shortLabel})`}
              </Text>
              <AmountText
                paise={selectedAccountStatement.openingBalancePaise}
                size="sm"
                sign="auto"
                tone="muted"
              />
            </View>
          ) : null}

          {entries.length === 0 ? (
            <Text variant="caption" className="py-3">
              {`No transactions recorded for this source in ${selectedMonth.fullLabel}.`}
            </Text>
          ) : (
            <View>
              {entries.map((entry, idx) => (
                <React.Fragment key={entry.transaction.id}>
                  {idx > 0 ? <Separator /> : null}
                  <StatementEntryRow
                    entry={entry}
                    category={categoryById.get(entry.transaction.categoryId)}
                    isCreditCard={isCreditCard}
                    showRunningBalance={!isViewingOther}
                    onPress={() => onSelectTransaction(entry.transaction.id)}
                  />
                </React.Fragment>
              ))}
            </View>
          )}
        </SectionCard>
      </View>
    );
  }

  // Drill-down: Spend Only breakdown
  if (mode === 'spend_only' && selectedSpendSummary) {
    const meta = sourceById.get(selectedSpendSummary.paymentSourceId);
    return (
      <BreakdownDrilldownView
        backLabel="Back to Accounts"
        onBack={() => onSelectSpendSource(null)}
        summary={
          <BreakdownSummaryRow
            icon={
              <BankBadge
                name={selectedSpendSummary.paymentSourceName}
                institutionName={meta?.institutionName}
                sourceType={meta?.sourceType}
                size="sm"
              />
            }
            title={selectedSpendSummary.paymentSourceName}
            amountPaise={selectedSpendSummary.amountPaise}
            percentage={selectedSpendSummary.sharePct}
            denominatorPaise={totalSourceOutflowPaise}
            barColor={palette.primary}
          />
        }
        transactions={selectedSpendTransactions}
        categoryById={categoryById}
        onSelectTransaction={onSelectTransaction}
      />
    );
  }

  return (
    <View className="gap-3">
      <SegmentedControl<AccountsTabMode>
        accessibilityLabel="Accounts view mode"
        value={mode}
        onChange={(next) => {
          onModeChange(next);
          onSelectLedgerAccount(null);
          onSelectSpendSource(null);
        }}
        options={[
          {
            value: 'ledger',
            label: 'Account Ledger',
            renderIcon: (selected) => (
              <Landmark
                size={14}
                color={selected ? palette.primary : palette.mutedForeground}
              />
            ),
          },
          {
            value: 'spend_only',
            label: 'Spend Only',
            renderIcon: (selected) => (
              <PieChart
                size={14}
                color={selected ? palette.primary : palette.mutedForeground}
              />
            ),
          },
        ]}
      />

      {mode === 'spend_only' ? (
        <View className="gap-3">
          <Card className="px-3 py-2.5">
            <Text variant="caption">
              Spend-only view: shows expenses and advances given at full swipe amount. Excludes
              income, refunds, investments, and transfers.
            </Text>
          </Card>

          <SectionCard
            title="By Payment Source"
            icon={<CreditCard size={16} color={palette.primary} />}
            count={spendBreakdown.length}
            compact
          >
            {spendBreakdown.length === 0 ? (
              <Text variant="caption">
                {`No expenses recorded for ${selectedMonth.fullLabel}.`}
              </Text>
            ) : (
              <View className="gap-3 pt-1">
                {spendBreakdown.map((src, idx) => {
                  const meta = sourceById.get(src.paymentSourceId);
                  return (
                    <React.Fragment key={src.paymentSourceId}>
                      {idx > 0 ? <Separator /> : null}
                      <BreakdownListRow
                        icon={
                          <BankBadge
                            name={src.paymentSourceName}
                            institutionName={meta?.institutionName}
                            sourceType={meta?.sourceType}
                            size="sm"
                          />
                        }
                        title={src.paymentSourceName}
                        transactionCount={src.transactionCount}
                        amountPaise={src.amountPaise}
                        percentage={src.sharePct}
                        denominatorPaise={totalSourceOutflowPaise}
                        barColor={palette.primary}
                        onPress={() => onSelectSpendSource(src.paymentSourceId)}
                      />
                    </React.Fragment>
                  );
                })}
              </View>
            )}
          </SectionCard>
        </View>
      ) : (
        <View className="gap-3">
          <Card className="gap-3">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5">
                <Text variant="caption" className="font-medium">
                  Net Liquid
                </Text>
                <InfoTip
                  title="Net Liquid"
                  message='Bank & Cash closing balances minus Credit Card outstanding dues for this month. Excludes the unassigned "Other" source.'
                />
              </View>
              {canWrite ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit opening balances"
                  onPress={() => onOpenOpeningBalances(null)}
                  className="min-h-[36px] flex-row items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 active:opacity-75"
                >
                  <Pencil size={13} color={palette.primary} />
                  <Text variant="caption" className="font-semibold text-primary">
                    Opening Balances
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <AmountText
              paise={ledgers.netLiquidPaise}
              round
              size="hero"
              sign="auto"
              tone={ledgers.netLiquidPaise < 0 ? 'destructive' : 'default'}
            />

            <View className="flex-row items-center rounded-xl border border-border bg-muted/60 px-2.5 py-2">
              <View className="flex-1 items-center gap-0.5">
                <Text variant="caption">Bank &amp; Cash</Text>
                <AmountText
                  paise={ledgers.totalBankAndCashClosingPaise}
                  round
                  size="sm"
                  sign="auto"
                />
              </View>
              <View className="mx-2 h-7 w-px bg-border" />
              <View className="flex-1 items-center gap-0.5">
                <Text variant="caption">Credit Cards</Text>
                <AmountText
                  paise={ledgers.totalCreditCardClosingPaise}
                  round
                  size="sm"
                  sign="auto"
                  tone={
                    ledgers.totalCreditCardClosingPaise < 0
                      ? 'destructive'
                      : ledgers.totalCreditCardClosingPaise > 0
                        ? 'income'
                        : 'muted'
                  }
                />
              </View>
            </View>
          </Card>

          {ledgers.otherSourceSummary.transactionCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Review unassigned Other transactions"
              onPress={() => onSelectLedgerAccount('src_other')}
              className="flex-row items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 active:opacity-80"
            >
              <AlertTriangle size={16} color={palette.warning} />
              <Text variant="caption" className="flex-1 text-foreground">
                {`${formatTxnCount(ledgers.otherSourceSummary.transactionCount)} under "Other" excluded from Bank & Cash totals. Tap to review.`}
              </Text>
              <ChevronRight size={16} color={palette.warning} />
            </Pressable>
          ) : null}

          {ledgers.missingTransferDirectionCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fix transfer missing direction"
              onPress={() => {
                const first = ledgers.missingTransferDirectionTransactions[0];
                if (first) {
                  onSelectTransaction(first.id);
                }
              }}
              className="flex-row items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 active:opacity-80"
            >
              <AlertTriangle size={16} color={palette.warning} />
              <Text variant="caption" className="flex-1 text-foreground">
                {`${ledgers.missingTransferDirectionCount} ${ledgers.missingTransferDirectionCount === 1 ? 'transfer is' : 'transfers are'} missing an In/Out direction (₹ 0 impact). Tap to update.`}
              </Text>
              <ChevronRight size={16} color={palette.warning} />
            </Pressable>
          ) : null}

          <SectionCard
            title="Bank Accounts & Cash"
            icon={<Landmark size={16} color={palette.primary} />}
            count={ledgers.bankAndCash.length}
            compact
          >
            {ledgers.bankAndCash.length === 0 ? (
              <EmptyState
                icon={<Landmark size={20} color={palette.primary} />}
                title="No bank accounts configured"
                description="Add your bank accounts in Expense Settings → Payment Sources to track real-money statements."
              />
            ) : (
              <View className="pt-1">
                {ledgers.bankAndCash.map((acc, idx) => (
                  <React.Fragment key={acc.sourceId}>
                    {idx > 0 ? <Separator /> : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${acc.sourceName} statement`}
                      onPress={() => onSelectLedgerAccount(acc.sourceId)}
                      className="min-h-[54px] flex-row items-center gap-3 py-2 active:opacity-75"
                    >
                      <BankBadge
                        name={acc.sourceName}
                        institutionName={acc.institutionName}
                        sourceType={acc.sourceType}
                        size="sm"
                      />
                      <View className="flex-1 gap-0.5">
                        <Text variant="body" numberOfLines={1} className="font-medium">
                          {acc.sourceName}
                        </Text>
                        <Text variant="caption" tabular numberOfLines={1}>
                          {`Open ${formatPaise(acc.openingBalancePaise, { round: true, spaced: true })} · ${formatTxnCount(acc.transactionCount)}`}
                        </Text>
                      </View>
                      <View className="flex-row items-center gap-1">
                        <AmountText
                          paise={acc.closingBalancePaise}
                          round
                          sign="auto"
                          tone={acc.closingBalancePaise < 0 ? 'destructive' : 'default'}
                        />
                        <ChevronRight size={16} color={palette.mutedForeground} />
                      </View>
                    </Pressable>
                  </React.Fragment>
                ))}
              </View>
            )}
          </SectionCard>

          {ledgers.creditCards.length > 0 ? (
            <SectionCard
              title="Credit Cards"
              icon={<CreditCard size={16} color={palette.primary} />}
              count={ledgers.creditCards.length}
              compact
            >
              <View className="gap-2 pt-1">
                {ledgers.creditCards.map((acc, idx) => {
                  const hasLimit =
                    acc.creditLimitPaise !== null &&
                    acc.availableCreditPaise !== null &&
                    acc.creditUtilizationPct !== null;
                  return (
                    <React.Fragment key={acc.sourceId}>
                      {idx > 0 ? <Separator /> : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${acc.sourceName} statement`}
                        onPress={() => onSelectLedgerAccount(acc.sourceId)}
                        className="min-h-[54px] gap-1.5 py-2 active:opacity-75"
                      >
                        <View className="flex-row items-center gap-3">
                          <BankBadge
                            name={acc.sourceName}
                            institutionName={acc.institutionName}
                            sourceType={acc.sourceType}
                            size="sm"
                          />
                          <View className="flex-1 gap-0.5">
                            <Text variant="body" numberOfLines={1} className="font-medium">
                              {acc.sourceName}
                            </Text>
                            <Text variant="caption" tabular numberOfLines={1}>
                              {`${formatCreditBalanceCaption(acc.closingBalancePaise)} · ${formatTxnCount(acc.transactionCount)}`}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-1">
                            <AmountText
                              paise={Math.abs(acc.closingBalancePaise)}
                              round
                              sign={acc.closingBalancePaise > 0 ? 'plus' : 'none'}
                              tone={
                                acc.closingBalancePaise < 0
                                  ? 'destructive'
                                  : acc.closingBalancePaise > 0
                                    ? 'income'
                                    : 'muted'
                              }
                            />
                            <ChevronRight size={16} color={palette.mutedForeground} />
                          </View>
                        </View>

                        {hasLimit ? (
                          <CreditLimitBar
                            creditLimitPaise={acc.creditLimitPaise!}
                            availableCreditPaise={acc.availableCreditPaise!}
                            creditUtilizationPct={acc.creditUtilizationPct!}
                          />
                        ) : null}
                      </Pressable>
                    </React.Fragment>
                  );
                })}
              </View>
            </SectionCard>
          ) : null}

          {canWrite && onOpenCloseMonth && nextMonthShortLabel ? (
            <Button
              label={`${isMonthClosed ? 'Re-close' : 'Close'} ${selectedMonth.shortLabel} → Carry to ${nextMonthShortLabel}`}
              variant="secondary"
              leftIcon={<CalendarCheck2 size={16} color={palette.foreground} />}
              onPress={onOpenCloseMonth}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}
