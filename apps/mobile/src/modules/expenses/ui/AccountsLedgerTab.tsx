import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Pencil,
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
  Separator,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatDisplayTime, formatPaise } from '@/core/utils';

import {
  type AccountLedgersReport,
  type AccountStatement,
  type AccountStatementEntry,
  type ExpenseCategory,
  formatLocalDateIso,
  getExpenseTimestamp,
  getFullMonthLabel,
  getFullMonthName,
  getTransactionInvestmentDirection,
  groupAccountStatementEntriesByDateDesc,
  type MonthWindow,
} from '../domain';

import { BankBadge } from './BankBadge';
import { CategoryBadge } from './categoryVisuals';

export interface AccountsLedgerTabProps {
  selectedMonth: MonthWindow;
  ledgers: AccountLedgersReport;
  categoryById: ReadonlyMap<string, ExpenseCategory>;
  canWrite: boolean;
  selectedLedgerAccountId: string | null;
  onSelectLedgerAccount: (sourceId: string | null) => void;
  onOpenOpeningBalances: (focusSourceId?: string | null) => void;
  onAddMissingTransaction: (sourceId: string) => void;
  onSelectTransaction: (expenseId: string) => void;
}

function formatTxnCount(count: number): string {
  return `${count} ${count === 1 ? 'txn' : 'txns'}`;
}

function formatCreditBalanceCaption(paise: number): string {
  if (paise < 0) {
    return `Due ${formatPaise(Math.abs(paise), { round: true })}`;
  }
  if (paise > 0) {
    return `Cr ${formatPaise(paise, { round: true })}`;
  }
  return 'Settled';
}

function formatRunningBalanceCaption(paise: number, isCreditCard: boolean): string {
  if (isCreditCard) {
    if (paise < 0) {
      return `Due ${formatPaise(Math.abs(paise))}`;
    }
    if (paise > 0) {
      return `Cr ${formatPaise(paise)}`;
    }
    return `Bal ${formatPaise(0)}`;
  }
  return `Bal ${formatPaise(paise)}`;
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
          {`Avail. to swipe: ${formatPaise(availableCreditPaise, { round: true })}`}
        </Text>
        <Text variant="caption" tabular>
          {`${creditUtilizationPct}% of ${formatPaise(creditLimitPaise, { round: true })}`}
        </Text>
      </View>
    </View>
  );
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
  const categoryLabel = category?.name ?? tx.categoryName;
  const isInflow = entry.direction === 'inflow';
  const isOutflow = entry.direction === 'outflow';
  const expenseTimestamp = getExpenseTimestamp(tx);
  const timeLabel = formatDisplayTime(expenseTimestamp);
  const invDir = getTransactionInvestmentDirection(tx);
  const isInvestment = tx.type === 'investment';
  const isInvestmentIn = isInvestment && invDir === 'in';
  const typeTag =
    tx.type === 'refund'
      ? 'Refund'
      : isInvestment
        ? isInvestmentIn
          ? 'Redeem'
          : 'Invest'
        : null;
  const secondaryRightLabel =
    typeTag && timeLabel ? `${typeTag} · ${timeLabel}` : (timeLabel ?? typeTag);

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
        <View className="flex-row items-center justify-between gap-2">
          <Text
            variant="body"
            numberOfLines={1}
            className={
              entry.isMissingTransferDirection
                ? 'flex-1 font-medium uppercase text-muted-foreground'
                : 'flex-1 font-medium uppercase'
            }
          >
            {title}
          </Text>
          <AmountText
            paise={tx.amountPaise}
            sign={isInflow ? 'plus' : isOutflow ? 'minus' : 'none'}
            tone={isInflow ? 'income' : isOutflow ? 'expense' : 'muted'}
          />
        </View>
        <View className="flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
            <Text variant="caption" numberOfLines={1} className="shrink">
              {categoryLabel}
            </Text>
            {entry.isMissingTransferDirection ? (
              <Badge label="Set In/Out" variant="warning" />
            ) : null}
          </View>
          {secondaryRightLabel ? (
            <Text variant="caption" tabular>
              {secondaryRightLabel}
            </Text>
          ) : null}
        </View>
        {showRunningBalance ? (
          <Text variant="caption" tabular className="text-foreground/80">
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
  categoryById,
  canWrite,
  selectedLedgerAccountId,
  onSelectLedgerAccount,
  onOpenOpeningBalances,
  onAddMissingTransaction,
  onSelectTransaction,
}: AccountsLedgerTabProps) {
  const { palette } = useTheme();
  const selectedMonthName = getFullMonthName(selectedMonth.month);
  const selectedMonthFullLabel = getFullMonthLabel(selectedMonth);

  const selectedAccountStatement: AccountStatement | null = useMemo(() => {
    if (!selectedLedgerAccountId || selectedLedgerAccountId === 'src_other') {
      return null;
    }
    return ledgers.allAccounts.find((a) => a.sourceId === selectedLedgerAccountId) ?? null;
  }, [ledgers.allAccounts, selectedLedgerAccountId]);

  const isViewingOther = selectedLedgerAccountId === 'src_other';

  // Drill-down: Account Ledger statement (normal account or Other)
  if (selectedAccountStatement || isViewingOther) {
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
                      selectedMonthFullLabel,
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
              {`${missingCount} ${missingCount === 1 ? 'transfer is' : 'transfers are'} missing an In/Out direction and currently count as ₹0. Tap the entry below to set its direction.`}
            </Text>
          </View>
        ) : null}

        {entries.length === 0 ? (
          <EmptyState
            icon={<Receipt size={24} color={palette.primary} />}
            title="No transactions"
            description={`No transactions recorded for this source in ${selectedMonthFullLabel}.`}
          />
        ) : (
          <View className="gap-3">
            {groupAccountStatementEntriesByDateDesc(entries).map((group) => (
              <View key={group.date} className="gap-1.5">
                <View className="flex-row items-center justify-between px-1">
                  <Text variant="caption" className="font-semibold text-muted-foreground">
                    {formatSectionDateHeader(group.date)}
                  </Text>
                  {!isViewingOther ? (
                    isCreditCard ? (
                      group.closingBalancePaise < 0 ? (
                        <View className="flex-row items-center gap-1">
                          <Text variant="caption" className="font-medium text-muted-foreground">
                            Due
                          </Text>
                          <AmountText
                            paise={Math.abs(group.closingBalancePaise)}
                            size="sm"
                            sign="none"
                            tone="destructive"
                          />
                        </View>
                      ) : group.closingBalancePaise > 0 ? (
                        <View className="flex-row items-center gap-1">
                          <Text variant="caption" className="font-medium text-muted-foreground">
                            Cr
                          </Text>
                          <AmountText
                            paise={group.closingBalancePaise}
                            size="sm"
                            sign="plus"
                            tone="income"
                          />
                        </View>
                      ) : (
                        <AmountText paise={0} size="sm" sign="none" tone="muted" />
                      )
                    ) : (
                      <AmountText
                        paise={group.closingBalancePaise}
                        size="sm"
                        sign="auto"
                        tone={group.closingBalancePaise < 0 ? 'destructive' : 'muted'}
                      />
                    )
                  ) : null}
                </View>

                <Card className="px-3 py-1">
                  {group.entries.map((entry, idx) => (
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
                </Card>
              </View>
            ))}
          </View>
        )}

        {!isViewingOther && selectedAccountStatement ? (
          <Card className="px-3 py-2.5">
            <View className="flex-row items-center justify-between">
              <Text variant="caption" className="font-medium">
                {`Opening Balance (${selectedMonthName})`}
              </Text>
              <AmountText
                paise={selectedAccountStatement.openingBalancePaise}
                size="sm"
                sign="auto"
                tone="muted"
              />
            </View>
          </Card>
        ) : null}
      </View>
    );
  }

  return (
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
                {`${ledgers.missingTransferDirectionCount} ${ledgers.missingTransferDirectionCount === 1 ? 'transfer is' : 'transfers are'} missing an In/Out direction (₹0 impact). Tap to update.`}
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
                          {`Open ${formatPaise(acc.openingBalancePaise, { round: true })} · ${formatTxnCount(acc.transactionCount)}`}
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
    </View>
  );
}
