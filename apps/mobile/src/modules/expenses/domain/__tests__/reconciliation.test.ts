import { getFullMonthLabel, getFullMonthName } from '../analytics';
import {
  buildClosedCurrentMonthSnapshot,
  buildCloseMonthEntries,
  buildNextMonthCarryForwardSnapshot,
  computeAccountLedgers,
  computeAccountStatement,
  computeAllocationBucketEntries,
  computeAllocationReport,
  computeBucketLedgerEntries,
  computeCurrentMonthSavingsEntries,
  computeMonthReconciliation,
  computePendingReceivablesAsOfPaise,
  CURRENT_MONTH_SAVINGS_BUCKET_ID,
  groupAccountStatementEntriesByDateDesc,
  hasCurrentMonthSavingsActivity,
  isMonthSettlementWindowOpen,
  resolveLedgerTransactionDeltaPaise,
  selectTopAccounts,
  selectTopAllocations,
} from '../reconciliation';
import {
  type AllocationBucket,
  type AllocationEntry,
  type BudgetConfig,
  buildMonthlyClosingEntryId,
  buildSavingsSweepEntryId,
  buildTransaction,
  type BuildTransactionInput,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type MonthlyBalanceSnapshot,
  type PaymentSource,
} from '../types';

const NOW = '2026-12-15T10:00:00.000Z';
const LATER = '2026-12-20T10:00:00.000Z';

function makeSource(
  overrides: Partial<PaymentSource> & { id: string; friendlyName: string },
): PaymentSource {
  return {
    createdByUid: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    institutionName: 'Example Bank',
    sourceType: 'bank_account',
    lastFourDigits: '1234',
    isActive: true,
    ...overrides,
  };
}

function makeTx(overrides: Partial<BuildTransactionInput> & { id: string }): Expense {
  return buildTransaction({
    createdByUid: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    amountPaise: 100_000,
    type: 'expense',
    categoryId: 'cat_groceries',
    categoryName: 'Groceries',
    merchant: 'Example Merchant',
    notes: null,
    transactionDate: '2026-12-10',
    paymentSourceId: 'bank_1',
    paymentSourceName: 'Example Bank',
    sourceType: 'bank_account',
    cardLastFour: '1234',
    entryMethod: 'manual',
    smsMessageHash: null,
    ...overrides,
  });
}

function makeBucket(
  overrides: Partial<AllocationBucket> & { id: string; name: string },
): AllocationBucket {
  return {
    createdByUid: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    kind: 'standalone',
    linkedCategoryId: null,
    defaultMonthlyAllocationPaise: null,
    icon: 'wallet',
    colorToken: 'blue',
    isActive: true,
    sortOrder: 0,
    ...overrides,
  };
}

function makeSnapshot(
  overrides: Partial<MonthlyBalanceSnapshot> & { monthKey: string },
): MonthlyBalanceSnapshot {
  return {
    id: overrides.monthKey,
    createdByUid: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    accountOpeningsPaise: {},
    allocationOpeningsPaise: {},
    allocationContributionOverridesPaise: {},
    allocationAdjustmentsPaise: {},
    closedAt: null,
    closedByUid: null,
    ...overrides,
  };
}

describe('reconciliation & account ledger engine (BOW-14)', () => {
  describe('resolveLedgerTransactionDeltaPaise', () => {
    it('maps all 6 transaction types to full-amount signed deltas without guessing missing transfer directions', () => {
      expect(resolveLedgerTransactionDeltaPaise(makeTx({ id: 't1', type: 'income', amountPaise: 500_000 }))).toEqual({
        direction: 'inflow',
        signedDeltaPaise: 500_000,
      });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't2', type: 'refund', amountPaise: 120_000, linkedTransactionId: 'shared-1' }),
        ),
      ).toEqual({ direction: 'inflow', signedDeltaPaise: 120_000 });
      expect(resolveLedgerTransactionDeltaPaise(makeTx({ id: 't3', type: 'expense', amountPaise: 300_000 }))).toEqual({
        direction: 'outflow',
        signedDeltaPaise: -300_000,
      });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't4', type: 'investment', investmentDirection: 'out', amountPaise: 200_000 }),
        ),
      ).toEqual({ direction: 'outflow', signedDeltaPaise: -200_000 });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't5', type: 'investment', investmentDirection: 'in', amountPaise: 150_000 }),
        ),
      ).toEqual({ direction: 'inflow', signedDeltaPaise: 150_000 });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't6', type: 'advance', advanceDirection: 'given', amountPaise: 80_000 }),
        ),
      ).toEqual({ direction: 'outflow', signedDeltaPaise: -80_000 });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't7', type: 'advance', advanceDirection: 'received', amountPaise: 80_000 }),
        ),
      ).toEqual({ direction: 'inflow', signedDeltaPaise: 80_000 });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't8', type: 'transfer', transferDirection: 'in', amountPaise: 90_000 }),
        ),
      ).toEqual({ direction: 'inflow', signedDeltaPaise: 90_000 });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't9', type: 'transfer', transferDirection: 'out', amountPaise: 90_000 }),
        ),
      ).toEqual({ direction: 'outflow', signedDeltaPaise: -90_000 });
      expect(
        resolveLedgerTransactionDeltaPaise(
          makeTx({ id: 't10', type: 'transfer', transferDirection: null, amountPaise: 90_000 }),
        ),
      ).toEqual({ direction: 'unknown', signedDeltaPaise: 0 });
    });
  });

  describe('computeAccountStatement', () => {
    it('computes bank statement across all 6 transaction types with chronological running balance, tie-breaking, and soft-delete exclusion', () => {
      const bank = makeSource({ id: 'bank_1', friendlyName: 'Primary Bank' });
      const txs: Expense[] = [
        // Out of order intentionally + same-day timestamp tie-break by id
        makeTx({
          id: 'tx_b',
          transactionDate: '2026-12-05',
          transactionAt: '2026-12-05T09:00:00.000Z',
          type: 'expense',
          amountPaise: 100_000,
        }),
        makeTx({
          id: 'tx_a',
          transactionDate: '2026-12-05',
          transactionAt: '2026-12-05T09:00:00.000Z',
          type: 'refund',
          amountPaise: 25_000,
          linkedTransactionId: 'prev-shared',
        }),
        makeTx({
          id: 'tx_inc',
          transactionDate: '2026-12-01',
          type: 'income',
          amountPaise: 1_000_000,
        }),
        makeTx({
          id: 'tx_inv_out',
          transactionDate: '2026-12-07',
          type: 'investment',
          investmentDirection: 'out',
          amountPaise: 300_000,
        }),
        makeTx({
          id: 'tx_inv_in',
          transactionDate: '2026-12-08',
          type: 'investment',
          investmentDirection: 'in',
          amountPaise: 50_000,
        }),
        makeTx({
          id: 'tx_adv_out',
          transactionDate: '2026-12-10',
          type: 'advance',
          advanceDirection: 'given',
          amountPaise: 200_000,
        }),
        makeTx({
          id: 'tx_adv_in',
          transactionDate: '2026-12-11',
          type: 'advance',
          advanceDirection: 'received',
          amountPaise: 100_000,
        }),
        makeTx({
          id: 'tx_trf_out',
          transactionDate: '2026-12-12',
          type: 'transfer',
          transferDirection: 'out',
          amountPaise: 150_000,
        }),
        makeTx({
          id: 'tx_trf_in',
          transactionDate: '2026-12-13',
          type: 'transfer',
          transferDirection: 'in',
          amountPaise: 40_000,
        }),
        makeTx({
          id: 'tx_trf_unknown',
          transactionDate: '2026-12-14',
          type: 'transfer',
          transferDirection: null,
          amountPaise: 50_000,
        }),
        makeTx({
          id: 'tx_deleted',
          transactionDate: '2026-12-15',
          type: 'expense',
          amountPaise: 999_999,
          deletedAt: LATER,
        }),
        makeTx({
          id: 'tx_other_bank',
          transactionDate: '2026-12-15',
          type: 'expense',
          paymentSourceId: 'bank_2',
          amountPaise: 888_888,
        }),
      ];

      const stmt = computeAccountStatement({
        source: bank,
        transactions: txs,
        openingBalancePaise: 500_000,
      });

      expect(stmt.inflowsPaise).toBe(1_000_000 + 25_000 + 50_000 + 100_000 + 40_000);
      expect(stmt.outflowsPaise).toBe(100_000 + 300_000 + 200_000 + 150_000);
      expect(stmt.closingBalancePaise).toBe(500_000 + stmt.inflowsPaise - stmt.outflowsPaise);
      expect(stmt.closingBalancePaise).toBe(965_000);
      expect(stmt.missingTransferDirectionCount).toBe(1);
      expect(stmt.transactionCount).toBe(10);
      expect(stmt.availableCreditPaise).toBeNull();
      expect(stmt.creditUtilizationPct).toBeNull();
      expect(stmt.entries.map((e) => e.transaction.id)).toEqual([
        'tx_inc',
        'tx_a',
        'tx_b',
        'tx_inv_out',
        'tx_inv_in',
        'tx_adv_out',
        'tx_adv_in',
        'tx_trf_out',
        'tx_trf_in',
        'tx_trf_unknown',
      ]);
      expect(stmt.entries[0]?.runningBalanceAfterPaise).toBe(1_500_000);
      expect(stmt.entries[1]?.runningBalanceAfterPaise).toBe(1_525_000);
      expect(stmt.entries[2]?.runningBalanceAfterPaise).toBe(1_425_000);
      expect(stmt.entries[9]?.isMissingTransferDirection).toBe(true);
      expect(stmt.entries[9]?.runningBalanceAfterPaise).toBe(965_000);
    });

    it('tracks credit cards with negative debt, partial/full bill payment, overpaid credit balance, and credit limit availability', () => {
      const cardWithLimit = makeSource({
        id: 'cc_1',
        friendlyName: 'Example Rewards Card',
        sourceType: 'credit_card',
        lastFourDigits: '4521',
        creditLimitPaise: 1_000_000, // ₹10,000 limit
      });

      // Normal debt: opening -₹2,000, spend ₹3,000, partial payment +₹1,000 => closing -₹4,000
      const normalStmt = computeAccountStatement({
        source: cardWithLimit,
        openingBalancePaise: -200_000,
        transactions: [
          makeTx({
            id: 'cc_exp',
            type: 'expense',
            paymentSourceId: 'cc_1',
            sourceType: 'credit_card',
            amountPaise: 300_000,
          }),
          makeTx({
            id: 'cc_pay',
            type: 'transfer',
            transferDirection: 'in',
            paymentSourceId: 'cc_1',
            sourceType: 'credit_card',
            amountPaise: 100_000,
          }),
        ],
      });
      expect(normalStmt.closingBalancePaise).toBe(-400_000);
      expect(normalStmt.availableCreditPaise).toBe(600_000);
      expect(normalStmt.creditUtilizationPct).toBe(40);

      // Full payment => ₹0 due, full limit available
      const paidStmt = computeAccountStatement({
        source: cardWithLimit,
        openingBalancePaise: -300_000,
        transactions: [
          makeTx({
            id: 'cc_full_pay',
            type: 'transfer',
            transferDirection: 'in',
            paymentSourceId: 'cc_1',
            sourceType: 'credit_card',
            amountPaise: 300_000,
          }),
        ],
      });
      expect(paidStmt.closingBalancePaise).toBe(0);
      expect(paidStmt.availableCreditPaise).toBe(1_000_000);
      expect(paidStmt.creditUtilizationPct).toBe(0);

      // Overpaid credit balance (+₹500) => available credit exceeds limit, utilization clamped to 0
      const overpaidStmt = computeAccountStatement({
        source: cardWithLimit,
        openingBalancePaise: -100_000,
        transactions: [
          makeTx({
            id: 'cc_overpay',
            type: 'transfer',
            transferDirection: 'in',
            paymentSourceId: 'cc_1',
            sourceType: 'credit_card',
            amountPaise: 150_000,
          }),
        ],
      });
      expect(overpaidStmt.closingBalancePaise).toBe(50_000);
      expect(overpaidStmt.availableCreditPaise).toBe(1_050_000);
      expect(overpaidStmt.creditUtilizationPct).toBe(0);

      // No credit limit configured => null availability & utilization
      const noLimitStmt = computeAccountStatement({
        source: { ...cardWithLimit, creditLimitPaise: null },
        openingBalancePaise: -100_000,
        transactions: [],
      });
      expect(noLimitStmt.availableCreditPaise).toBeNull();
      expect(noLimitStmt.creditUtilizationPct).toBeNull();
    });
  });

  describe('computeAccountLedgers', () => {
    it('excludes src_other and null sources from totals, places Cash last, flags missing transfer directions, and includes inactive sources with activity', () => {
      const sources: PaymentSource[] = [
        makeSource({ id: 'src_cash', friendlyName: 'Cash', sourceType: 'cash', isBuiltIn: true, lastFourDigits: null }),
        makeSource({ id: 'src_other', friendlyName: 'Other', sourceType: 'other', isBuiltIn: true, lastFourDigits: null }),
        makeSource({ id: 'bank_z', friendlyName: 'Zebra Bank', sourceType: 'bank_account' }),
        makeSource({ id: 'bank_a', friendlyName: 'Alpha Bank', sourceType: 'bank_account' }),
        makeSource({ id: 'cc_1', friendlyName: 'Card One', sourceType: 'credit_card', creditLimitPaise: 500_000 }),
        makeSource({ id: 'bank_inactive_empty', friendlyName: 'Closed Empty', isActive: false }),
        makeSource({ id: 'bank_inactive_open', friendlyName: 'Closed With Balance', isActive: false }),
      ];

      const report = computeAccountLedgers({
        paymentSources: sources,
        snapshot: makeSnapshot({
          monthKey: '2026-12',
          accountOpeningsPaise: {
            bank_a: 1_000_000,
            bank_z: 200_000,
            src_cash: 50_000,
            cc_1: -100_000,
            bank_inactive_open: 25_000,
          },
        }),
        transactions: [
          makeTx({ id: 'o1', paymentSourceId: 'src_other', sourceType: 'other', amountPaise: 90_000 }),
          makeTx({
            id: 'o2',
            paymentSourceId: null,
            sourceType: 'other',
            type: 'transfer',
            transferDirection: null,
            amountPaise: 30_000,
          }),
          makeTx({
            id: 't_missing',
            paymentSourceId: 'bank_a',
            type: 'transfer',
            transferDirection: null,
            amountPaise: 40_000,
          }),
          makeTx({
            id: 't_orphan',
            paymentSourceId: 'removed_bank_9',
            paymentSourceName: 'Legacy Bank',
            sourceType: 'bank_account',
            type: 'income',
            amountPaise: 10_000,
          }),
        ],
      });

      expect(report.bankAndCash.map((a) => a.sourceId)).toEqual([
        'bank_a',
        'bank_inactive_open',
        'removed_bank_9',
        'bank_z',
        'src_cash',
      ]);
      expect(report.creditCards.map((a) => a.sourceId)).toEqual(['cc_1']);
      expect(report.totalBankAndCashOpeningPaise).toBe(1_275_000);
      expect(report.totalBankAndCashClosingPaise).toBe(1_285_000);
      expect(report.totalCreditCardOpeningPaise).toBe(-100_000);
      expect(report.totalCreditCardClosingPaise).toBe(-100_000);
      expect(report.netLiquidPaise).toBe(1_185_000);
      expect(report.otherSourceSummary.transactionCount).toBe(2);
      expect(report.otherSourceSummary.outflowsPaise).toBe(90_000);
      expect(report.otherSourceSummary.missingTransferDirectionCount).toBe(1);
      expect(report.missingTransferDirectionCount).toBe(2);
      expect(report.missingTransferDirectionTransactions.map((t) => t.id)).toEqual([
        'o2',
        't_missing',
      ]);
    });
  });

  describe('computePendingReceivablesAsOfPaise', () => {
    it('filters receivables, linked repayments, and write-offs accurately by historical asOfDate', () => {
      const txs: Expense[] = [
        // Nov shared dinner: total ₹3,000, friend owes ₹2,000; repaid ₹500 in Nov, ₹1,000 in Dec, written off ₹500 in Dec
        makeTx({
          id: 'shared_nov',
          transactionDate: '2026-11-10',
          type: 'expense',
          amountPaise: 300_000,
          receivable: {
            counterpartyName: 'Friend A',
            expectedAmountPaise: 200_000,
            receivedAmountPaise: 150_000,
            writtenOffAmountPaise: 50_000,
            writtenOffAt: '2026-12-20T09:00:00.000Z',
            writtenOffByUid: 'user-1',
            status: 'settled',
          },
        }),
        makeTx({
          id: 'rep_nov',
          transactionDate: '2026-11-20',
          type: 'refund',
          amountPaise: 50_000,
          linkedTransactionId: 'shared_nov',
        }),
        makeTx({
          id: 'rep_dec',
          transactionDate: '2026-12-05',
          type: 'refund',
          amountPaise: 100_000,
          linkedTransactionId: 'shared_nov',
        }),
        // Dec advance: ₹1,000 (not visible as of Nov 30)
        makeTx({
          id: 'adv_dec',
          transactionDate: '2026-12-02',
          type: 'advance',
          advanceDirection: 'given',
          amountPaise: 100_000,
          receivable: {
            counterpartyName: 'Friend B',
            expectedAmountPaise: 100_000,
            receivedAmountPaise: 0,
            writtenOffAmountPaise: 0,
            status: 'pending',
          },
        }),
        // Unlinked legacy fixture with partial receivedAmountPaise fallback
        makeTx({
          id: 'adv_legacy',
          transactionDate: '2026-11-01',
          type: 'advance',
          advanceDirection: 'given',
          amountPaise: 80_000,
          receivable: {
            counterpartyName: 'Friend C',
            expectedAmountPaise: 80_000,
            receivedAmountPaise: 30_000,
            writtenOffAmountPaise: 0,
            status: 'partial',
          },
        }),
        // Soft-deleted ignored
        makeTx({
          id: 'adv_del',
          transactionDate: '2026-11-01',
          type: 'advance',
          advanceDirection: 'given',
          amountPaise: 500_000,
          deletedAt: LATER,
          receivable: {
            counterpartyName: 'Friend D',
            expectedAmountPaise: 500_000,
            receivedAmountPaise: 0,
            writtenOffAmountPaise: 0,
            status: 'pending',
          },
        }),
      ];

      // As of Nov 30: shared_nov has 200k - 50k = 150k, adv_dec not created, adv_legacy = 50k => 200k
      expect(computePendingReceivablesAsOfPaise(txs, '2026-11-30')).toBe(200_000);
      // As of Dec 15: shared_nov has 200k - 150k = 50k (write-off on Dec 20 excluded), adv_dec = 100k, adv_legacy = 50k => 200k
      expect(computePendingReceivablesAsOfPaise(txs, '2026-12-15')).toBe(200_000);
      // As of Dec 31: shared_nov settled (0), adv_dec = 100k, adv_legacy = 50k => 150k
      expect(computePendingReceivablesAsOfPaise(txs, '2026-12-31')).toBe(150_000);
    });
  });

  describe('computeAllocationReport', () => {
    it('computes category, investment, and standalone buckets with full contribution precedence and signed actual usage', () => {
      const budgetConfig: BudgetConfig = {
        id: 'budgets',
        createdByUid: 'user-1',
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        monthlyLimitPaise: 2_000_000,
        monthlyInvestmentTargetPaise: 1_000_000,
        warningThresholdPct: 80,
        categoryLimits: {
          cat_groceries: 500_000,
          cat_food: 400_000,
        },
      };

      const buckets: AllocationBucket[] = [
        makeBucket({
          id: 'b_buffer',
          name: 'Buffer Savings',
          kind: 'standalone',
          defaultMonthlyAllocationPaise: 300_000,
          sortOrder: 3,
        }),
        makeBucket({
          id: 'b_groceries',
          name: 'Groceries',
          kind: 'category',
          linkedCategoryId: 'cat_groceries',
          defaultMonthlyAllocationPaise: null, // falls back to budgetConfig.categoryLimits
          sortOrder: 1,
        }),
        makeBucket({
          id: 'b_food',
          name: 'Food Override Zero',
          kind: 'category',
          linkedCategoryId: 'cat_food',
          defaultMonthlyAllocationPaise: 200_000, // overridden to 0 by snapshot
          sortOrder: 2,
        }),
        makeBucket({
          id: 'b_inv',
          name: 'Investments',
          kind: 'investment',
          defaultMonthlyAllocationPaise: null, // falls back to monthlyInvestmentTargetPaise
          sortOrder: 4,
        }),
        makeBucket({
          id: 'b_zero_default',
          name: 'Paused Bucket',
          kind: 'category',
          linkedCategoryId: 'cat_food',
          defaultMonthlyAllocationPaise: 0, // explicit 0 blocks budget_limit fallback
          sortOrder: 5,
        }),
        makeBucket({
          id: 'b_inactive_history',
          name: 'Old Travel Fund',
          kind: 'standalone',
          isActive: false,
          sortOrder: 6,
        }),
        makeBucket({
          id: 'b_inactive_empty',
          name: 'Unused Old',
          kind: 'standalone',
          isActive: false,
          sortOrder: 7,
        }),
      ];

      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: {
          b_groceries: 100_000,
          b_food: 50_000,
          b_buffer: 1_000_000,
          b_inv: 200_000,
          b_inactive_history: 75_000,
        },
        allocationContributionOverridesPaise: {
          b_food: 0,
        },
        allocationAdjustmentsPaise: {
          b_buffer: -50_000,
        },
      });

      const txs: Expense[] = [
        // Shared grocery expense: ₹3,000 swipe, ₹2,000 receivable => ₹1,000 personal share
        makeTx({
          id: 'g1',
          type: 'expense',
          categoryId: 'cat_groceries',
          amountPaise: 300_000,
          receivable: {
            counterpartyName: 'Roommate',
            expectedAmountPaise: 200_000,
            receivedAmountPaise: 0,
            writtenOffAmountPaise: 0,
            status: 'pending',
          },
        }),
        // Linked refund must NOT reduce category spend twice
        makeTx({
          id: 'g_linked_ref',
          type: 'refund',
          categoryId: 'cat_groceries',
          amountPaise: 100_000,
          linkedTransactionId: 'g1',
        }),
        // Unlinked food refund > spend => signed negative actual usage (-₹200)
        makeTx({
          id: 'f1',
          type: 'expense',
          categoryId: 'cat_food',
          amountPaise: 30_000,
        }),
        makeTx({
          id: 'f_ref',
          type: 'refund',
          categoryId: 'cat_food',
          amountPaise: 50_000,
        }),
        // Investments: sent ₹4,000, redeemed ₹6,000 => net deployed -₹2,000
        makeTx({
          id: 'inv_out',
          type: 'investment',
          investmentDirection: 'out',
          amountPaise: 400_000,
        }),
        makeTx({
          id: 'inv_in',
          type: 'investment',
          investmentDirection: 'in',
          amountPaise: 600_000,
        }),
      ];

      const report = computeAllocationReport({
        buckets,
        transactions: txs,
        budgetConfig,
        snapshot,
      });

      expect(report.items.map((i) => i.bucket.id)).toEqual([
        'b_inv',
        'b_buffer',
        'b_groceries',
        'b_inactive_history',
        'b_food',
        'b_zero_default',
      ]);

      const [inv, buffer, groceries, inactiveHistory, food, zeroDefault] = report.items;
      expect(groceries).toMatchObject({
        openingPaise: 100_000,
        contributionPaise: 500_000,
        contributionSource: 'budget_limit',
        actualUsedPaise: 100_000,
        adjustmentPaise: 0,
        closingPaise: 500_000,
      });
      expect(food).toMatchObject({
        openingPaise: 50_000,
        contributionPaise: 0,
        contributionSource: 'override',
        actualUsedPaise: -20_000,
        adjustmentPaise: 0,
        closingPaise: 70_000,
      });
      expect(buffer).toMatchObject({
        openingPaise: 1_000_000,
        contributionPaise: 300_000,
        contributionSource: 'bucket_default',
        actualUsedPaise: 0,
        adjustmentPaise: -50_000,
        closingPaise: 1_250_000,
      });
      expect(inv).toMatchObject({
        openingPaise: 200_000,
        contributionPaise: 1_000_000,
        contributionSource: 'investment_target',
        actualUsedPaise: -200_000,
        adjustmentPaise: 0,
        closingPaise: 1_400_000,
      });
      expect(zeroDefault).toMatchObject({
        contributionPaise: 0,
        contributionSource: 'bucket_default',
      });
      expect(inactiveHistory).toMatchObject({
        openingPaise: 75_000,
        contributionPaise: 0,
        contributionSource: 'none',
        closingPaise: 75_000,
      });
      expect(report.totalClosingPaise).toBe(500_000 + 70_000 + 1_250_000 + 1_400_000 + 20_000 + 75_000);
    });

    it('breaks equal closing balance ties alphabetically A–Z (case-insensitive)', () => {
      const tiedReport = computeAllocationReport({
        buckets: [
          makeBucket({ id: 'b_z', name: 'Travel', kind: 'standalone', sortOrder: 0 }),
          makeBucket({ id: 'b_a', name: 'emergency', kind: 'standalone', sortOrder: 1 }),
          makeBucket({ id: 'b_m', name: 'Medical', kind: 'standalone', sortOrder: 2 }),
        ],
        transactions: [],
        budgetConfig: null,
        snapshot: makeSnapshot({
          monthKey: '2026-12',
          allocationOpeningsPaise: { b_z: 100_000, b_a: 100_000, b_m: 100_000 },
        }),
      });

      expect(tiedReport.items.map((i) => i.bucket.id)).toEqual(['b_a', 'b_m', 'b_z']);
    });

    it('computes chronological allocation bucket statement entries matching closingPaise for category, investment, and standalone buckets', () => {
      const catBucket = makeBucket({
        id: 'b_groceries',
        name: 'Groceries',
        kind: 'category',
        linkedCategoryId: 'cat_groceries',
        defaultMonthlyAllocationPaise: 500_000,
      });
      const invBucket = makeBucket({
        id: 'b_inv',
        name: 'Investments',
        kind: 'investment',
        defaultMonthlyAllocationPaise: 400_000,
      });
      const standaloneBucket = makeBucket({
        id: 'b_buf',
        name: 'Buffer Savings',
        kind: 'standalone',
        defaultMonthlyAllocationPaise: 100_000,
      });
      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: { b_groceries: 100_000, b_inv: 200_000, b_buf: 500_000 },
        allocationAdjustmentsPaise: { b_groceries: 25_000 },
      });
      const txs: Expense[] = [
        // Out of order intentionally + shared expense + unlinked refund + linked refund (excluded) + soft-deleted (excluded)
        makeTx({
          id: 'g_refund',
          transactionDate: '2026-12-12',
          type: 'refund',
          categoryId: 'cat_groceries',
          amountPaise: 40_000,
        }),
        makeTx({
          id: 'g_shared',
          transactionDate: '2026-12-05',
          type: 'expense',
          categoryId: 'cat_groceries',
          amountPaise: 300_000,
          receivable: {
            counterpartyName: 'Roommate',
            expectedAmountPaise: 200_000,
            receivedAmountPaise: 50_000,
            writtenOffAmountPaise: 0,
            status: 'partial',
          },
        }),
        makeTx({
          id: 'g_linked_refund',
          transactionDate: '2026-12-08',
          type: 'refund',
          categoryId: 'cat_groceries',
          amountPaise: 50_000,
          linkedTransactionId: 'g_shared',
        }),
        makeTx({
          id: 'g_deleted',
          transactionDate: '2026-12-09',
          type: 'expense',
          categoryId: 'cat_groceries',
          amountPaise: 99_999,
          deletedAt: LATER,
        }),
        makeTx({
          id: 'inv_redeem',
          transactionDate: '2026-12-15',
          type: 'investment',
          investmentDirection: 'in',
          amountPaise: 100_000,
        }),
        makeTx({
          id: 'inv_buy',
          transactionDate: '2026-12-03',
          type: 'investment',
          investmentDirection: 'out',
          amountPaise: 350_000,
        }),
      ];

      const report = computeAllocationReport({
        buckets: [catBucket, invBucket, standaloneBucket],
        transactions: txs,
        budgetConfig: null,
        snapshot,
      });

      const catItem = report.items.find((i) => i.bucket.id === 'b_groceries')!;
      const catEntries = computeAllocationBucketEntries(catItem, txs);
      expect(catEntries.map((e) => e.transaction.id)).toEqual(['g_shared', 'g_refund']);
      expect(catEntries[0]).toMatchObject({
        signedDeltaPaise: -100_000,
        personalSharePaise: 100_000,
        runningBalanceAfterPaise: 500_000, // 100k open + 500k contrib - 100k personal share
      });
      expect(catEntries[1]).toMatchObject({
        signedDeltaPaise: 40_000,
        personalSharePaise: null,
        runningBalanceAfterPaise: 540_000,
      });
      expect(catEntries[1]!.runningBalanceAfterPaise + catItem.adjustmentPaise).toBe(
        catItem.closingPaise,
      );

      const invItem = report.items.find((i) => i.bucket.id === 'b_inv')!;
      const invEntries = computeAllocationBucketEntries(invItem, txs);
      expect(invEntries.map((e) => e.transaction.id)).toEqual(['inv_buy', 'inv_redeem']);
      expect(invEntries[0]?.runningBalanceAfterPaise).toBe(250_000); // 200k + 400k - 350k
      expect(invEntries[1]?.runningBalanceAfterPaise).toBe(350_000); // + 100k
      expect(invEntries[1]!.runningBalanceAfterPaise + invItem.adjustmentPaise).toBe(
        invItem.closingPaise,
      );

      const bufItem = report.items.find((i) => i.bucket.id === 'b_buf')!;
      expect(computeAllocationBucketEntries(bufItem, txs)).toEqual([]);
    });
  });

  describe('computeMonthReconciliation & end-to-end accounting identity', () => {
    it('classifies balanced, unallocated, and over_allocated reconciliation states', () => {
      expect(
        computeMonthReconciliation({
          bankAndCashClosingPaise: 1_000_000,
          creditCardsSignedClosingPaise: -200_000,
          pendingReceivablesPaise: 100_000,
          totalAllocationsClosingPaise: 900_000,
        }),
      ).toEqual({
        bankAndCashClosingPaise: 1_000_000,
        creditCardsSignedClosingPaise: -200_000,
        netLiquidPaise: 800_000,
        pendingReceivablesPaise: 100_000,
        realNetPositionPaise: 900_000,
        totalAllocationsClosingPaise: 900_000,
        gapPaise: 0,
        status: 'balanced',
      });

      expect(
        computeMonthReconciliation({
          bankAndCashClosingPaise: 1_000_000,
          creditCardsSignedClosingPaise: -200_000,
          pendingReceivablesPaise: 100_000,
          totalAllocationsClosingPaise: 850_000,
        }),
      ).toMatchObject({ gapPaise: 50_000, status: 'unallocated' });

      expect(
        computeMonthReconciliation({
          bankAndCashClosingPaise: 1_000_000,
          creditCardsSignedClosingPaise: -200_000,
          pendingReceivablesPaise: 100_000,
          totalAllocationsClosingPaise: 950_000,
        }),
      ).toMatchObject({ gapPaise: -50_000, status: 'over_allocated' });
    });

    it('reconciles a full month with shared CC expense and linked repayment exactly to Balanced', () => {
      const bank = makeSource({ id: 'bank_1', friendlyName: 'Bank' });
      const card = makeSource({ id: 'cc_1', friendlyName: 'Card', sourceType: 'credit_card', creditLimitPaise: 1_000_000 });
      const buckets = [
        makeBucket({ id: 'b_food', name: 'Food', kind: 'category', linkedCategoryId: 'cat_food' }),
        makeBucket({ id: 'b_buffer', name: 'Buffer', kind: 'standalone' }),
      ];
      // Start balanced: Bank ₹5,000, CC -₹1,000 (Net ₹4,000) == Food ₹1,500 + Buffer ₹2,500
      const decSnapshot = makeSnapshot({
        monthKey: '2026-12',
        accountOpeningsPaise: { bank_1: 500_000, cc_1: -100_000 },
        allocationOpeningsPaise: { b_food: 150_000, b_buffer: 250_000 },
      });
      // Shared dinner ₹3,000 on CC (personal ₹1,000, friend owes ₹2,000); friend repays ₹500 to Bank
      const txs: Expense[] = [
        makeTx({
          id: 'shared_1',
          transactionDate: '2026-12-10',
          type: 'expense',
          categoryId: 'cat_food',
          amountPaise: 300_000,
          paymentSourceId: 'cc_1',
          sourceType: 'credit_card',
          receivable: {
            counterpartyName: 'Friend A',
            expectedAmountPaise: 200_000,
            receivedAmountPaise: 50_000,
            writtenOffAmountPaise: 0,
            status: 'partial',
          },
        }),
        makeTx({
          id: 'rep_1',
          transactionDate: '2026-12-12',
          type: 'refund',
          categoryId: 'cat_food',
          amountPaise: 50_000,
          paymentSourceId: 'bank_1',
          sourceType: 'bank_account',
          linkedTransactionId: 'shared_1',
        }),
      ];

      const ledgers = computeAccountLedgers({ paymentSources: [bank, card], transactions: txs, snapshot: decSnapshot });
      const receivables = computePendingReceivablesAsOfPaise(txs, '2026-12-31');
      const allocations = computeAllocationReport({ buckets, transactions: txs, budgetConfig: null, snapshot: decSnapshot });
      const recon = computeMonthReconciliation({
        bankAndCashClosingPaise: ledgers.totalBankAndCashClosingPaise,
        creditCardsSignedClosingPaise: ledgers.totalCreditCardClosingPaise,
        pendingReceivablesPaise: receivables,
        totalAllocationsClosingPaise: allocations.totalClosingPaise,
      });

      // Bank: ₹5,500; CC: -₹4,000; Receivables: ₹1,500 => Real Net ₹3,000
      // Allocations: Food ₹500 + Buffer ₹2,500 => ₹3,000
      expect(recon).toMatchObject({
        bankAndCashClosingPaise: 550_000,
        creditCardsSignedClosingPaise: -400_000,
        pendingReceivablesPaise: 150_000,
        realNetPositionPaise: 300_000,
        totalAllocationsClosingPaise: 300_000,
        gapPaise: 0,
        status: 'balanced',
      });
    });
  });

  describe('carry-forward snapshot builders', () => {
    it('builds closed current snapshot and next-month snapshot across year rollover while preserving overrides, adjustments, and BaseEntity metadata', () => {
      const decSnapshot = makeSnapshot({
        monthKey: '2026-12',
        createdByUid: 'original-uid',
        createdAt: '2026-12-01T00:00:00.000Z',
        accountOpeningsPaise: { bank_1: 100_000 },
        allocationOpeningsPaise: { b_buffer: 100_000 },
      });
      const closedDec = buildClosedCurrentMonthSnapshot({
        monthKey: '2026-12',
        existingSnapshot: decSnapshot,
        actorUid: 'editor-uid',
        nowIso: LATER,
      });
      expect(closedDec).toMatchObject({
        id: '2026-12',
        monthKey: '2026-12',
        createdByUid: 'original-uid',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: LATER,
        closedAt: LATER,
        closedByUid: 'editor-uid',
        accountOpeningsPaise: { bank_1: 100_000 },
      });

      const existingJan = makeSnapshot({
        monthKey: '2027-01',
        createdByUid: 'jan-creator',
        createdAt: '2026-12-18T00:00:00.000Z',
        accountOpeningsPaise: { bank_1: 999 },
        allocationContributionOverridesPaise: { b_buffer: 250_000 },
        allocationAdjustmentsPaise: { b_buffer: -10_000 },
        closedAt: '2026-12-19T00:00:00.000Z',
        closedByUid: 'jan-closer',
      });

      const ledgers = computeAccountLedgers({
        paymentSources: [
          makeSource({ id: 'bank_1', friendlyName: 'Bank' }),
          makeSource({ id: 'src_other', friendlyName: 'Other', sourceType: 'other', isBuiltIn: true }),
        ],
        transactions: [
          makeTx({ id: 'o1', paymentSourceId: 'src_other', sourceType: 'other', amountPaise: 50_000 }),
        ],
        snapshot: decSnapshot,
      });
      const allocations = computeAllocationReport({
        buckets: [makeBucket({ id: 'b_buffer', name: 'Buffer', kind: 'standalone' })],
        transactions: [],
        budgetConfig: null,
        snapshot: decSnapshot,
      });

      const nextJan = buildNextMonthCarryForwardSnapshot({
        currentMonthKey: '2026-12',
        accountLedgers: ledgers,
        allocationReport: allocations,
        existingNextSnapshot: existingJan,
        actorUid: 'editor-uid',
        nowIso: LATER,
      });

      expect(nextJan).toEqual({
        id: '2027-01',
        monthKey: '2027-01',
        createdByUid: 'jan-creator',
        createdAt: '2026-12-18T00:00:00.000Z',
        updatedAt: LATER,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        accountOpeningsPaise: { bank_1: 100_000 }, // src_other excluded
        allocationOpeningsPaise: { b_buffer: 100_000 },
        allocationContributionOverridesPaise: { b_buffer: 250_000 },
        allocationAdjustmentsPaise: { b_buffer: -10_000 },
        closedAt: '2026-12-19T00:00:00.000Z',
        closedByUid: 'jan-closer',
      });
    });
  });

  describe('multi-category & combined investment buckets', () => {
    it('sums budgets and actual net spend across multiple linked categories and optional investments with exact entry balance parity', () => {
      const budgetConfig: BudgetConfig = {
        id: 'budgets',
        createdByUid: 'user-1',
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        monthlyLimitPaise: 900_000,
        monthlyInvestmentTargetPaise: 1_000_000,
        warningThresholdPct: 80,
        categoryLimits: {
          cat_groceries: 500_000,
          cat_dining: 400_000,
        },
      };

      const multiBucket: AllocationBucket = makeBucket({
        id: 'b_daily_living',
        name: 'Daily Living',
        kind: 'category',
        linkedCategoryId: 'cat_groceries',
        linkedCategoryIds: ['cat_groceries', 'cat_dining'],
        defaultMonthlyAllocationPaise: null,
      });

      const combinedBucket: AllocationBucket = makeBucket({
        id: 'b_combined',
        name: 'Living + Wealth',
        kind: 'category',
        linkedCategoryId: 'cat_groceries',
        linkedCategoryIds: ['cat_groceries', 'cat_dining'],
        includesInvestments: true,
        defaultMonthlyAllocationPaise: null,
      });

      const txs: Expense[] = [
        makeTx({
          id: 'tx_g',
          transactionDate: '2026-12-02',
          type: 'expense',
          categoryId: 'cat_groceries',
          amountPaise: 200_000,
        }),
        makeTx({
          id: 'tx_d',
          transactionDate: '2026-12-04',
          type: 'expense',
          categoryId: 'cat_dining',
          amountPaise: 150_000,
        }),
        makeTx({
          id: 'tx_d_ref',
          transactionDate: '2026-12-06',
          type: 'refund',
          categoryId: 'cat_dining',
          amountPaise: 50_000,
        }),
        makeTx({
          id: 'tx_inv_out',
          transactionDate: '2026-12-08',
          type: 'investment',
          categoryId: 'cat_inv_mutual_funds',
          investmentDirection: 'out',
          amountPaise: 600_000,
        }),
        makeTx({
          id: 'tx_inv_in',
          transactionDate: '2026-12-10',
          type: 'investment',
          categoryId: 'cat_inv_mutual_funds',
          investmentDirection: 'in',
          amountPaise: 100_000,
        }),
      ];

      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: {
          b_daily_living: 100_000,
          b_combined: 200_000,
        },
        allocationAdjustmentsPaise: {
          b_combined: -25_000,
        },
      });

      const multiReport = computeAllocationReport({
        buckets: [multiBucket],
        transactions: txs,
        budgetConfig,
        snapshot,
      });
      const multiItem = multiReport.items[0]!;
      expect(multiItem.contributionPaise).toBe(900_000);
      expect(multiItem.contributionSource).toBe('budget_limit');
      expect(multiItem.actualUsedPaise).toBe(300_000); // 200k + 150k - 50k
      expect(multiItem.closingPaise).toBe(700_000); // 100k + 900k - 300k
      const multiEntries = computeAllocationBucketEntries(multiItem, txs);
      expect(multiEntries.map((e) => e.transaction.id)).toEqual(['tx_g', 'tx_d', 'tx_d_ref']);
      expect(multiEntries[multiEntries.length - 1]!.runningBalanceAfterPaise).toBe(
        multiItem.closingPaise,
      );

      const combinedReport = computeAllocationReport({
        buckets: [combinedBucket],
        transactions: txs,
        budgetConfig,
        snapshot,
      });
      const combinedItem = combinedReport.items[0]!;
      expect(combinedItem.contributionPaise).toBe(1_900_000); // 500k + 400k + 1,000k
      expect(combinedItem.contributionSource).toBe('budget_limit');
      expect(combinedItem.actualUsedPaise).toBe(800_000); // 300k + (600k - 100k)
      expect(combinedItem.closingPaise).toBe(1_275_000); // 200k + 1,900k - 800k - 25k
      const combinedEntries = computeAllocationBucketEntries(combinedItem, txs);
      expect(combinedEntries.map((e) => e.transaction.id)).toEqual([
        'tx_g',
        'tx_d',
        'tx_d_ref',
        'tx_inv_out',
        'tx_inv_in',
      ]);
      expect(
        combinedEntries[combinedEntries.length - 1]!.runningBalanceAfterPaise +
          combinedItem.adjustmentPaise,
      ).toBe(combinedItem.closingPaise);
    });
  });

  describe('Current Month Savings auto-allocation & carry-forward sweep', () => {
    it('computes Income − Expenses Budget − Investments Budget − One-Time and balances when all budgeted units are mapped', () => {
      const bank = makeSource({ id: 'bank_1', friendlyName: 'Bank' });
      const budgetConfig: BudgetConfig = {
        id: 'budgets',
        createdByUid: 'user-1',
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        monthlyLimitPaise: 2_000_000,
        monthlyInvestmentTargetPaise: 3_000_000,
        warningThresholdPct: 80,
        categoryLimits: {
          cat_groceries: 1_500_000, // ₹15,000
          cat_food: 500_000, // ₹5,000
        },
      };
      const buckets: AllocationBucket[] = [
        makeBucket({
          id: 'b_groceries',
          name: 'Groceries',
          kind: 'category',
          linkedCategoryId: 'cat_groceries',
          linkedCategoryIds: ['cat_groceries'],
          defaultMonthlyAllocationPaise: null, // ₹15,000 from budget
        }),
        makeBucket({
          id: 'b_food',
          name: 'Food',
          kind: 'category',
          linkedCategoryId: 'cat_food',
          linkedCategoryIds: ['cat_food'],
          defaultMonthlyAllocationPaise: null, // ₹5,000 from budget
        }),
        makeBucket({
          id: 'b_inv',
          name: 'Investments',
          kind: 'investment',
          includesInvestments: true,
          defaultMonthlyAllocationPaise: null, // ₹30,000 from budget
        }),
        makeBucket({
          id: 'b_buffer',
          name: 'Buffer Savings',
          kind: 'standalone',
          defaultMonthlyAllocationPaise: null,
        }),
      ];
      // Start balanced: Bank ₹50,000 == Buffer ₹50,000
      const decSnapshot = makeSnapshot({
        monthKey: '2026-12',
        accountOpeningsPaise: { bank_1: 5_000_000 },
        allocationOpeningsPaise: { b_buffer: 5_000_000 },
      });
      const txs: Expense[] = [
        // Salary income: +₹1,00,000
        makeTx({
          id: 'inc_1',
          transactionDate: '2026-12-01',
          type: 'income',
          categoryId: 'cat_salary',
          amountPaise: 10_000_000,
          paymentSourceId: 'bank_1',
        }),
        // Bucketed Groceries: ₹12,000 (under-spent by ₹3,000)
        makeTx({
          id: 'exp_groc',
          transactionDate: '2026-12-05',
          type: 'expense',
          categoryId: 'cat_groceries',
          amountPaise: 1_200_000,
          paymentSourceId: 'bank_1',
        }),
        // Bucketed Food: ₹7,500 (overspent by ₹2,500 -> bucket closes at -₹2,500)
        makeTx({
          id: 'exp_food',
          transactionDate: '2026-12-08',
          type: 'expense',
          categoryId: 'cat_food',
          amountPaise: 750_000,
          paymentSourceId: 'bank_1',
        }),
        // Bucketed Investments: ₹30,000
        makeTx({
          id: 'inv_1',
          transactionDate: '2026-12-06',
          type: 'investment',
          categoryId: 'cat_inv_mutual_funds',
          investmentDirection: 'out',
          amountPaise: 3_000_000,
          paymentSourceId: 'bank_1',
        }),
        // One-Time: ₹20,000
        makeTx({
          id: 'exp_ot',
          transactionDate: '2026-12-10',
          type: 'expense',
          categoryId: 'cat_one_time',
          amountPaise: 2_000_000,
          paymentSourceId: 'bank_1',
        }),
      ];

      const ledgers = computeAccountLedgers({
        paymentSources: [bank],
        transactions: txs,
        snapshot: decSnapshot,
      });
      const receivables = computePendingReceivablesAsOfPaise(txs, '2026-12-31');
      const report = computeAllocationReport({
        buckets,
        transactions: txs,
        budgetConfig,
        snapshot: decSnapshot,
      });

      // Current Month Savings = 100k - 20k - 30k - 20k = ₹30,000
      expect(report.currentMonthSavings).toEqual({
        incomePaise: 10_000_000,
        expensesBudgetPaise: 2_000_000,
        investmentsBudgetPaise: 3_000_000,
        oneTimeExpensePaise: 2_000_000,
        netSavingsPaise: 3_000_000,
      });

      const recon = computeMonthReconciliation({
        bankAndCashClosingPaise: ledgers.totalBankAndCashClosingPaise,
        creditCardsSignedClosingPaise: ledgers.totalCreditCardClosingPaise,
        pendingReceivablesPaise: receivables,
        totalAllocationsClosingPaise: report.totalWithSavingsClosingPaise,
      });
      expect(recon.gapPaise).toBe(0);
      expect(recon.status).toBe('balanced');

      // Entries include only Income & One-Time
      const savingsEntries = computeCurrentMonthSavingsEntries(txs);
      expect(savingsEntries.map((e) => e.transaction.id)).toEqual(['inc_1', 'exp_ot']);

      // Sweeping Dec savings into Buffer Savings carries Jan forward 100% balanced
      const nextJan = buildNextMonthCarryForwardSnapshot({
        currentMonthKey: '2026-12',
        accountLedgers: ledgers,
        allocationReport: report,
        existingNextSnapshot: null,
        savingsSweepTargetBucketId: 'b_buffer',
        actorUid: 'user-1',
        nowIso: LATER,
      });
      expect(nextJan.allocationOpeningsPaise).toEqual({
        b_groceries: 300_000,
        b_food: -250_000,
        b_inv: 0,
        b_buffer: 8_000_000, // ₹50,000 + ₹30,000 swept savings
      });
      expect(nextJan.accountOpeningsPaise.bank_1! + receivables).toBe(
        300_000 - 250_000 + 0 + 8_000_000,
      );
    });
  });

  describe('selectTopAccounts and selectTopAllocations', () => {
    it('ranks accounts by absolute closing balance desc with deterministic tie-breakers', () => {
      const sources: PaymentSource[] = [
        makeSource({ id: 'bank_small', friendlyName: 'Small Bank' }),
        makeSource({ id: 'bank_big', friendlyName: 'Big Bank' }),
        makeSource({ id: 'cc_high', friendlyName: 'High Card', sourceType: 'credit_card' }),
        makeSource({ id: 'cash_tie', friendlyName: 'Cash', sourceType: 'cash' }),
        makeSource({ id: 'bank_tie', friendlyName: 'Alpha Bank' }),
        makeSource({ id: 'cc_low', friendlyName: 'Low Card', sourceType: 'credit_card' }),
      ];

      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        accountOpeningsPaise: {
          bank_small: 500_000,
          bank_big: 2_000_000,
          cc_high: -3_500_000,
          cash_tie: 1_000_000,
          bank_tie: 1_000_000,
          cc_low: -200_000,
        },
      });

      const ledgers = computeAccountLedgers({
        paymentSources: sources,
        transactions: [],
        snapshot,
      });

      const top5 = selectTopAccounts(ledgers.allAccounts, 5);
      expect(top5.map((a) => a.sourceId)).toEqual([
        'cc_high',
        'bank_big',
        'bank_tie',
        'cash_tie',
        'bank_small',
      ]);
      expect(selectTopAccounts(ledgers.allAccounts, 0)).toEqual([]);
    });

    it('includes active auto Savings in top allocations sorted by closing desc', () => {
      const buckets: AllocationBucket[] = [
        makeBucket({ id: 'b1', name: 'Emergency', sortOrder: 1 }),
        makeBucket({ id: 'b2', name: 'Travel', sortOrder: 2 }),
        makeBucket({ id: 'b3', name: 'Groceries', sortOrder: 3 }),
        makeBucket({ id: 'b4', name: 'Dining', sortOrder: 4 }),
        makeBucket({ id: 'b5', name: 'Bills', sortOrder: 5 }),
      ];
      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: {
          b1: 5_000_000,
          b2: 2_000_000,
          b3: 1_000_000,
          b4: 500_000,
          b5: 100_000,
        },
      });
      const txs: Expense[] = [
        makeTx({
          id: 'inc_1',
          type: 'income',
          categoryId: 'cat_salary',
          categoryName: 'Salary',
          amountPaise: 3_000_000,
        }),
      ];

      const report = computeAllocationReport({
        buckets,
        transactions: txs,
        budgetConfig: null,
        snapshot,
      });

      expect(hasCurrentMonthSavingsActivity(report.currentMonthSavings)).toBe(true);
      const top5 = selectTopAllocations(report, 5);
      expect(top5.map((entry) => entry.id)).toEqual([
        'b1',
        CURRENT_MONTH_SAVINGS_BUCKET_ID,
        'b2',
        'b3',
        'b4',
      ]);
      expect(top5[1]?.kind).toBe('savings');
    });

    it('omits Savings when there is no activity and prefers user buckets on ties', () => {
      const buckets: AllocationBucket[] = [
        makeBucket({ id: 'b_second', name: 'Beta', sortOrder: 2 }),
        makeBucket({ id: 'b_first', name: 'Alpha', sortOrder: 1 }),
      ];
      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: {
          b_second: 1_000_000,
          b_first: 1_000_000,
        },
      });

      const report = computeAllocationReport({
        buckets,
        transactions: [],
        budgetConfig: null,
        snapshot,
      });

      expect(hasCurrentMonthSavingsActivity(report.currentMonthSavings)).toBe(false);
      const top = selectTopAllocations(report, 5);
      expect(top.map((entry) => entry.id)).toEqual(['b_first', 'b_second']);
      expect(selectTopAllocations(report, 0)).toEqual([]);
    });
  });

  describe('BOW-15 stateful allocation ledger, closing entries & idempotent re-close', () => {
    const makeEntry = (overrides: Partial<AllocationEntry> & { id: string }): AllocationEntry => ({
      bucketId: 'b_edu',
      monthKey: '2026-12',
      entryDate: '2026-12-15',
      entryKind: 'adjustment',
      amountPaise: 0,
      transferGroupId: null,
      counterpartyBucketId: null,
      counterpartyBucketName: null,
      note: null,
      createdByUid: 'user-1',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      ...overrides,
    });

    it('handles positive & negative rollover closings, negative balances, and zero-sum paired transfers without double-counting', () => {
      const eduBucket = makeBucket({
        id: 'b_edu',
        name: 'Education',
        kind: 'category',
        linkedCategoryId: 'cat_education',
        defaultMonthlyAllocationPaise: 2_000_000, // ₹20,000
        monthEndPolicy: 'rollover',
      });
      const foodBucket = makeBucket({
        id: 'b_food',
        name: 'Food',
        kind: 'category',
        linkedCategoryId: 'cat_food',
        defaultMonthlyAllocationPaise: 500_000, // ₹5,000
        monthEndPolicy: 'rollover',
      });
      const bufferBucket = makeBucket({
        id: 'b_buffer',
        name: 'Buffer',
        kind: 'standalone',
        defaultMonthlyAllocationPaise: 0,
      });

      // Education opens at ₹100,000, allocated ₹20,000, spent ₹10,000 => +₹10,000 closing variance => ₹110,000
      // Food opens at ₹0, allocated ₹5,000, spent ₹10,000 => -₹5,000 closing variance => -₹5,000
      // Transfer ₹5,000 from Buffer (opening ₹20,000) to Food => Buffer ₹15,000, Food ₹0 (zero-sum!)
      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: { b_edu: 10_000_000, b_food: 0, b_buffer: 2_000_000 },
      });
      const txs: Expense[] = [
        makeTx({ id: 'e1', type: 'expense', categoryId: 'cat_education', amountPaise: 1_000_000 }),
        makeTx({ id: 'e2', type: 'expense', categoryId: 'cat_food', amountPaise: 1_000_000 }),
      ];
      const transferEntries: AllocationEntry[] = [
        makeEntry({
          id: 't_out',
          bucketId: 'b_buffer',
          entryDate: '2026-12-20',
          entryKind: 'transfer_out',
          amountPaise: -500_000,
          transferGroupId: 'grp_refill',
          counterpartyBucketId: 'b_food',
          counterpartyBucketName: 'Food',
          note: 'Refill Food',
        }),
        makeEntry({
          id: 't_in',
          bucketId: 'b_food',
          entryDate: '2026-12-20',
          entryKind: 'transfer_in',
          amountPaise: 500_000,
          transferGroupId: 'grp_refill',
          counterpartyBucketId: 'b_buffer',
          counterpartyBucketName: 'Buffer',
          note: 'Refill Food',
        }),
      ];

      const openReport = computeAllocationReport({
        buckets: [eduBucket, foodBucket, bufferBucket],
        transactions: txs,
        budgetConfig: null,
        snapshot,
        allocationEntries: transferEntries,
        monthKey: '2026-12',
      });
      const eduOpen = openReport.items.find((i) => i.bucket.id === 'b_edu')!;
      const foodOpen = openReport.items.find((i) => i.bucket.id === 'b_food')!;
      const bufOpen = openReport.items.find((i) => i.bucket.id === 'b_buffer')!;

      expect(eduOpen).toMatchObject({ monthlyVariancePaise: 1_000_000, closingPaise: 11_000_000 });
      expect(foodOpen).toMatchObject({
        monthlyVariancePaise: -500_000,
        transfersNetPaise: 500_000,
        closingPaise: 0,
      });
      expect(bufOpen).toMatchObject({ transfersNetPaise: -500_000, closingPaise: 1_500_000 });
      expect(openReport.totalTransfersNetPaise).toBe(0);
      expect(openReport.totalClosingPaise).toBe(12_500_000);

      // Open month ledger includes muted Pending Closing preview row summing to exact closingPaise
      const eduLedgerOpen = computeBucketLedgerEntries({
        item: eduOpen,
        allEntries: transferEntries,
        allSnapshots: [snapshot],
        monthKey: '2026-12',
        monthShortLabel: 'Dec',
        scope: 'month',
        isMonthClosed: false,
      });
      expect(eduLedgerOpen.rows).toHaveLength(1);
      expect(eduLedgerOpen.rows[0]).toMatchObject({
        isPreview: true,
        label: 'Pending Closing',
        amountPaise: 1_000_000,
        runningBalanceAfterPaise: 11_000_000,
      });

      // Closing posts monthly_closing entries without double-counting monthlyVariancePaise
      const closePlan = buildCloseMonthEntries({
        monthKey: '2026-12',
        monthEndDate: '2026-12-31',
        monthShortLabel: 'Dec',
        allocationReport: openReport,
        savingsSweepTargetBucketId: null,
        closingSweepTargetBucketId: 'b_buffer',
        existingMonthEntries: transferEntries,
        actorUid: 'user-1',
        nowIso: LATER,
      });
      expect(closePlan.upsertEntries.map((e) => e.id)).toEqual([
        buildMonthlyClosingEntryId('2026-12', 'b_edu'),
        buildMonthlyClosingEntryId('2026-12', 'b_food'),
      ]);
      expect(closePlan.obsoleteEntryIds).toEqual([]);
      expect(closePlan.postCloseAllocationOpeningsPaise).toEqual({
        b_edu: 11_000_000,
        b_food: 0,
        b_buffer: 1_500_000,
      });

      const closedReport = computeAllocationReport({
        buckets: [eduBucket, foodBucket, bufferBucket],
        transactions: txs,
        budgetConfig: null,
        snapshot: { ...snapshot, closedAt: LATER, closedByUid: 'user-1' },
        allocationEntries: [...transferEntries, ...closePlan.upsertEntries],
        monthKey: '2026-12',
      });
      expect(closedReport.totalClosingPaise).toBe(12_500_000);
      expect(closedReport.hasStaleClose).toBe(false);
    });

    it('sweeps positive and negative sweep_to_buffer buckets to ₹0, sweeps savings without double-counting, detects stale close & cleans obsolete entries on Re-close', () => {
      const diningBucket = makeBucket({
        id: 'b_dining',
        name: 'Dining',
        kind: 'category',
        linkedCategoryId: 'cat_dining',
        defaultMonthlyAllocationPaise: 500_000, // ₹5,000
        monthEndPolicy: 'sweep_to_buffer',
      });
      const fuelBucket = makeBucket({
        id: 'b_fuel',
        name: 'Fuel',
        kind: 'category',
        linkedCategoryId: 'cat_fuel',
        defaultMonthlyAllocationPaise: 300_000, // ₹3,000
        monthEndPolicy: 'sweep_to_buffer',
      });
      const bufferBucket = makeBucket({
        id: 'b_buffer',
        name: 'Buffer',
        kind: 'standalone',
        defaultMonthlyAllocationPaise: 0,
      });
      const budgetConfig: BudgetConfig = {
        id: 'budgets',
        monthlyLimitPaise: 800_000,
        warningThresholdPct: 80,
        categoryLimits: { cat_dining: 500_000, cat_fuel: 300_000 },
        createdByUid: 'user-1',
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      const decSnapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: { b_dining: 0, b_fuel: 0, b_buffer: 1_000_000 },
      });
      // Income ₹20,000; budget ₹8,000 => Net Savings ₹12,000
      // Dining spent ₹2,000 => +₹3,000 excess swept to Buffer (Dining resets to ₹0)
      // Fuel spent ₹4,500 => -₹1,500 deficit covered from Buffer (Fuel resets to ₹0)
      const txs: Expense[] = [
        makeTx({ id: 'inc_1', type: 'income', categoryId: 'cat_salary', amountPaise: 2_000_000 }),
        makeTx({ id: 'exp_d', type: 'expense', categoryId: 'cat_dining', amountPaise: 200_000 }),
        makeTx({ id: 'exp_f', type: 'expense', categoryId: 'cat_fuel', amountPaise: 450_000 }),
      ];

      const openReport = computeAllocationReport({
        buckets: [diningBucket, fuelBucket, bufferBucket],
        transactions: txs,
        budgetConfig,
        snapshot: decSnapshot,
        allocationEntries: [],
        monthKey: '2026-12',
      });
      expect(openReport.currentMonthSavings.netSavingsPaise).toBe(1_200_000);
      expect(openReport.totalWithSavingsClosingPaise).toBe(2_350_000); // 1,000k + 300k - 150k + 1,200k

      const closePlan = buildCloseMonthEntries({
        monthKey: '2026-12',
        monthEndDate: '2026-12-31',
        monthShortLabel: 'Dec',
        allocationReport: openReport,
        savingsSweepTargetBucketId: 'b_buffer',
        closingSweepTargetBucketId: 'b_buffer',
        existingMonthEntries: [],
        actorUid: 'user-1',
        nowIso: LATER,
      });
      expect(closePlan.postCloseAllocationOpeningsPaise).toEqual({
        b_dining: 0,
        b_fuel: 0,
        b_buffer: 2_350_000,
      });

      const closedReport = computeAllocationReport({
        buckets: [diningBucket, fuelBucket, bufferBucket],
        transactions: txs,
        budgetConfig,
        snapshot: { ...decSnapshot, closedAt: LATER, closedByUid: 'user-1' },
        allocationEntries: closePlan.upsertEntries,
        monthKey: '2026-12',
      });
      expect(closedReport.totalWithSavingsClosingPaise).toBe(2_350_000);
      expect(closedReport.unsweptSavingsPaise).toBe(0);
      expect(closedReport.hasStaleClose).toBe(false);
      // Auto Savings row suppressed in top allocations once fully swept
      expect(
        selectTopAllocations(closedReport, 5).some((e) => e.id === CURRENT_MONTH_SAVINGS_BUCKET_ID),
      ).toBe(false);

      // Carry forward uses postCloseAllocationOpeningsPaise identically (no double-sweep)
      const nextJan = buildNextMonthCarryForwardSnapshot({
        currentMonthKey: '2026-12',
        accountLedgers: { allAccounts: [] },
        allocationReport: openReport,
        existingNextSnapshot: null,
        savingsSweepTargetBucketId: 'b_buffer',
        postCloseAllocationOpeningsPaise: closePlan.postCloseAllocationOpeningsPaise,
        actorUid: 'user-1',
        nowIso: LATER,
      });
      expect(nextJan.allocationOpeningsPaise).toEqual({
        b_dining: 0,
        b_fuel: 0,
        b_buffer: 2_350_000,
      });

      // Late transaction triggers stale-close warning
      const lateTxs = [
        ...txs,
        makeTx({ id: 'exp_d_late', type: 'expense', categoryId: 'cat_dining', amountPaise: 300_000 }),
      ];
      const staleReport = computeAllocationReport({
        buckets: [diningBucket, fuelBucket, bufferBucket],
        transactions: lateTxs,
        budgetConfig,
        snapshot: { ...decSnapshot, closedAt: LATER, closedByUid: 'user-1' },
        allocationEntries: closePlan.upsertEntries,
        monthKey: '2026-12',
      });
      expect(staleReport.hasStaleClose).toBe(true);

      // Re-close cleans obsolete dining monthly_closing & sweep legs (variance is now 0!)
      const reclosePlan = buildCloseMonthEntries({
        monthKey: '2026-12',
        monthEndDate: '2026-12-31',
        monthShortLabel: 'Dec',
        allocationReport: staleReport,
        savingsSweepTargetBucketId: null,
        closingSweepTargetBucketId: 'b_buffer',
        existingMonthEntries: closePlan.upsertEntries,
        actorUid: 'user-1',
        nowIso: LATER,
      });
      expect(reclosePlan.obsoleteEntryIds).toEqual(
        expect.arrayContaining([
          buildMonthlyClosingEntryId('2026-12', 'b_dining'),
          buildSavingsSweepEntryId('2026-12'),
        ]),
      );

      // All-time ledger tracks continuous negative/positive running balance across months
      const janSnapshot = makeSnapshot({
        monthKey: '2027-01',
        allocationOpeningsPaise: nextJan.allocationOpeningsPaise,
      });
      const bufItem = closedReport.items.find((i) => i.bucket.id === 'b_buffer')!;
      const janEntry = makeEntry({
        id: 'jan_adj',
        bucketId: 'b_buffer',
        monthKey: '2027-01',
        entryDate: '2027-01-05',
        entryKind: 'adjustment',
        amountPaise: -250_000,
      });
      const allTimeLedger = computeBucketLedgerEntries({
        item: bufItem,
        allEntries: [...closePlan.upsertEntries, janEntry],
        allSnapshots: [decSnapshot, janSnapshot],
        monthKey: '2026-12',
        monthShortLabel: 'Dec',
        scope: 'all_time',
        isMonthClosed: true,
      });
      expect(allTimeLedger.openingPaise).toBe(1_000_000);
      expect(allTimeLedger.closingPaise).toBe(2_100_000); // 2,350k - 250k
    });
  });

  describe('getFullMonthName, getFullMonthLabel, and isMonthSettlementWindowOpen', () => {
    it('formats full month names and labels safely', () => {
      expect(getFullMonthName(1)).toBe('January');
      expect(getFullMonthName(12)).toBe('December');
      expect(getFullMonthName(0)).toBe('January');
      expect(getFullMonthName(13)).toBe('January');
      expect(getFullMonthLabel({ month: 12, year: 2026 })).toBe('December 2026');
      expect(getFullMonthLabel({ month: 1, year: 2027 })).toBe('January 2027');
    });

    it('opens settlement on the last day of the month and keeps it open afterward', () => {
      const monthEnd = '2026-12-31';
      expect(isMonthSettlementWindowOpen(monthEnd, '2026-12-15')).toBe(false);
      expect(isMonthSettlementWindowOpen(monthEnd, '2026-12-30')).toBe(false);
      expect(isMonthSettlementWindowOpen(monthEnd, '2026-12-31')).toBe(true);
      expect(isMonthSettlementWindowOpen(monthEnd, '2027-01-01')).toBe(true);
      expect(isMonthSettlementWindowOpen('2026-11-30', '2026-12-15')).toBe(true);
    });
  });

  describe('computeBucketLedgerEntries entryAt ordering & running balance before/after', () => {
    it('orders same-day entries by entryAt and populates runningBalanceBeforePaise and description', () => {
      const bucket = makeBucket({ id: 'b_buf', name: 'Buffer', kind: 'standalone' });
      const snapshot = makeSnapshot({
        monthKey: '2026-12',
        allocationOpeningsPaise: { b_buf: 1_000_000 },
      });
      const lateEntry: AllocationEntry = {
        id: 'e_late',
        createdByUid: 'user-1',
        createdAt: '2026-12-15T10:00:00.000Z',
        updatedAt: '2026-12-15T10:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        bucketId: 'b_buf',
        monthKey: '2026-12',
        entryDate: '2026-12-15',
        entryAt: '2026-12-15T18:30:00.000Z',
        entryKind: 'transfer_out',
        amountPaise: -200_000,
        transferGroupId: 'grp_late',
        counterpartyBucketId: 'b_edu',
        counterpartyBucketName: 'Education',
        note: 'Evening transfer',
        description: 'Top up tuition',
      };
      const earlyEntry: AllocationEntry = {
        id: 'e_early',
        createdByUid: 'user-1',
        createdAt: '2026-12-15T19:00:00.000Z',
        updatedAt: '2026-12-15T19:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        bucketId: 'b_buf',
        monthKey: '2026-12',
        entryDate: '2026-12-15',
        entryAt: '2026-12-15T09:15:00.000Z',
        entryKind: 'transfer_in',
        amountPaise: 500_000,
        transferGroupId: 'grp_early',
        counterpartyBucketId: 'b_food',
        counterpartyBucketName: 'Food',
        note: 'Morning transfer',
        description: null,
      };

      const report = computeAllocationReport({
        buckets: [bucket],
        transactions: [],
        budgetConfig: null,
        snapshot,
        allocationEntries: [lateEntry, earlyEntry],
      });
      const ledger = computeBucketLedgerEntries({
        item: report.items[0]!,
        allEntries: [lateEntry, earlyEntry],
        allSnapshots: [snapshot],
        monthKey: '2026-12',
        monthShortLabel: 'December',
        scope: 'month',
        isMonthClosed: false,
      });

      expect(ledger.rows.map((r) => r.id)).toEqual(['e_early', 'e_late']);
      expect(ledger.rows[0]).toMatchObject({
        entryAt: '2026-12-15T09:15:00.000Z',
        description: null,
        runningBalanceBeforePaise: 1_000_000,
        runningBalanceAfterPaise: 1_500_000,
      });
      expect(ledger.rows[1]).toMatchObject({
        entryAt: '2026-12-15T18:30:00.000Z',
        description: 'Top up tuition',
        runningBalanceBeforePaise: 1_500_000,
        runningBalanceAfterPaise: 1_300_000,
      });
    });
  });

  describe('groupAccountStatementEntriesByDateDesc', () => {
    it('returns an empty array when given no entries', () => {
      expect(groupAccountStatementEntriesByDateDesc([])).toEqual([]);
    });

    it('groups entries by date DESC, orders same-day entries by timestamp DESC, and keeps exact day closing balances', () => {
      const source = {
        id: 'bank_1',
        friendlyName: 'Example Bank',
        sourceType: 'bank_account' as const,
        institutionName: 'Example Bank',
        lastFourDigits: '1234',
        creditLimitPaise: null,
        isBuiltIn: false,
        isActive: true,
      };

      const statement = computeAccountStatement({
        source,
        openingBalancePaise: 1_000_000,
        transactions: [
          makeTx({
            id: 'tx_day1_early',
            transactionDate: '2026-12-05',
            createdAt: '2026-12-05T08:00:00.000Z',
            updatedAt: '2026-12-05T08:00:00.000Z',
            type: 'expense',
            amountPaise: 100_000,
          }),
          makeTx({
            id: 'tx_day2_late',
            transactionDate: '2026-12-08',
            createdAt: '2026-12-08T18:30:00.000Z',
            updatedAt: '2026-12-08T18:30:00.000Z',
            type: 'expense',
            amountPaise: 200_000,
          }),
          makeTx({
            id: 'tx_day2_early',
            transactionDate: '2026-12-08',
            createdAt: '2026-12-08T09:15:00.000Z',
            updatedAt: '2026-12-08T09:15:00.000Z',
            type: 'income',
            amountPaise: 500_000,
          }),
        ],
      });

      const groups = groupAccountStatementEntriesByDateDesc(statement.entries);

      expect(groups.map((g) => g.date)).toEqual(['2026-12-08', '2026-12-05']);

      const dec8 = groups[0]!;
      expect(dec8.entries.map((e) => e.transaction.id)).toEqual(['tx_day2_late', 'tx_day2_early']);
      // 1,000,000 - 100,000 = 900,000 (Dec 5) + 500,000 = 1,400,000 (Dec 8 early) - 200,000 = 1,200,000 (Dec 8 late)
      expect(dec8.closingBalancePaise).toBe(1_200_000);
      expect(dec8.closingBalancePaise).toBe(dec8.entries[0]!.runningBalanceAfterPaise);
      expect(dec8.entries[1]!.runningBalanceAfterPaise).toBe(1_400_000);

      const dec5 = groups[1]!;
      expect(dec5.entries.map((e) => e.transaction.id)).toEqual(['tx_day1_early']);
      expect(dec5.closingBalancePaise).toBe(900_000);
      expect(dec5.closingBalancePaise).toBe(dec5.entries[0]!.runningBalanceAfterPaise);
    });
  });
});
