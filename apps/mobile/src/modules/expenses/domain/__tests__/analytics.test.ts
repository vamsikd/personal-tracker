import {
  buildIndianFiscalYearRange,
  buildMonthRange,
  buildMonthWindow,
  buildTrailingMonthWindows,
  computeLatestByPaymentSource,
  computeCategoryRolloverReport,
  computeMonthDeltaPct,
  computeMonthlySummary,
  computeMonthlyTrends,
  computePendingReceivablesPaise,
  computeSafeToSpendPerDayPaise,
  groupExpensesByDate,
  matchesTransactionSearch,
  shiftMonthWindow,
} from '../analytics';
import {
  ADVANCE_OTHER_CATEGORY_ID,
  buildBuiltInPaymentSources,
  buildDefaultCategories,
  categoryKindForExpenseType,
  DEFAULT_ADVANCE_CATEGORIES,
  formatPaymentSourceTypeLabel,
  mergeWithBuiltInPaymentSources,
  mergeWithDefaultCategories,
  resolveExpenseTypeForCategory,
  resolveTransactionAmountSign,
} from '../defaults';
import { parseSmsCashFlowDirection } from '../sms/direction';
import {
  type BudgetConfig,
  buildTransaction,
  type BuildTransactionInput,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  expenseSchema,
  type PaymentSource,
} from '../types';

const categories = buildDefaultCategories('u1');

function makeExpense(overrides: Partial<BuildTransactionInput> & { id: string }): Expense {
  return buildTransaction({
    createdByUid: 'u1',
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    amountPaise: 100000,
    type: 'expense',
    categoryId: 'cat_groceries',
    categoryName: 'Groceries',
    merchant: 'BigBasket',
    notes: null,
    transactionDate: '2026-12-06',
    paymentSourceId: 'src_upi',
    paymentSourceName: 'UPI',
    sourceType: 'upi',
    cardLastFour: null,
    entryMethod: 'manual',
    smsMessageHash: null,
    ...overrides,
  });
}

describe('expense analytics & schema', () => {
  it('validates Expense entities via Zod schema and rejects invalid amounts or dates', () => {
    expect(expenseSchema.safeParse(makeExpense({ id: 'e1' })).success).toBe(true);
    expect(expenseSchema.safeParse(makeExpense({ id: 'e2', amountPaise: 0 })).success).toBe(false);
    expect(
      expenseSchema.safeParse(makeExpense({ id: 'e3', transactionDate: '06-12-2026' })).success,
    ).toBe(false);
    expect(expenseSchema.safeParse(makeExpense({ id: 'e4', cardLastFour: '12345' })).success).toBe(
      false,
    );
  });

  it('computes net spend (excluding transfers, netting refunds), income, savings, and budgets', () => {
    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 1000000, // ₹10,000
      warningThresholdPct: 80,
      categoryLimits: {
        cat_groceries: 500000, // ₹5,000
        cat_food: 200000, // ₹2,000
      },
    };

    const items: Expense[] = [
      makeExpense({ id: '1', amountPaise: 450000, categoryId: 'cat_groceries', categoryName: 'Groceries' }),
      makeExpense({
        id: '2',
        amountPaise: 250000,
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        merchant: 'Swiggy',
      }),
      makeExpense({ id: '3', type: 'refund', amountPaise: 50000, categoryId: 'cat_refund', categoryName: 'Refunds' }),
      makeExpense({ id: '4', type: 'income', amountPaise: 1200000, categoryId: 'cat_salary', categoryName: 'Salary' }),
      makeExpense({ id: '5', type: 'transfer', amountPaise: 300000, categoryId: 'cat_transfer', categoryName: 'Transfer' }),
      makeExpense({ id: '6', amountPaise: 999999, deletedAt: '2026-12-06T12:00:00.000Z' }),
    ];

    const summary = computeMonthlySummary(items, budget, categories);

    expect(summary.grossExpensePaise).toBe(700000);
    expect(summary.totalRefundPaise).toBe(50000);
    expect(summary.netExpensePaise).toBe(650000);
    expect(summary.totalIncomePaise).toBe(1200000);
    expect(summary.totalTransferPaise).toBe(300000);
    expect(summary.savingsPaise).toBe(550000);
    // Derived from active non-One-Time expense categoryLimits (₹5,000 + ₹2,000 = ₹7,000)
    expect(summary.monthlyLimitPaise).toBe(700000);
    expect(summary.budgetUtilizationPct).toBe(93);
    expect(summary.remainingBudgetPaise).toBe(50000);
    expect(summary.budgetStatus).toBe('warning');

    // Food is 125% (exceeded), Groceries is 90% (warning)
    expect(summary.categoryBudgets).toHaveLength(2);
    expect(summary.categoryBudgets[0]).toMatchObject({
      categoryId: 'cat_food',
      utilizationPct: 125,
      status: 'exceeded',
    });
    expect(summary.categoryBudgets[1]).toMatchObject({
      categoryId: 'cat_groceries',
      utilizationPct: 90,
      status: 'warning',
    });
    expect(summary.categoriesWithinLimitCount).toBe(1);
  });

  it('builds month windows, trailing 5-month trends, delta pct, and date groups', () => {
    const dec = buildMonthWindow(2026, 12);
    expect(dec).toMatchObject({
      monthKey: '2026-12',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      fullLabel: 'Dec 2026',
    });
    expect(shiftMonthWindow(dec, 1).monthKey).toBe('2027-01');
    expect(computeMonthDeltaPct(7480000, 8520000)).toBe(-12);
    expect(computeMonthDeltaPct(50000, 0)).toBeNull();

    const windows = buildTrailingMonthWindows(2026, 12, 3);
    expect(windows.map((w) => w.monthKey)).toEqual(['2026-10', '2026-11', '2026-12']);

    const trends = computeMonthlyTrends(
      [
        makeExpense({ id: 't1', transactionDate: '2026-11-10', amountPaise: 100000 }),
        makeExpense({ id: 't2', transactionDate: '2026-12-06', amountPaise: 200000 }),
        makeExpense({ id: 't3', transactionDate: '2026-12-06', type: 'income', amountPaise: 500000 }),
      ],
      windows,
    );
    expect(trends.map((t) => t.expensePaise)).toEqual([0, 100000, 200000]);
    expect(trends[2]?.incomePaise).toBe(500000);

    const grouped = groupExpensesByDate([
      makeExpense({ id: 'g1', transactionDate: '2026-12-05', amountPaise: 120000 }),
      makeExpense({ id: 'g2', transactionDate: '2026-12-06', amountPaise: 249900 }),
      makeExpense({ id: 'g3', transactionDate: '2026-12-06', type: 'transfer', amountPaise: 50000 }),
    ]);
    expect(grouped).toHaveLength(2);
    expect(grouped[0]?.date).toBe('2026-12-06');
    expect(grouped[0]?.netFlowPaise).toBe(-249900);
  });

  it('computes latest transaction per custom Payment Source while excluding built-in sources', () => {
    const sources: PaymentSource[] = [
      ...buildBuiltInPaymentSources('u1'),
      {
        id: 'src_hdfc',
        friendlyName: 'HDFC Regalia',
        institutionName: 'HDFC Bank',
        sourceType: 'credit_card',
        lastFourDigits: '4521',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
      {
        id: 'src_icici',
        friendlyName: 'ICICI Savings',
        institutionName: 'ICICI Bank',
        sourceType: 'bank_account',
        lastFourDigits: '4345',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
      {
        id: 'src_sbi_unused',
        friendlyName: 'SBI Card',
        institutionName: 'SBI',
        sourceType: 'credit_card',
        lastFourDigits: '8899',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    const items = computeLatestByPaymentSource(sources, [
      makeExpense({
        id: 'e_cash',
        paymentSourceId: 'src_cash',
        paymentSourceName: 'Cash',
        transactionDate: '2026-12-07',
      }),
      makeExpense({
        id: 'e_hdfc_old',
        paymentSourceId: 'src_hdfc',
        paymentSourceName: 'HDFC Regalia',
        transactionDate: '2026-12-02',
        amountPaise: 50000,
      }),
      makeExpense({
        id: 'e_hdfc_new',
        paymentSourceId: 'src_hdfc',
        paymentSourceName: 'HDFC Regalia',
        transactionDate: '2026-12-06',
        amountPaise: 120000,
      }),
      makeExpense({
        id: 'e_icici',
        paymentSourceId: 'src_icici',
        paymentSourceName: 'ICICI Savings',
        transactionDate: '2026-12-05',
        amountPaise: 85000,
      }),
    ]);

    expect(items.map((x) => x.source.id)).toEqual(['src_hdfc', 'src_icici']);
    expect(items[0]?.latestExpense.id).toBe('e_hdfc_new');
    expect(items[1]?.latestExpense.id).toBe('e_icici');
  });

  it('orders same-day transactions by transactionAt rather than approval createdAt', () => {
    const sources: PaymentSource[] = [
      ...buildBuiltInPaymentSources('u1'),
      {
        id: 'src_rupay',
        friendlyName: 'ICICI RuPay',
        institutionName: 'ICICI Bank',
        sourceType: 'credit_card',
        lastFourDigits: '9012',
        isActive: true,
        createdByUid: 'u1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      },
    ];

    // Morning transaction approved AFTER evening transaction
    const eveningTx = makeExpense({
      id: 'tx_evening',
      paymentSourceId: 'src_rupay',
      paymentSourceName: 'ICICI RuPay',
      amountPaise: 48090,
      transactionDate: '2026-12-05',
      transactionAt: '2026-12-05T14:15:00.000Z', // 7:45 PM IST
      createdAt: '2026-12-07T12:00:00.000Z', // approved first
    });
    const morningTx = makeExpense({
      id: 'tx_morning',
      paymentSourceId: 'src_rupay',
      paymentSourceName: 'ICICI RuPay',
      amountPaise: 31500,
      transactionDate: '2026-12-05',
      transactionAt: '2026-12-05T03:45:00.000Z', // 9:15 AM IST
      createdAt: '2026-12-07T12:05:00.000Z', // approved second
    });

    const grouped = groupExpensesByDate([morningTx, eveningTx]);
    expect(grouped[0]?.items.map((x) => x.id)).toEqual(['tx_evening', 'tx_morning']);

    const latest = computeLatestByPaymentSource(sources, [morningTx, eveningTx]);
    expect(latest[0]?.latestExpense.id).toBe('tx_evening');
  });

  it('computes safe-to-spend daily allowance across current, past, and over-budget months', () => {
    const dec2026 = buildMonthWindow(2026, 12);
    const nov2026 = buildMonthWindow(2026, 11);
    const nowDec7 = new Date(2026, 11, 7, 12, 0, 0); // 25 days left inclusive (7..31)

    expect(computeSafeToSpendPerDayPaise(null, dec2026, nowDec7)).toBeNull();
    expect(computeSafeToSpendPerDayPaise(4_500_000, nov2026, nowDec7)).toBeNull();
    expect(computeSafeToSpendPerDayPaise(4_500_000, dec2026, nowDec7)).toBe(180_000); // ₹1,800/day
    expect(computeSafeToSpendPerDayPaise(-50_000, dec2026, nowDec7)).toBe(0);
  });

  it('resolves transaction type transitions for Transfer vs regular categories and formats source labels', () => {
    expect(categoryKindForExpenseType('expense')).toBe('expense');
    expect(categoryKindForExpenseType('income')).toBe('income');
    expect(categoryKindForExpenseType('refund')).toBe('expense');
    expect(categoryKindForExpenseType('transfer')).toBe('transfer');
    expect(categoryKindForExpenseType('advance')).toBe('advance');
    expect(DEFAULT_ADVANCE_CATEGORIES.map((c) => c.name)).toEqual([
      'Loan',
      'Adjustment',
      'Other',
      'Advance',
    ]);
    expect(ADVANCE_OTHER_CATEGORY_ID).toBe('cat_adv_other');

    expect(resolveExpenseTypeForCategory('expense', 'cat_transfer', 'transfer')).toBe('transfer');
    expect(resolveExpenseTypeForCategory('expense', 'cat_self_transfer', 'transfer')).toBe(
      'transfer',
    );
    expect(resolveExpenseTypeForCategory('expense', 'cat_adv_loan', 'advance')).toBe('advance');
    expect(resolveExpenseTypeForCategory('advance', 'cat_groceries', 'expense')).toBe('expense');
    expect(resolveExpenseTypeForCategory('transfer', 'cat_groceries', 'expense')).toBe('expense');
    expect(resolveExpenseTypeForCategory('transfer', 'cat_salary', 'income')).toBe('income');
    expect(resolveExpenseTypeForCategory('income', 'cat_salary', 'income')).toBe('income');
    expect(resolveExpenseTypeForCategory('refund', 'cat_refund', 'income')).toBe('refund');

    expect(formatPaymentSourceTypeLabel('credit_card')).toBe('Credit Card');
    expect(formatPaymentSourceTypeLabel('bank_account')).toBe('Bank Account');
    expect(formatPaymentSourceTypeLabel('debit_card')).toBe('Bank Account');
    expect(formatPaymentSourceTypeLabel('cash')).toBe('Built-in');

    expect(resolveTransactionAmountSign('expense')).toBe('minus');
    expect(resolveTransactionAmountSign('income')).toBe('plus');
    expect(resolveTransactionAmountSign('refund')).toBe('plus');
    expect(resolveTransactionAmountSign('transfer', 'out')).toBe('minus');
    expect(resolveTransactionAmountSign('transfer', 'in')).toBe('plus');
    expect(resolveTransactionAmountSign('transfer', null)).toBe('none');

    expect(
      parseSmsCashFlowDirection('Payment of Rs.10,000 has been received towards your Credit Card'),
    ).toBe('in');
    expect(
      parseSmsCashFlowDirection('Bank ACCT XX101 debited for Rs.10,000 towards Credit Card'),
    ).toBe('out');
  });

  it('nets contra-expense refunds (e.g. friend split repayment) against the matching category spend and budget', () => {
    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 100_000,
      warningThresholdPct: 80,
      categoryLimits: {
        cat_food: 50_000, // ₹500
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'coffee_cc',
        type: 'expense',
        amountPaise: 20_000, // ₹200 on credit card
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        paymentSourceId: 'card_1',
        paymentSourceName: 'HDFC Regalia',
      }),
      makeExpense({
        id: 'friend_split_bank',
        type: 'refund',
        amountPaise: 10_000, // ₹100 repaid to bank savings
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        paymentSourceId: 'bank_1',
        paymentSourceName: 'ICICI Savings',
      }),
      makeExpense({
        id: 'groceries_1',
        type: 'expense',
        amountPaise: 30_000, // ₹300 groceries
        categoryId: 'cat_groceries',
        categoryName: 'Groceries',
        paymentSourceId: 'card_1',
        paymentSourceName: 'HDFC Regalia',
      }),
    ];

    const summary = computeMonthlySummary(items, budget, categories);
    expect(summary.grossExpensePaise).toBe(50_000);
    expect(summary.totalRefundPaise).toBe(10_000);
    expect(summary.netExpensePaise).toBe(40_000); // ₹400 net

    const food = summary.categoryBreakdown.find((c) => c.categoryId === 'cat_food');
    expect(food?.amountPaise).toBe(10_000); // ₹100 net Food & Dining
    expect(food?.transactionCount).toBe(2); // coffee + refund
    expect(food?.sharePct).toBe(25); // 100 / 400 = 25%

    const foodBudget = summary.categoryBudgets.find((b) => b.categoryId === 'cat_food');
    expect(foodBudget?.spentPaise).toBe(10_000);
    expect(foodBudget?.utilizationPct).toBe(20); // 100 / 500 = 20%

    // Card spend still reflects actual card outflow (₹200 + ₹300 = ₹500)
    const cardSpend = summary.paymentSourceBreakdown.find((s) => s.paymentSourceId === 'card_1');
    expect(cardSpend?.amountPaise).toBe(50_000);
  });

  it('seeds 4 investment categories idempotently, removes cat_investment, adds Self Transfer & new expense defaults, and excludes investments from expenses & budget warnings', () => {
    const legacyTransferInvestment = {
      id: 'cat_investment',
      name: 'Self Transfer Legacy',
      kind: 'transfer' as const,
      icon: 'trending-up' as const,
      colorToken: 'emerald' as const,
      isActive: true,
      createdByUid: 'u1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const mergedOnce = mergeWithDefaultCategories([legacyTransferInvestment], 'u1');
    const mergedTwice = mergeWithDefaultCategories(mergedOnce, 'u1');

    const invCats = mergedTwice.filter((c) => c.kind === 'investment' && c.isActive);
    expect(invCats.map((c) => c.name).sort()).toEqual([
      'Debt',
      'Equity',
      'Gold',
      'Mutual Funds',
      'Other',
      'Property',
    ]);
    // No duplicates on repeated merges
    expect(invCats).toHaveLength(6);

    // Legacy transfer cat_investment is removed even if present in stored overrides
    expect(mergedTwice.find((c) => c.id === 'cat_investment')).toBeUndefined();

    // Self Transfer replaces it under Transfer with repeat icon
    const selfTransfer = mergedTwice.find((c) => c.id === 'cat_self_transfer');
    expect(selfTransfer).toMatchObject({
      name: 'Self Transfer',
      kind: 'transfer',
      icon: 'repeat',
      isActive: true,
    });
    expect(mergedTwice.find((c) => c.id === 'cat_cc_payment')).toMatchObject({
      name: 'Credit Card Bill',
      kind: 'transfer',
      isActive: true,
    });
    expect(mergedTwice.find((c) => c.id === 'cat_transfer_other')).toMatchObject({
      name: 'Other',
      kind: 'transfer',
      isActive: true,
    });

    // Requested Expense categories are seeded as active defaults
    const expenseNames = mergedTwice
      .filter((c) => c.kind === 'expense' && c.isActive)
      .map((c) => c.name);
    expect(expenseNames).toEqual(
      expect.arrayContaining(['Clothing', 'Service', 'Donation', 'Health Insurance']),
    );

    expect(categoryKindForExpenseType('investment')).toBe('investment');
    expect(resolveExpenseTypeForCategory('expense', 'cat_inv_mutual_funds', 'investment')).toBe(
      'investment',
    );
    expect(resolveExpenseTypeForCategory('investment', 'cat_groceries', 'expense')).toBe('expense');

    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 100_000, // ₹1,000 limit
      monthlyInvestmentTargetPaise: 500_000, // ₹5,000 target
      warningThresholdPct: 80,
      categoryLimits: {
        cat_groceries: 100_000,
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'sal_1',
        type: 'income',
        amountPaise: 1_000_000, // ₹10,000
        categoryId: 'cat_salary',
        categoryName: 'Salary',
      }),
      makeExpense({
        id: 'groc_1',
        type: 'expense',
        amountPaise: 70_000, // ₹700 (< 80% warning)
        categoryId: 'cat_groceries',
        categoryName: 'Groceries',
      }),
      makeExpense({
        id: 'sip_1',
        type: 'investment',
        amountPaise: 600_000, // ₹6,000 — must NOT push operating budget into warning/exceeded
        categoryId: 'cat_inv_mutual_funds',
        categoryName: 'Mutual Funds',
      }),
      makeExpense({
        id: 'adv_wo',
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 100_000,
        categoryId: 'cat_other_expense',
        categoryName: 'Other',
        transactionDate: '2026-11-15',
        receivable: {
          counterpartyName: 'Friend A',
          expectedAmountPaise: 100_000,
          receivedAmountPaise: 50_000,
          writtenOffAmountPaise: 50_000, // ₹500 written off in Dec 2026
          status: 'settled',
          writtenOffAt: '2026-12-10T10:00:00.000Z',
          writtenOffByUid: 'u1',
        },
      }),
    ];

    const decItems = items.filter((i) => i.transactionDate.startsWith('2026-12'));
    const summary = computeMonthlySummary(decItems, budget, mergedTwice, {
      allTransactions: items,
      selectedMonthKey: '2026-12',
    });

    expect(summary.netExpensePaise).toBe(70_000);
    expect(summary.totalInvestmentPaise).toBe(600_000);
    expect(summary.writtenOffPaise).toBe(50_000);
    // Savings = Income (₹10,000) - Expenses (₹700) - Investments (₹6,000) - Written Off (₹500) = ₹2,800
    expect(summary.savingsPaise).toBe(280_000);
    expect(summary.budgetStatus).toBe('ok');
    expect(summary.budgetUtilizationPct).toBe(70);
    expect(summary.monthlyInvestmentTargetPaise).toBe(500_000);
  });

  it('isolates One-Time subcategories from Operating Budget Ring while keeping them in Real Cash Flow & Savings', () => {
    const merged = mergeWithDefaultCategories([], 'u1');
    const oneTimeCat = merged.find((c) => c.id === 'cat_one_time');
    expect(oneTimeCat?.subcategories).toEqual([
      'Trips',
      'Gadgets',
      'Appliances',
      'Events',
      'Renovation',
      'Other',
    ]);

    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 100_000, // ₹1,000 Regular budget
      warningThresholdPct: 80,
      categoryLimits: {
        cat_groceries: 100_000,
        cat_one_time: 50_000, // Even if stale, One-Time must be excluded from categoryBudgets
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'sal_1',
        type: 'income',
        amountPaise: 1_000_000, // ₹10,000
        categoryId: 'cat_salary',
        categoryName: 'Salary',
      }),
      makeExpense({
        id: 'reg_1',
        type: 'expense',
        amountPaise: 50_000, // ₹500 Regular
        categoryId: 'cat_groceries',
        categoryName: 'Groceries',
      }),
      makeExpense({
        id: 'ot_trip',
        type: 'expense',
        amountPaise: 300_000, // ₹3,000 One-Time Trip
        categoryId: 'cat_one_time',
        categoryName: 'One-Time',
        subcategory: 'Trips',
      }),
      makeExpense({
        id: 'ot_refund',
        type: 'refund',
        amountPaise: 100_000, // ₹1,000 unlinked One-Time refund
        categoryId: 'cat_one_time',
        categoryName: 'One-Time',
        subcategory: 'Trips',
      }),
    ];

    const summary = computeMonthlySummary(items, budget, merged);
    expect(summary.regularNetExpensePaise).toBe(50_000); // ₹500 Regular unchanged by One-Time refund
    expect(summary.oneTimeNetExpensePaise).toBe(200_000); // ₹3,000 - ₹1,000 = ₹2,000
    expect(summary.netExpensePaise).toBe(250_000); // ₹2,500 Total Expenses
    expect(summary.savingsPaise).toBe(750_000); // ₹10,000 - ₹2,500 = ₹7,500

    // Operating Budget Ring strictly tracks Regular spend (₹500 / ₹1,000 = 50%)
    expect(summary.budgetUtilizationPct).toBe(50);
    expect(summary.remainingBudgetPaise).toBe(50_000);
    expect(summary.budgetStatus).toBe('ok');
    expect(summary.categoryBudgets.some((b) => b.categoryId === 'cat_one_time')).toBe(false);
  });

  it('counts only personal share for shared expenses and ignores linked repayments in refunds', () => {
    const categories = mergeWithDefaultCategories([], 'u1');
    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 500_000, // ₹5,000
      warningThresholdPct: 80,
      categoryLimits: {
        cat_food: 300_000,
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'shared_dinner',
        type: 'expense',
        amountPaise: 400_000, // ₹4,000 paid at table
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        receivable: {
          counterpartyName: 'Friend',
          expectedAmountPaise: 300_000, // ₹3,000 friend's share (personal share = ₹1,000)
          receivedAmountPaise: 100_000,
          writtenOffAmountPaise: 0,
          status: 'partial',
        },
      }),
      makeExpense({
        id: 'linked_repayment',
        type: 'refund',
        amountPaise: 100_000, // ₹1,000 linked repayment toward shared_dinner (must not reduce expenses)
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        linkedTransactionId: 'shared_dinner',
      }),
      makeExpense({
        id: 'unlinked_cashback',
        type: 'refund',
        amountPaise: 20_000, // ₹200 standalone refund (should reduce expenses)
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
      }),
    ];

    const summary = computeMonthlySummary(items, budget, categories);
    // Personal share ₹1,000 - unlinked refund ₹200 = ₹800
    expect(summary.grossExpensePaise).toBe(100_000);
    expect(summary.totalRefundPaise).toBe(20_000);
    expect(summary.regularNetExpensePaise).toBe(80_000);
    expect(summary.netExpensePaise).toBe(80_000);
    expect(summary.categoryBreakdown[0]?.amountPaise).toBe(80_000);
    expect(summary.categoryBudgets[0]?.spentPaise).toBe(80_000);
  });

  it('computes all-time pending receivables and attributes write-offs by writtenOffAt month', () => {
    const categories = mergeWithDefaultCategories([], 'u1');
    const allTransactions: Expense[] = [
      makeExpense({
        id: 'nov_income',
        type: 'income',
        amountPaise: 500_000, // ₹5,000
        transactionDate: '2026-11-05',
        categoryId: 'cat_salary',
        categoryName: 'Salary',
      }),
      makeExpense({
        id: 'dec_income',
        type: 'income',
        amountPaise: 500_000, // ₹5,000
        transactionDate: '2026-12-05',
        categoryId: 'cat_salary',
        categoryName: 'Salary',
      }),
      makeExpense({
        id: 'adv_nov_partial',
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 300_000, // ₹3,000 lent in Nov
        transactionDate: '2026-11-10',
        categoryId: 'cat_transfer',
        categoryName: 'Transfers',
        receivable: {
          counterpartyName: 'Alex',
          expectedAmountPaise: 300_000,
          receivedAmountPaise: 100_000,
          writtenOffAmountPaise: 50_000, // ₹500 written off in Dec 2026
          status: 'partial',
          writtenOffAt: '2026-12-12T08:00:00.000Z',
          writtenOffByUid: 'u1',
        },
      }),
      makeExpense({
        id: 'shared_dec_pending',
        type: 'expense',
        amountPaise: 200_000,
        transactionDate: '2026-12-02',
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        receivable: {
          counterpartyName: 'Sam',
          expectedAmountPaise: 100_000, // ₹1,000 pending
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      }),
      makeExpense({
        id: 'adv_settled',
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 80_000,
        transactionDate: '2026-10-01',
        categoryId: 'cat_transfer',
        categoryName: 'Transfers',
        receivable: {
          counterpartyName: 'Lee',
          expectedAmountPaise: 80_000,
          receivedAmountPaise: 80_000,
          writtenOffAmountPaise: 0,
          status: 'settled',
        },
      }),
      makeExpense({
        id: 'adv_deleted',
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 50_000,
        deletedAt: '2026-12-03T00:00:00.000Z',
        transactionDate: '2026-12-01',
        categoryId: 'cat_transfer',
        categoryName: 'Transfers',
        receivable: {
          counterpartyName: 'Deleted',
          expectedAmountPaise: 50_000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      }),
      makeExpense({
        id: 'adv_received',
        type: 'advance',
        advanceDirection: 'received',
        amountPaise: 40_000,
        transactionDate: '2026-12-04',
        categoryId: 'cat_transfer',
        categoryName: 'Transfers',
      }),
    ];

    // Pending receivables = (300_000 - 100_000 - 50_000 = 150_000) + 100_000 = 250_000
    expect(computePendingReceivablesPaise(allTransactions)).toBe(250_000);

    const novTxns = allTransactions.filter(
      (i) => i.deletedAt === null && i.transactionDate.startsWith('2026-11'),
    );
    const novSummary = computeMonthlySummary(novTxns, null, categories, {
      allTransactions,
      selectedMonthKey: '2026-11',
    });
    expect(novSummary.writtenOffPaise).toBe(0);
    expect(novSummary.savingsPaise).toBe(500_000);

    const decTxns = allTransactions.filter(
      (i) => i.deletedAt === null && i.transactionDate.startsWith('2026-12'),
    );
    const decSummary = computeMonthlySummary(decTxns, null, categories, {
      allTransactions,
      selectedMonthKey: '2026-12',
    });
    // Personal share of shared_dec_pending = 200_000 - 100_000 = 100_000
    expect(decSummary.netExpensePaise).toBe(100_000);
    // Nov advance write-off with writtenOffAt in 2026-12 lands in Dec summary
    expect(decSummary.writtenOffPaise).toBe(50_000);
    // Dec Savings = 500_000 - 100_000 - 0 - 50_000 = 350_000
    expect(decSummary.savingsPaise).toBe(350_000);
  });

  it('derives Operating Budget monthly limit from active expense categoryLimits instead of stale stored monthlyLimitPaise', () => {
    const merged = mergeWithDefaultCategories([], 'u1').map((cat) =>
      cat.id === 'cat_utilities' ? { ...cat, isActive: false } : cat,
    );
    const staleConfig: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 13_200_000, // Stale stored value (₹1,32,000)
      warningThresholdPct: 80,
      categoryLimits: {
        cat_groceries: 500_000, // ₹5,000 (active expense)
        cat_food: 300_000, // ₹3,000 (active expense)
        cat_one_time: 400_000, // Excluded: One-Time
        cat_utilities: 200_000, // Excluded: inactive
        cat_inv_mutual_funds: 600_000, // Excluded: investment kind
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'groc_1',
        type: 'expense',
        amountPaise: 400_000, // ₹4,000
        categoryId: 'cat_groceries',
        categoryName: 'Groceries',
      }),
    ];

    const summary = computeMonthlySummary(items, staleConfig, merged);
    // ₹5,000 + ₹3,000 = ₹8,000 (800_000 paise)
    expect(summary.monthlyLimitPaise).toBe(800_000);
    expect(summary.remainingBudgetPaise).toBe(400_000);
    expect(summary.budgetUtilizationPct).toBe(50);

    // Falls back to stored monthlyLimitPaise only when categoryLimits is empty
    const legacyConfig: BudgetConfig = {
      ...staleConfig,
      categoryLimits: {},
      monthlyLimitPaise: 1_000_000,
    };
    const legacySummary = computeMonthlySummary(items, legacyConfig, merged);
    expect(legacySummary.monthlyLimitPaise).toBe(1_000_000);
  });

  it('retires src_planned from built-in sources and uniformly budgets custom and built-in Regular categories', () => {
    const builtIn = buildBuiltInPaymentSources('u1');
    expect(builtIn.map((s) => s.id)).toEqual(['src_cash', 'src_other']);
    const mergedSources = mergeWithBuiltInPaymentSources([], 'u1');
    expect(mergedSources.some((s) => s.id === 'src_planned')).toBe(false);

    const customCat = {
      id: 'cat_custom_pet',
      name: 'Pet Care',
      kind: 'expense' as const,
      icon: 'sparkles' as const,
      colorToken: 'teal' as const,
      isActive: true,
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const categories = mergeWithDefaultCategories([customCat], 'u1').map((cat) =>
      cat.id === 'cat_utilities' ? { ...cat, isActive: false } : cat,
    );

    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: null,
      warningThresholdPct: 80,
      categoryLimits: {
        cat_groceries: 400_000, // Built-in Regular: ₹4,000
        cat_custom_pet: 200_000, // Custom Regular: ₹2,000
        cat_one_time: 500_000, // Excluded: One-Time
        cat_utilities: 100_000, // Excluded: inactive
        cat_inv_gold: 300_000, // Excluded: investment kind
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'pet_1',
        type: 'expense',
        amountPaise: 150_000, // ₹1,500
        categoryId: 'cat_custom_pet',
        categoryName: 'Pet Care',
      }),
      makeExpense({
        id: 'groc_1',
        type: 'expense',
        amountPaise: 150_000, // ₹1,500
        categoryId: 'cat_groceries',
        categoryName: 'Groceries',
      }),
    ];

    const summary = computeMonthlySummary(items, budget, categories);
    expect(summary.monthlyLimitPaise).toBe(600_000); // ₹4,000 + ₹2,000
    expect(summary.regularNetExpensePaise).toBe(300_000); // ₹3,000
    expect(summary.budgetUtilizationPct).toBe(50);
    expect(summary.categoryBudgets.map((b) => b.categoryId).sort()).toEqual([
      'cat_custom_pet',
      'cat_groceries',
    ]);
  });

  it('computes Monthly Net Balance & Rollover report across Regular (including zero-spend), Investments, and One-Time', () => {
    const categories = mergeWithDefaultCategories([], 'u1');
    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: null,
      monthlyInvestmentTargetPaise: 500_000, // ₹5,000 Investments budget
      warningThresholdPct: 80,
      categoryLimits: {
        cat_groceries: 300_000, // ₹3,000 -> under spent (₹2,000 actual => +₹1,000)
        cat_food: 100_000, // ₹1,000 -> overspent (₹1,500 personal share => -₹500)
        cat_healthcare: 200_000, // ₹2,000 -> ₹0 spend => +₹2,000
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'groc_1',
        type: 'expense',
        amountPaise: 200_000, // ₹2,000
        categoryId: 'cat_groceries',
        categoryName: 'Groceries',
      }),
      makeExpense({
        id: 'food_shared',
        type: 'expense',
        amountPaise: 250_000, // ₹2,500 paid, ₹1,000 friend share -> ₹1,500 personal share
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        receivable: {
          counterpartyName: 'Friend',
          expectedAmountPaise: 100_000,
          receivedAmountPaise: 100_000,
          writtenOffAmountPaise: 0,
          status: 'settled',
        },
      }),
      makeExpense({
        id: 'food_linked_repay',
        type: 'refund',
        amountPaise: 100_000, // Linked repayment must not double-reduce Food spend
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        linkedTransactionId: 'food_shared',
      }),
      makeExpense({
        id: 'ent_unbudgeted',
        type: 'expense',
        amountPaise: 50_000, // ₹500 unbudgeted Regular spend
        categoryId: 'cat_entertainment',
        categoryName: 'Entertainment',
      }),
      makeExpense({
        id: 'inv_mf',
        type: 'investment',
        amountPaise: 300_000, // ₹3,000
        categoryId: 'cat_inv_mutual_funds',
        categoryName: 'Mutual Funds',
      }),
      makeExpense({
        id: 'inv_gold',
        type: 'investment',
        amountPaise: 250_000, // ₹2,500 (Total ₹5,500 vs ₹5,000 budget => -₹500)
        categoryId: 'cat_inv_gold',
        categoryName: 'Gold',
      }),
      makeExpense({
        id: 'ot_trip',
        type: 'expense',
        amountPaise: 400_000, // ₹4,000 One-Time Trips
        categoryId: 'cat_one_time',
        categoryName: 'One-Time',
        subcategory: 'Trips',
      }),
      makeExpense({
        id: 'ot_refund',
        type: 'refund',
        amountPaise: 100_000, // ₹1,000 unlinked One-Time Trips refund => ₹3,000 net
        categoryId: 'cat_one_time',
        categoryName: 'One-Time',
        subcategory: 'Trips',
      }),
      makeExpense({
        id: 'ot_misc',
        type: 'expense',
        amountPaise: 150_000, // ₹1,500 without subcategory => Uncategorized
        categoryId: 'cat_one_time',
        categoryName: 'One-Time',
      }),
    ];

    const report = computeCategoryRolloverReport(items, budget, categories);

    // Regular summary: Budget = ₹6,000 (600_000), Actual = ₹4,000 (400_000), Net = +₹2,000 (200_000)
    expect(report.regularSummary.totalBudgetPaise).toBe(600_000);
    expect(report.regularSummary.totalActualPaise).toBe(400_000);
    expect(report.regularSummary.netBalancePaise).toBe(200_000);

    // Healthcare (₹0 spend, ₹2,000 budget) included with +₹2,000 and 0% utilization
    const healthcare = report.regularItems.find((i) => i.categoryId === 'cat_healthcare');
    expect(healthcare).toMatchObject({
      actualPaise: 0,
      budgetPaise: 200_000,
      netBalancePaise: 200_000,
      utilizationPct: 0,
      status: 'ok',
      transactionCount: 0,
    });

    // Food overspent by ₹500 -> negative net balance
    const food = report.regularItems.find((i) => i.categoryId === 'cat_food');
    expect(food).toMatchObject({
      actualPaise: 150_000,
      budgetPaise: 100_000,
      netBalancePaise: -50_000,
      status: 'exceeded',
    });

    // Groceries unspent by ₹1,000 -> positive net balance
    const groceries = report.regularItems.find((i) => i.categoryId === 'cat_groceries');
    expect(groceries).toMatchObject({
      actualPaise: 200_000,
      budgetPaise: 300_000,
      netBalancePaise: 100_000,
      status: 'ok',
    });

    // Entertainment appears unbudgeted
    const entertainment = report.regularItems.find((i) => i.categoryId === 'cat_entertainment');
    expect(entertainment).toMatchObject({
      actualPaise: 50_000,
      budgetPaise: null,
      netBalancePaise: null,
    });

    // Investments single group rollup + category breakdown
    expect(report.investments.actualPaise).toBe(550_000);
    expect(report.investments.budgetPaise).toBe(500_000);
    expect(report.investments.netBalancePaise).toBe(-50_000);
    expect(report.investments.utilizationPct).toBe(110);
    expect(report.investments.categories.map((c) => c.categoryId)).toEqual([
      'cat_inv_mutual_funds',
      'cat_inv_gold',
    ]);

    // One-Time single group rollup + subcategory breakdown
    expect(report.oneTime.actualPaise).toBe(450_000);
    expect(report.oneTime.subcategories).toEqual([
      { subcategory: 'Trips', actualPaise: 300_000, sharePct: 67, transactionCount: 2 },
      { subcategory: 'Uncategorized', actualPaise: 150_000, sharePct: 33, transactionCount: 1 },
    ]);
  });

  it('keeps advances out of expenses/savings/budget while attributing full outflow to payment sources', () => {
    const categories = mergeWithDefaultCategories([], 'u1');
    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 500_000,
      warningThresholdPct: 80,
      categoryLimits: {
        cat_food: 500_000,
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'sal_1',
        type: 'income',
        amountPaise: 1_000_000, // ₹10,000
        categoryId: 'cat_salary',
        categoryName: 'Salary',
      }),
      makeExpense({
        id: 'shared_food',
        type: 'expense',
        amountPaise: 300_000, // ₹3,000 paid on card (₹1,000 personal + ₹2,000 friend share)
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        paymentSourceId: 'card_1',
        paymentSourceName: 'HDFC Regalia',
        receivable: {
          counterpartyName: 'Friend',
          expectedAmountPaise: 200_000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      }),
      makeExpense({
        id: 'adv_given',
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 200_000, // ₹2,000 lent from bank account
        categoryId: 'cat_advance',
        categoryName: 'Advance',
        paymentSourceId: 'bank_1',
        paymentSourceName: 'ICICI Savings',
        receivable: {
          counterpartyName: 'Friend',
          expectedAmountPaise: 200_000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      }),
    ];

    const summary = computeMonthlySummary(items, budget, categories);
    // Personal expenses only = ₹1,000 (advances excluded)
    expect(summary.netExpensePaise).toBe(100_000);
    expect(summary.savingsPaise).toBe(900_000);
    expect(summary.budgetUtilizationPct).toBe(20);

    // Payment sources reflect full card charge (₹3,000) and full bank advance outflow (₹2,000)
    expect(summary.paymentSourceBreakdown).toEqual([
      {
        paymentSourceId: 'card_1',
        paymentSourceName: 'HDFC Regalia',
        amountPaise: 300_000,
        sharePct: 60,
        transactionCount: 1,
      },
      {
        paymentSourceId: 'bank_1',
        paymentSourceName: 'ICICI Savings',
        amountPaise: 200_000,
        sharePct: 40,
        transactionCount: 1,
      },
    ]);

    expect(resolveTransactionAmountSign('advance', null, 'given')).toBe('minus');
    expect(resolveTransactionAmountSign('advance', null, 'received')).toBe('plus');
  });

  it('prevents linked refund double-deduction across summary, rollover, trends, and daily flow, and routes shared write-offs to the write-off month', () => {
    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 500_000,
      warningThresholdPct: 80,
      categoryLimits: {
        cat_food: 300_000,
        cat_groceries: 200_000,
      },
    };

    const novShared = makeExpense({
      id: 'shared_nov',
      type: 'expense',
      amountPaise: 300_000, // ₹3,000 paid (₹1,000 yours + ₹2,000 friends)
      categoryId: 'cat_food',
      categoryName: 'Food & Dining',
      transactionDate: '2026-11-28',
      receivable: {
        counterpartyName: 'Office Friends',
        expectedAmountPaise: 200_000,
        receivedAmountPaise: 120_000,
        writtenOffAmountPaise: 80_000,
        writtenOffAt: '2026-12-10T10:00:00.000Z',
        writtenOffByUid: 'u1',
        status: 'settled',
      },
    });
    const decSalary = makeExpense({
      id: 'sal_dec',
      type: 'income',
      amountPaise: 1_000_000,
      categoryId: 'cat_salary',
      categoryName: 'Salary',
      transactionDate: '2026-12-01',
    });
    const decGroceries = makeExpense({
      id: 'groc_dec',
      type: 'expense',
      amountPaise: 100_000, // ₹1,000
      categoryId: 'cat_groceries',
      categoryName: 'Groceries',
      transactionDate: '2026-12-05',
    });
    const decLinkedRefund = makeExpense({
      id: 'refund_linked',
      type: 'refund',
      amountPaise: 120_000, // settles shared_nov; must NOT subtract from Dec Dining/expense totals
      categoryId: 'cat_food',
      categoryName: 'Food & Dining',
      transactionDate: '2026-12-05',
      linkedTransactionId: 'shared_nov',
    });
    const decUnlinkedRefund = makeExpense({
      id: 'refund_unlinked',
      type: 'refund',
      amountPaise: 20_000, // ₹200 regular grocery refund; reduces Groceries from ₹1,000 -> ₹800
      categoryId: 'cat_groceries',
      categoryName: 'Groceries',
      transactionDate: '2026-12-06',
    });

    const all = [novShared, decSalary, decGroceries, decLinkedRefund, decUnlinkedRefund];
    const novItems = [novShared];
    const decItems = [decSalary, decGroceries, decLinkedRefund, decUnlinkedRefund];

    const novSummary = computeMonthlySummary(novItems, budget, categories, {
      allTransactions: all,
      selectedMonthKey: '2026-11',
    });
    expect(novSummary.netExpensePaise).toBe(100_000);
    expect(novSummary.writtenOffPaise).toBe(0);

    const decSummary = computeMonthlySummary(decItems, budget, categories, {
      allTransactions: all,
      selectedMonthKey: '2026-12',
    });
    // ₹1,000 groceries − ₹200 unlinked refund = ₹800; linked refund excluded from expenses
    expect(decSummary.netExpensePaise).toBe(80_000);
    expect(decSummary.totalRefundPaise).toBe(20_000);
    // Write-off loss (₹800) hits December savings without altering category spend
    expect(decSummary.writtenOffPaise).toBe(80_000);
    expect(decSummary.savingsPaise).toBe(1_000_000 - 80_000 - 80_000);

    const decRollover = computeCategoryRolloverReport(decItems, budget, categories);
    expect(decRollover.regularSummary.totalActualPaise).toBe(80_000);
    expect(decRollover.regularItems.find((r) => r.categoryId === 'cat_groceries')?.actualPaise).toBe(
      80_000,
    );

    const trends = computeMonthlyTrends(all, [
      buildMonthWindow(2026, 11),
      buildMonthWindow(2026, 12),
    ]);
    expect(trends[0]?.expensePaise).toBe(100_000);
    expect(trends[1]?.expensePaise).toBe(80_000);

    const grouped = groupExpensesByDate(decItems);
    const dec5 = grouped.find((g) => g.date === '2026-12-05');
    expect(dec5?.netFlowPaise).toBe(-100_000); // linked refund does not offset groceries on Dec 5
    const dec6 = grouped.find((g) => g.date === '2026-12-06');
    expect(dec6?.netFlowPaise).toBe(20_000);

    expect(computePendingReceivablesPaise(all)).toBe(0);
  });

  it('tracks Sent (debit) and Received (credit) investment directions across summary, savings, daily flow, and rollover', () => {
    const categories = mergeWithDefaultCategories([], 'u1');
    const budget: BudgetConfig = {
      id: 'budgets',
      createdByUid: 'u1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
      monthlyLimitPaise: 500_000,
      monthlyInvestmentTargetPaise: 600_000, // ₹6,000 target
      warningThresholdPct: 80,
      categoryLimits: {
        cat_groceries: 500_000,
      },
    };

    const items: Expense[] = [
      makeExpense({
        id: 'inc_1',
        type: 'income',
        amountPaise: 1_000_000, // ₹10,000
        categoryId: 'cat_salary',
        categoryName: 'Salary',
        transactionDate: '2026-12-01',
      }),
      makeExpense({
        id: 'exp_1',
        type: 'expense',
        amountPaise: 100_000, // ₹1,000
        categoryId: 'cat_groceries',
        categoryName: 'Groceries',
        transactionDate: '2026-12-02',
      }),
      makeExpense({
        id: 'inv_sip',
        type: 'investment',
        investmentDirection: 'out',
        amountPaise: 500_000, // ₹5,000 invested
        categoryId: 'cat_inv_mutual_funds',
        categoryName: 'Mutual Funds',
        transactionDate: '2026-12-05',
      }),
      makeExpense({
        id: 'inv_legacy',
        type: 'investment',
        amountPaise: 100_000, // ₹1,000 legacy investment (omitted direction => Sent)
        categoryId: 'cat_inv_gold',
        categoryName: 'Gold',
        transactionDate: '2026-12-05',
      }),
      makeExpense({
        id: 'inv_redeem',
        type: 'investment',
        investmentDirection: 'in',
        amountPaise: 250_000, // ₹2,500 Mutual Fund redemption
        categoryId: 'cat_inv_mutual_funds',
        categoryName: 'Mutual Funds',
        transactionDate: '2026-12-10',
      }),
    ];

    const summary = computeMonthlySummary(items, budget, categories);
    expect(summary.investmentSentPaise).toBe(600_000);
    expect(summary.investmentReceivedPaise).toBe(250_000);
    expect(summary.totalInvestmentPaise).toBe(350_000); // ₹6,000 - ₹2,500 = ₹3,500 net
    // Savings = ₹10,000 - ₹1,000 - ₹3,500 = ₹5,500
    expect(summary.savingsPaise).toBe(550_000);

    const rollover = computeCategoryRolloverReport(items, budget, categories);
    expect(rollover.investments.sentPaise).toBe(600_000);
    expect(rollover.investments.receivedPaise).toBe(250_000);
    expect(rollover.investments.actualPaise).toBe(350_000);
    expect(rollover.investments.netBalancePaise).toBe(250_000); // ₹6,000 target - ₹3,500 net
    expect(rollover.investments.utilizationPct).toBe(58);
    expect(rollover.investments.categories).toEqual([
      expect.objectContaining({
        categoryId: 'cat_inv_mutual_funds',
        sentPaise: 500_000,
        receivedPaise: 250_000,
        actualPaise: 250_000,
      }),
      expect.objectContaining({
        categoryId: 'cat_inv_gold',
        sentPaise: 100_000,
        receivedPaise: 0,
        actualPaise: 100_000,
      }),
    ]);

    const grouped = groupExpensesByDate(items);
    expect(grouped.find((g) => g.date === '2026-12-05')?.netFlowPaise).toBe(-600_000);
    expect(grouped.find((g) => g.date === '2026-12-10')?.netFlowPaise).toBe(250_000);

    // Net-negative investment month (redeemed more than invested) boosts savings
    const netRedeemSummary = computeMonthlySummary(
      [items[0]!, items[4]!],
      budget,
      categories,
    );
    expect(netRedeemSummary.investmentSentPaise).toBe(0);
    expect(netRedeemSummary.investmentReceivedPaise).toBe(250_000);
    expect(netRedeemSummary.totalInvestmentPaise).toBe(-250_000);
    expect(netRedeemSummary.savingsPaise).toBe(1_250_000);

    expect(resolveTransactionAmountSign('investment', null, null, 'out')).toBe('minus');
    expect(resolveTransactionAmountSign('investment', null, null, 'in')).toBe('plus');
  });

  describe('matchesTransactionSearch', () => {
    const baseTx = makeExpense({
      id: 'search_1',
      amountPaise: 147_550, // ₹1,475.50
      type: 'expense',
      categoryId: 'cat_groceries',
      categoryName: 'Groceries',
      subcategory: 'Organic',
      merchant: 'Fresh Mart',
      notes: 'Monthly veggies',
      description: 'Weekly basket',
      paymentSourceId: 'cc_1',
      paymentSourceName: 'HDFC Regalia',
      receivable: {
        counterpartyName: 'Asha',
        expectedAmountPaise: 47_550,
        receivedAmountPaise: 0,
        writtenOffAmountPaise: 0,
        status: 'pending',
      },
    });

    it('matches empty or whitespace query', () => {
      expect(matchesTransactionSearch(baseTx, '')).toBe(true);
      expect(matchesTransactionSearch(baseTx, '   ')).toBe(true);
    });

    it('matches notes, merchant, description, and counterparty', () => {
      expect(matchesTransactionSearch(baseTx, 'veggies')).toBe(true);
      expect(matchesTransactionSearch(baseTx, 'fresh')).toBe(true);
      expect(matchesTransactionSearch(baseTx, 'basket')).toBe(true);
      expect(matchesTransactionSearch(baseTx, 'asha')).toBe(true);
    });

    it('matches expense type and subtype hints', () => {
      expect(matchesTransactionSearch(baseTx, 'expense')).toBe(true);
      expect(matchesTransactionSearch(baseTx, 'shared')).toBe(true);

      const invRedeem = makeExpense({
        id: 'search_inv',
        type: 'investment',
        investmentDirection: 'in',
        categoryId: 'cat_inv_mutual_funds',
        categoryName: 'Mutual Funds',
        amountPaise: 1_500_000, // ₹15,000
      });
      expect(matchesTransactionSearch(invRedeem, 'investment')).toBe(true);
      expect(matchesTransactionSearch(invRedeem, 'redeem')).toBe(true);
      expect(matchesTransactionSearch(invRedeem, 'transfer')).toBe(false);
    });

    it('matches category, subcategory, and resolved overrides', () => {
      expect(matchesTransactionSearch(baseTx, 'grocer')).toBe(true);
      expect(matchesTransactionSearch(baseTx, 'organic')).toBe(true);
      expect(
        matchesTransactionSearch(baseTx, 'essentials', { categoryName: 'Household Essentials' }),
      ).toBe(true);
    });

    it('matches payment source snapshot and resolved override', () => {
      expect(matchesTransactionSearch(baseTx, 'regalia')).toBe(true);
      expect(
        matchesTransactionSearch(baseTx, 'sapphiro', { paymentSourceName: 'ICICI Sapphiro' }),
      ).toBe(true);
    });

    it('matches integer, comma-formatted, currency-prefixed, decimal, and partial amounts', () => {
      expect(matchesTransactionSearch(baseTx, '1475')).toBe(true);
      expect(matchesTransactionSearch(baseTx, '1,475')).toBe(true);
      expect(matchesTransactionSearch(baseTx, '₹1,475.50')).toBe(true);
      expect(matchesTransactionSearch(baseTx, '1475.5')).toBe(true);
      expect(matchesTransactionSearch(baseTx, '1475.50')).toBe(true);
      expect(matchesTransactionSearch(baseTx, '147')).toBe(true);
      expect(matchesTransactionSearch(baseTx, '99999')).toBe(false);

      const roundTx = makeExpense({
        id: 'search_round',
        amountPaise: 1_500_000, // ₹15,000
      });
      expect(matchesTransactionSearch(roundTx, '15000')).toBe(true);
      expect(matchesTransactionSearch(roundTx, '15,000')).toBe(true);
      expect(matchesTransactionSearch(roundTx, '₹15,000')).toBe(true);
    });
  });

  describe('MonthRange helpers and scaled rollover budgets', () => {
    it('builds single, same-year, cross-year, and normalized reversed ranges', () => {
      const dec = buildMonthWindow(2026, 12);
      const nov = buildMonthWindow(2026, 11);
      const feb26 = buildMonthWindow(2026, 2);
      const nov25 = buildMonthWindow(2025, 11);

      const single = buildMonthRange(dec);
      expect(single.isSingleMonth).toBe(true);
      expect(single.monthCount).toBe(1);
      expect(single.label).toBe('Dec 2026');
      expect(single.startDate).toBe('2026-12-01');
      expect(single.endDate).toBe('2026-12-31');

      const twoMonth = buildMonthRange(dec, nov);
      expect(twoMonth.isSingleMonth).toBe(false);
      expect(twoMonth.monthCount).toBe(2);
      expect(twoMonth.label).toBe('Nov – Dec 2026');
      expect(twoMonth.startDate).toBe('2026-11-01');
      expect(twoMonth.endDate).toBe('2026-12-31');

      const crossYear = buildMonthRange(nov25, feb26);
      expect(crossYear.monthCount).toBe(4);
      expect(crossYear.label).toBe('Nov 2025 – Feb 2026');
      expect(crossYear.startDate).toBe('2025-11-01');
      expect(crossYear.endDate).toBe('2026-02-28');
    });

    it('builds Indian fiscal year ranges starting in April', () => {
      const apr = buildIndianFiscalYearRange({ year: 2026, month: 4 });
      expect(apr.label).toBe('Apr 2026');
      expect(apr.monthCount).toBe(1);

      const dec = buildIndianFiscalYearRange({ year: 2026, month: 12 });
      expect(dec.label).toBe('Apr – Dec 2026');
      expect(dec.monthCount).toBe(9);

      const feb = buildIndianFiscalYearRange({ year: 2027, month: 2 });
      expect(feb.label).toBe('Apr 2026 – Feb 2027');
      expect(feb.monthCount).toBe(11);
    });

    it('scales Regular and Investment budgets by monthCount in rollover report', () => {
      const budget: BudgetConfig = {
        id: 'budgets',
        createdByUid: 'u1',
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        monthlyLimitPaise: 500_000,
        monthlyInvestmentTargetPaise: 300_000,
        warningThresholdPct: 80,
        categoryLimits: {
          cat_groceries: 200_000,
        },
      };
      const items: Expense[] = [
        makeExpense({
          id: 'g_nov',
          transactionDate: '2026-11-15',
          amountPaise: 150_000,
          categoryId: 'cat_groceries',
          categoryName: 'Groceries',
        }),
        makeExpense({
          id: 'g_dec',
          transactionDate: '2026-12-15',
          amountPaise: 180_000,
          categoryId: 'cat_groceries',
          categoryName: 'Groceries',
        }),
        makeExpense({
          id: 'inv_nov',
          type: 'investment',
          transactionDate: '2026-11-10',
          amountPaise: 250_000,
          categoryId: 'cat_inv_mutual_funds',
          categoryName: 'Mutual Funds',
        }),
      ];

      const report = computeCategoryRolloverReport(items, budget, categories, 2);
      expect(report.regularSummary.totalBudgetPaise).toBe(400_000); // 2 × ₹2,000 derived from categoryLimits
      expect(report.regularSummary.totalActualPaise).toBe(330_000);
      expect(report.regularSummary.netBalancePaise).toBe(70_000);
      expect(report.regularItems[0]?.budgetPaise).toBe(400_000);
      expect(report.investments.budgetPaise).toBe(600_000); // 2 × ₹3,000
      expect(report.investments.netBalancePaise).toBe(350_000);
    });
  });
});
