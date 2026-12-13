import {
  applyReceivableWriteOff,
  computeReceivableRemainingPaise,
  deriveReceivableStatus,
  extractRecentCounterparties,
  filterReceivables,
  getReceivableStatusPresentation,
  recomputeParentReceivable,
} from '../receivables';
import {
  buildTransaction,
  type BuildTransactionInput,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
} from '../types';

const NOW = '2026-12-10T10:00:00.000Z';
const LATER = '2026-12-12T10:00:00.000Z';

function makeTx(
  overrides: Partial<BuildTransactionInput> & { id: string },
): Expense {
  return buildTransaction({
    createdByUid: 'u1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    amountPaise: 100_000,
    type: 'advance',
    advanceDirection: 'given',
    categoryId: 'cat_advance',
    categoryName: 'Advance',
    merchant: 'Friend',
    notes: null,
    transactionDate: '2026-12-10',
    paymentSourceId: 'bank_1',
    paymentSourceName: 'ICICI Savings',
    sourceType: 'bank_account',
    cardLastFour: null,
    entryMethod: 'manual',
    smsMessageHash: null,
    ...overrides,
  });
}

describe('receivables 3-state engine', () => {
  it('derives pending, partial, and settled statuses and remaining paise accurately', () => {
    expect(deriveReceivableStatus(100_000, 0, 0)).toBe('pending');
    expect(deriveReceivableStatus(100_000, 40_000, 0)).toBe('partial');
    expect(deriveReceivableStatus(100_000, 100_000, 0)).toBe('settled');
    expect(deriveReceivableStatus(100_000, 40_000, 60_000)).toBe('settled');

    expect(
      computeReceivableRemainingPaise({
        expectedAmountPaise: 100_000,
        receivedAmountPaise: 35_000,
        writtenOffAmountPaise: 15_000,
      }),
    ).toBe(50_000);
  });

  it('recomputes parent status across partial & full repayments and guards against over-repayment', () => {
    const parent = makeTx({
      id: 'adv_1',
      receivable: {
        counterpartyName: 'Aarav',
        expectedAmountPaise: 200_000,
        receivedAmountPaise: 0,
        writtenOffAmountPaise: 0,
        status: 'pending',
      },
    });

    const partialChild = makeTx({
      id: 'ret_1',
      advanceDirection: 'received',
      amountPaise: 75_000,
      linkedTransactionId: 'adv_1',
    });

    const afterPartial = recomputeParentReceivable(parent, [partialChild], LATER);
    expect(afterPartial.type === 'advance' && afterPartial.receivable?.receivedAmountPaise).toBe(
      75_000,
    );
    expect(afterPartial.type === 'advance' && afterPartial.receivable?.status).toBe('partial');

    const finalChild = makeTx({
      id: 'ret_2',
      advanceDirection: 'received',
      amountPaise: 125_000,
      linkedTransactionId: 'adv_1',
    });
    const afterFull = recomputeParentReceivable(parent, [partialChild, finalChild], LATER);
    expect(afterFull.type === 'advance' && afterFull.receivable?.receivedAmountPaise).toBe(
      200_000,
    );
    expect(afterFull.type === 'advance' && afterFull.receivable?.status).toBe('settled');

    const overChild = makeTx({
      id: 'ret_over',
      advanceDirection: 'received',
      amountPaise: 130_000,
      linkedTransactionId: 'adv_1',
    });
    expect(() =>
      recomputeParentReceivable(parent, [partialChild, overChild], LATER),
    ).toThrow(/exceeds remaining/i);
  });

  it('writes off remaining balance with audit metadata and blocks duplicate write-off', () => {
    const partialParent = makeTx({
      id: 'adv_partial',
      receivable: {
        counterpartyName: 'Rohan',
        expectedAmountPaise: 300_000,
        receivedAmountPaise: 100_000,
        writtenOffAmountPaise: 0,
        status: 'partial',
      },
    });

    const writtenOff = applyReceivableWriteOff(partialParent, 'actor_uid', LATER);
    expect(writtenOff.type === 'advance' && writtenOff.receivable).toMatchObject({
      expectedAmountPaise: 300_000,
      receivedAmountPaise: 100_000,
      writtenOffAmountPaise: 200_000,
      status: 'settled',
      writtenOffAt: LATER,
      writtenOffByUid: 'actor_uid',
    });

    expect(() => applyReceivableWriteOff(writtenOff, 'actor_uid', LATER)).toThrow(/already settled/i);
  });

  it('filters receivables with open oldest-first and settled newest-first and extracts recent counterparties', () => {
    const oldPending = makeTx({
      id: 'adv_old',
      transactionDate: '2026-10-05',
      receivable: {
        counterpartyName: 'Neha',
        expectedAmountPaise: 100_000,
        receivedAmountPaise: 0,
        writtenOffAmountPaise: 0,
        status: 'pending',
      },
    });
    const newerPartial = makeTx({
      id: 'adv_new',
      transactionDate: '2026-12-01',
      receivable: {
        counterpartyName: 'Aarav',
        expectedAmountPaise: 100_000,
        receivedAmountPaise: 50_000,
        writtenOffAmountPaise: 0,
        status: 'partial',
      },
    });
    const oldSettled = makeTx({
      id: 'adv_s1',
      transactionDate: '2026-09-01',
      receivable: {
        counterpartyName: 'Vikram',
        expectedAmountPaise: 50_000,
        receivedAmountPaise: 50_000,
        writtenOffAmountPaise: 0,
        status: 'settled',
      },
    });
    const newSettled = makeTx({
      id: 'adv_s2',
      transactionDate: '2026-12-10',
      receivable: {
        counterpartyName: 'neha',
        expectedAmountPaise: 50_000,
        receivedAmountPaise: 50_000,
        writtenOffAmountPaise: 0,
        status: 'settled',
      },
    });

    const all = [newerPartial, oldPending, oldSettled, newSettled];
    expect(filterReceivables(all, 'open').map((i) => i.id)).toEqual(['adv_old', 'adv_new']);
    expect(filterReceivables(all, 'pending').map((i) => i.id)).toEqual(['adv_old']);
    expect(filterReceivables(all, 'partial').map((i) => i.id)).toEqual(['adv_new']);
    expect(filterReceivables(all, 'settled').map((i) => i.id)).toEqual(['adv_s2', 'adv_s1']);

    // Deduplicated case-insensitively with newest first
    expect(extractRecentCounterparties(all)).toEqual(['neha', 'Aarav', 'Vikram']);
  });

  it('derives semantic status badge variants across pending, partial, and settled outcomes', () => {
    expect(
      getReceivableStatusPresentation({
        status: 'pending',
        receivedAmountPaise: 0,
        writtenOffAmountPaise: 0,
      }),
    ).toEqual({ label: 'Pending', variant: 'default' });

    expect(
      getReceivableStatusPresentation({
        status: 'partial',
        receivedAmountPaise: 20_000,
        writtenOffAmountPaise: 0,
      }),
    ).toEqual({ label: 'Partial', variant: 'primary' });

    expect(
      getReceivableStatusPresentation({
        status: 'settled',
        receivedAmountPaise: 50_000,
        writtenOffAmountPaise: 0,
      }),
    ).toEqual({ label: 'Settled', variant: 'success' });

    expect(
      getReceivableStatusPresentation({
        status: 'settled',
        receivedAmountPaise: 20_000,
        writtenOffAmountPaise: 30_000,
      }),
    ).toEqual({ label: 'Settled', variant: 'warning' });

    expect(
      getReceivableStatusPresentation({
        status: 'settled',
        receivedAmountPaise: 0,
        writtenOffAmountPaise: 50_000,
      }),
    ).toEqual({ label: 'Settled', variant: 'destructive' });
  });
});
