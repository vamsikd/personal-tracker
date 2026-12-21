import {
  type AllocationBucket,
  type AllocationEntry,
  buildTransaction,
  EXPENSE_SCHEMA_VERSION,
  type MonthlyBalanceSnapshot,
  type PaymentSource,
} from '@/modules/expenses/domain';
import { createInMemoryExpensesRepository } from '@/modules/expenses/repositories/inMemoryExpensesRepository';

import {
  formatExpensesBundleAsCsv,
  formatExpensesBundleAsJson,
  loadExpensesExportBundle,
} from '../exportService';

const mockRepo = createInMemoryExpensesRepository();

jest.mock('../repositories', () => ({
  repositories: {
    get expenses() {
      return mockRepo;
    },
  },
}));

describe('exportService (BOW-14 JSON & CSV backup)', () => {
  it('includes allocationBuckets, monthlySnapshots, and creditLimitPaise in the JSON backup bundle', async () => {
    const ownerUid = 'owner-export-1';
    const now = '2026-12-20T10:00:00.000Z';

    const card: PaymentSource = {
      id: 'card_1',
      friendlyName: 'Example Credit Card',
      institutionName: 'HDFC Bank',
      sourceType: 'credit_card',
      lastFourDigits: '4521',
      creditLimitPaise: 25_000_000,
      isActive: true,
      createdByUid: ownerUid,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const bucket: AllocationBucket = {
      id: 'bkt_buffer',
      name: 'Buffer Savings',
      kind: 'standalone',
      linkedCategoryId: null,
      defaultMonthlyAllocationPaise: 500_000,
      icon: 'wallet',
      colorToken: 'blue',
      isActive: true,
      sortOrder: 0,
      createdByUid: ownerUid,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const snapshot: MonthlyBalanceSnapshot = {
      id: '2026-12',
      monthKey: '2026-12',
      accountOpeningsPaise: { card_1: -100_000 },
      allocationOpeningsPaise: { bkt_buffer: 1_000_000 },
      allocationContributionOverridesPaise: {},
      allocationAdjustmentsPaise: { bkt_buffer: 25_000 },
      closedAt: now,
      closedByUid: ownerUid,
      createdByUid: ownerUid,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const expense = buildTransaction({
      id: 'exp-1',
      type: 'expense',
      amountPaise: 125_000,
      categoryId: 'cat_groceries',
      categoryName: 'Groceries',
      merchant: 'Example Mart',
      notes: 'Weekly groceries',
      transactionDate: '2026-12-20',
      paymentSourceId: 'card_1',
      paymentSourceName: 'Example Credit Card',
      sourceType: 'credit_card',
      cardLastFour: '4521',
      entryMethod: 'manual',
      smsMessageHash: null,
      createdByUid: ownerUid,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    });

    await mockRepo.upsertPaymentSource(ownerUid, card);
    await mockRepo.upsertAllocationBucket(ownerUid, bucket);
    const ledgerEntry: AllocationEntry = {
      id: 'ae_export_1',
      bucketId: 'bkt_buffer',
      monthKey: '2026-12',
      entryDate: '2026-12-20',
      entryKind: 'adjustment',
      amountPaise: 25_000,
      transferGroupId: null,
      counterpartyBucketId: null,
      counterpartyBucketName: null,
      note: 'Manual top-up',
      createdByUid: ownerUid,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    await mockRepo.upsertAllocationEntry(ownerUid, ledgerEntry);
    await mockRepo.saveMonthlySnapshot(ownerUid, snapshot);
    await mockRepo.createExpense(ownerUid, expense);

    const bundle = await loadExpensesExportBundle(ownerUid);
    expect(bundle.allocationBuckets).toEqual([bucket]);
    expect(bundle.allocationEntries).toEqual([ledgerEntry]);
    expect(bundle.monthlySnapshots).toEqual([snapshot]);
    expect(bundle.paymentSources[0]?.creditLimitPaise).toBe(25_000_000);

    const parsedJson = JSON.parse(formatExpensesBundleAsJson(bundle)) as typeof bundle;
    expect(parsedJson.allocationBuckets).toEqual([bucket]);
    expect(parsedJson.allocationEntries).toEqual([ledgerEntry]);
    expect(parsedJson.monthlySnapshots).toEqual([snapshot]);
    expect(parsedJson.expenses.map((e) => e.id)).toEqual(['exp-1']);

    const csv = formatExpensesBundleAsCsv(bundle);
    expect(csv).toContain('2026-12-20,expense,1250.00,125000,Groceries');
  });
});
