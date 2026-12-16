import {
  buildTransaction,
  EXPENSE_SCHEMA_VERSION,
  getTransactionInvestmentDirection,
  getTransactionTransferDirection,
  receivableDetailsSchema,
  type Transaction,
  transactionSchema,
} from '../types';

const BASE = {
  id: 'tx-1',
  createdByUid: 'user-1',
  createdAt: '2026-12-13T09:00:00.000Z',
  updatedAt: '2026-12-13T09:00:00.000Z',
  deletedAt: null,
  schemaVersion: EXPENSE_SCHEMA_VERSION,
  amountPaise: 150000,
  categoryId: 'cat_groceries',
  categoryName: 'Groceries',
  merchant: 'BigBasket',
  notes: 'BB',
  transactionDate: '2026-12-13',
  paymentSourceId: 'src_upi',
  paymentSourceName: 'UPI',
  sourceType: 'upi' as const,
  cardLastFour: null,
  entryMethod: 'manual' as const,
  smsMessageHash: null,
};

describe('Transaction discriminated union & ReceivableDetails', () => {
  it('validates all 6 discriminated union transaction types and supports TS narrowing', () => {
    const items: Transaction[] = [
      buildTransaction({ ...BASE, id: 't-exp', type: 'expense', description: 'Weekly veggies' }),
      buildTransaction({ ...BASE, id: 't-inc', type: 'income', categoryId: 'cat_salary', categoryName: 'Salary' }),
      buildTransaction({ ...BASE, id: 't-inv', type: 'investment', categoryId: 'cat_mutual_funds', categoryName: 'Mutual Funds', investmentDirection: 'out' }),
      buildTransaction({ ...BASE, id: 't-inv-in', type: 'investment', categoryId: 'cat_mutual_funds', categoryName: 'Mutual Funds', investmentDirection: 'in' }),
      buildTransaction({
        ...BASE,
        id: 't-trf',
        type: 'transfer',
        categoryId: 'cat_transfer',
        categoryName: 'Transfer',
        transferDirection: 'out',
      }),
      buildTransaction({ ...BASE, id: 't-ref', type: 'refund', linkedTransactionId: 't-exp' }),
      buildTransaction({
        ...BASE,
        id: 't-adv',
        type: 'advance',
        advanceDirection: 'given',
        receivable: {
          counterpartyName: 'Friend A',
          expectedAmountPaise: 150000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      }),
    ];

    for (const item of items) {
      const parsed = transactionSchema.safeParse(item);
      expect(parsed.success).toBe(true);

      if (item.type === 'transfer') {
        expect(getTransactionTransferDirection(item)).toBe('out');
      } else {
        expect(getTransactionTransferDirection(item)).toBeNull();
      }
      if (item.type === 'advance') {
        expect(item.advanceDirection).toBe('given');
      }
      if (item.type === 'investment') {
        expect(getTransactionInvestmentDirection(item)).toBe(item.id === 't-inv-in' ? 'in' : 'out');
      } else {
        expect(getTransactionInvestmentDirection(item)).toBeNull();
      }
    }
  });

  it('parses legacy Firestore expense documents without description/receivable and strips sourceSms', () => {
    const legacyDoc = {
      ...BASE,
      type: 'expense',
      transferDirection: null,
      sourceSms: 'Rs. 1,500 spent on UPI',
    };

    const parsed = transactionSchema.safeParse(legacyDoc);
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.type === 'expense') {
      expect(parsed.data.description).toBeUndefined();
      expect(parsed.data.receivable).toBeUndefined();
      expect('sourceSms' in parsed.data).toBe(false);
    }

    const legacyInv = transactionSchema.safeParse({
      ...BASE,
      type: 'investment',
      categoryId: 'cat_inv_mutual_funds',
      categoryName: 'Mutual Funds',
    });
    expect(legacyInv.success).toBe(true);
    if (legacyInv.success && legacyInv.data.type === 'investment') {
      expect(getTransactionInvestmentDirection(legacyInv.data)).toBe('out');
    }
  });

  it('validates optional description length and clearing to null', () => {
    const withDescription = transactionSchema.safeParse({
      ...BASE,
      type: 'expense',
      description: 'Birthday dinner split with colleagues',
    });
    expect(withDescription.success).toBe(true);

    const cleared = transactionSchema.safeParse({
      ...BASE,
      type: 'expense',
      description: null,
    });
    expect(cleared.success).toBe(true);

    const tooLong = transactionSchema.safeParse({
      ...BASE,
      type: 'expense',
      description: 'a'.repeat(241),
    });
    expect(tooLong.success).toBe(false);
  });

  it('enforces ReceivableDetails and transaction-level invariants', () => {
    // Over-repayment rejected
    expect(
      receivableDetailsSchema.safeParse({
        counterpartyName: 'Friend A',
        expectedAmountPaise: 100000,
        receivedAmountPaise: 70000,
        writtenOffAmountPaise: 40000,
        status: 'settled',
        writtenOffAt: '2026-12-13T10:00:00.000Z',
        writtenOffByUid: 'user-1',
      }).success,
    ).toBe(false);

    // Write-off missing audit fields rejected
    expect(
      receivableDetailsSchema.safeParse({
        counterpartyName: 'Friend A',
        expectedAmountPaise: 100000,
        receivedAmountPaise: 50000,
        writtenOffAmountPaise: 50000,
        status: 'settled',
      }).success,
    ).toBe(false);

    // Valid write-off passes
    expect(
      receivableDetailsSchema.safeParse({
        counterpartyName: 'Friend A',
        expectedAmountPaise: 100000,
        receivedAmountPaise: 50000,
        writtenOffAmountPaise: 50000,
        status: 'settled',
        writtenOffAt: '2026-12-13T10:00:00.000Z',
        writtenOffByUid: 'user-1',
      }).success,
    ).toBe(true);

    // Shared expense expectedAmountPaise >= amountPaise rejected
    expect(
      transactionSchema.safeParse({
        ...BASE,
        type: 'expense',
        amountPaise: 100000,
        receivable: {
          counterpartyName: 'Office Group',
          expectedAmountPaise: 100000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      }).success,
    ).toBe(false);

    // Advance Given expectedAmountPaise != amountPaise rejected
    expect(
      transactionSchema.safeParse({
        ...BASE,
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 100000,
        receivable: {
          counterpartyName: 'Friend A',
          expectedAmountPaise: 80000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      }).success,
    ).toBe(false);
  });
});
