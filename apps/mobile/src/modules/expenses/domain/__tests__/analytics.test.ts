import {
  buildMonthWindow,
  buildTrailingMonthWindows,
  computeMonthDeltaPct,
  computeMonthlySummary,
  computeMonthlyTrends,
  groupExpensesByDate,
  shiftMonthWindow,
} from '../analytics';
import { buildDefaultCategories } from '../defaults';
import {
  type BudgetConfig,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  expenseSchema,
} from '../types';

const categories = buildDefaultCategories('u1');

function makeExpense(overrides: Partial<Expense> & { id: string }): Expense {
  return {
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
  };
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
    expect(summary.budgetUtilizationPct).toBe(65);
    expect(summary.remainingBudgetPaise).toBe(350000);
    expect(summary.budgetStatus).toBe('ok');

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
});
