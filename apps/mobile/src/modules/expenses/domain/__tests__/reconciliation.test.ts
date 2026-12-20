import {
  buildClosedCurrentMonthSnapshot,
  buildNextMonthCarryForwardSnapshot,
  computeAccountLedgers,
  computeAccountStatement,
  computeAllocationReport,
  computeMonthReconciliation,
  computePendingReceivablesAsOfPaise,
  resolveLedgerTransactionDeltaPaise,
} from '../reconciliation';
import {
  type AllocationBucket,
  type BudgetConfig,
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
        'b_groceries',
        'b_food',
        'b_buffer',
        'b_inv',
        'b_zero_default',
        'b_inactive_history',
      ]);

      const [groceries, food, buffer, inv, zeroDefault, inactiveHistory] = report.items;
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
});
