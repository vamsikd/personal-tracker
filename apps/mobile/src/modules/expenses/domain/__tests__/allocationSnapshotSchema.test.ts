import {
  allocationBucketSchema,
  allocationEntrySchema,
  bucketIncludesInvestments,
  buildClosingSweepGroupId,
  buildClosingSweepInEntryId,
  buildClosingSweepOutEntryId,
  buildMonthlyClosingEntryId,
  buildSavingsSweepEntryId,
  EXPENSE_SCHEMA_VERSION,
  getAllocationBucketCategoryIds,
  getAllocationBucketMonthEndPolicy,
  getNextMonthKey,
  MAX_SNAPSHOT_MAP_ENTRIES,
  monthlyBalanceSnapshotSchema,
  paymentSourceSchema,
} from '../types';

const NOW = '2026-12-20T10:00:00.000Z';
const BASE = {
  createdByUid: 'user-1',
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  schemaVersion: EXPENSE_SCHEMA_VERSION,
};

describe('BOW-14 schemas & helpers', () => {
  describe('paymentSourceSchema.creditLimitPaise', () => {
    const baseSource = {
      ...BASE,
      id: 'card_1',
      friendlyName: 'Example Credit Card',
      institutionName: 'HDFC Bank',
      sourceType: 'credit_card' as const,
      lastFourDigits: '4521',
      isActive: true,
    };

    it('accepts positive integer paise, null, or omitted creditLimitPaise on credit cards', () => {
      expect(paymentSourceSchema.safeParse({ ...baseSource, creditLimitPaise: 25000000 }).success).toBe(true);
      expect(paymentSourceSchema.safeParse({ ...baseSource, creditLimitPaise: null }).success).toBe(true);
      expect(paymentSourceSchema.safeParse(baseSource).success).toBe(true);
    });

    it('rejects non-positive, non-integer, or non-credit-card creditLimitPaise', () => {
      expect(paymentSourceSchema.safeParse({ ...baseSource, creditLimitPaise: 0 }).success).toBe(false);
      expect(paymentSourceSchema.safeParse({ ...baseSource, creditLimitPaise: -10000 }).success).toBe(false);
      expect(paymentSourceSchema.safeParse({ ...baseSource, creditLimitPaise: 100.5 }).success).toBe(false);
      expect(
        paymentSourceSchema.safeParse({
          ...baseSource,
          sourceType: 'bank_account',
          creditLimitPaise: 1000000,
        }).success,
      ).toBe(false);
      expect(
        paymentSourceSchema.safeParse({
          ...baseSource,
          sourceType: 'cash',
          creditLimitPaise: 50000,
        }).success,
      ).toBe(false);
    });
  });

  describe('allocationBucketSchema', () => {
    const baseBucket = {
      ...BASE,
      id: 'bucket_1',
      name: 'Groceries Fund',
      icon: 'shopping-cart' as const,
      colorToken: 'emerald' as const,
      isActive: true,
      sortOrder: 0,
      defaultMonthlyAllocationPaise: 1500000,
    };

    it('accepts valid category, investment, and standalone buckets', () => {
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'category',
          linkedCategoryId: 'cat_groceries',
        }).success,
      ).toBe(true);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          id: 'bucket_inv',
          name: 'Investments',
          kind: 'investment',
          linkedCategoryId: null,
          defaultMonthlyAllocationPaise: 0,
        }).success,
      ).toBe(true);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          id: 'bucket_buffer',
          name: 'Buffer Savings',
          kind: 'standalone',
          linkedCategoryId: null,
          defaultMonthlyAllocationPaise: null,
        }).success,
      ).toBe(true);
    });

    it('rejects invalid category links, names, sortOrder, and allocation amounts', () => {
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'category',
          linkedCategoryId: null,
        }).success,
      ).toBe(false);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'investment',
          linkedCategoryId: 'cat_inv_mutual_funds',
        }).success,
      ).toBe(false);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'standalone',
          linkedCategoryId: 'cat_other_expense',
        }).success,
      ).toBe(false);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'standalone',
          linkedCategoryId: null,
          defaultMonthlyAllocationPaise: -1,
        }).success,
      ).toBe(false);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'standalone',
          linkedCategoryId: null,
          defaultMonthlyAllocationPaise: 100.25,
        }).success,
      ).toBe(false);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'standalone',
          linkedCategoryId: null,
          sortOrder: -1,
        }).success,
      ).toBe(false);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'standalone',
          linkedCategoryId: null,
          name: 'x'.repeat(41),
        }).success,
      ).toBe(false);
    });

    it('supports multi-category linkedCategoryIds and optional includesInvestments with backward compatibility', () => {
      const multiCatBucket = {
        ...baseBucket,
        name: 'Daily Living',
        kind: 'category' as const,
        linkedCategoryId: 'cat_groceries',
        linkedCategoryIds: ['cat_groceries', 'cat_dining'],
        includesInvestments: true,
      };
      expect(allocationBucketSchema.safeParse(multiCatBucket).success).toBe(true);
      expect(getAllocationBucketCategoryIds(multiCatBucket)).toEqual([
        'cat_groceries',
        'cat_dining',
      ]);
      expect(bucketIncludesInvestments(multiCatBucket)).toBe(true);

      // Legacy single linkedCategoryId doc
      const legacyBucket = {
        kind: 'category' as const,
        linkedCategoryId: 'cat_groceries',
      };
      expect(getAllocationBucketCategoryIds(legacyBucket)).toEqual(['cat_groceries']);
      expect(bucketIncludesInvestments(legacyBucket)).toBe(false);
      expect(bucketIncludesInvestments({ kind: 'investment' })).toBe(true);

      // Duplicate linkedCategoryIds rejected
      expect(
        allocationBucketSchema.safeParse({
          ...multiCatBucket,
          linkedCategoryIds: ['cat_groceries', 'cat_groceries'],
        }).success,
      ).toBe(false);

      // Mismatched first entry rejected
      expect(
        allocationBucketSchema.safeParse({
          ...multiCatBucket,
          linkedCategoryIds: ['cat_dining', 'cat_groceries'],
        }).success,
      ).toBe(false);

      // Empty linkedCategoryIds on category bucket rejected
      expect(
        allocationBucketSchema.safeParse({
          ...multiCatBucket,
          linkedCategoryIds: [],
        }).success,
      ).toBe(false);

      // Standalone with linkedCategoryIds or includesInvestments rejected
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'standalone',
          linkedCategoryId: null,
          linkedCategoryIds: ['cat_groceries'],
        }).success,
      ).toBe(false);
      expect(
        allocationBucketSchema.safeParse({
          ...baseBucket,
          kind: 'standalone',
          linkedCategoryId: null,
          includesInvestments: true,
        }).success,
      ).toBe(false);
    });
  });

  describe('monthlyBalanceSnapshotSchema', () => {
    const baseSnapshot = {
      ...BASE,
      id: '2026-12',
      monthKey: '2026-12',
      accountOpeningsPaise: { bank_1: 5000000, card_1: -1200000 },
      allocationOpeningsPaise: { bucket_1: 3000000 },
      allocationContributionOverridesPaise: { bucket_1: 500000 },
      allocationAdjustmentsPaise: { bucket_1: -25000 },
      closedAt: null,
      closedByUid: null,
    };

    it('accepts valid open and closed snapshots with signed integer paise maps', () => {
      expect(monthlyBalanceSnapshotSchema.safeParse(baseSnapshot).success).toBe(true);
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          closedAt: NOW,
          closedByUid: 'user-1',
        }).success,
      ).toBe(true);
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          allocationContributionOverridesPaise: { bucket_1: 0 },
        }).success,
      ).toBe(true);
    });

    it('rejects malformed monthKeys, id mismatch, non-integer/negative override maps, oversized maps, and partial close audit', () => {
      for (const badMonth of ['2026-13', '2026-00', '2026-1', '2026-12-01', 'dec-2026']) {
        expect(
          monthlyBalanceSnapshotSchema.safeParse({
            ...baseSnapshot,
            id: badMonth,
            monthKey: badMonth,
          }).success,
        ).toBe(false);
      }
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          id: '2026-11',
          monthKey: '2026-12',
        }).success,
      ).toBe(false);
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          accountOpeningsPaise: { bank_1: 123.45 },
        }).success,
      ).toBe(false);
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          allocationContributionOverridesPaise: { bucket_1: -100 },
        }).success,
      ).toBe(false);
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          allocationAdjustmentsPaise: { ' leading': 100 },
        }).success,
      ).toBe(false);
      const oversized: Record<string, number> = {};
      for (let i = 0; i <= MAX_SNAPSHOT_MAP_ENTRIES; i++) {
        oversized[`k_${i}`] = 100;
      }
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          accountOpeningsPaise: oversized,
        }).success,
      ).toBe(false);
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          closedAt: NOW,
          closedByUid: null,
        }).success,
      ).toBe(false);
      expect(
        monthlyBalanceSnapshotSchema.safeParse({
          ...baseSnapshot,
          closedAt: null,
          closedByUid: 'user-1',
        }).success,
      ).toBe(false);
    });
  });

  describe('getNextMonthKey', () => {
    it('increments mid-year months, rolls December to next January, and rejects invalid keys', () => {
      expect(getNextMonthKey('2026-01')).toBe('2026-02');
      expect(getNextMonthKey('2026-09')).toBe('2026-10');
      expect(getNextMonthKey('2026-12')).toBe('2027-01');
      expect(() => getNextMonthKey('2026-13')).toThrow('Month key must be YYYY-MM.');
      expect(() => getNextMonthKey('2026-1')).toThrow('Month key must be YYYY-MM.');
    });
  });

  describe('BOW-15 monthEndPolicy & allocationEntrySchema', () => {
    it('supports monthEndPolicy defaulting to rollover and rejects sweep_to_buffer on standalone', () => {
      const catBucket = {
        ...BASE,
        id: 'bucket_edu',
        name: 'Education',
        kind: 'category' as const,
        linkedCategoryId: 'cat_education',
        defaultMonthlyAllocationPaise: 2_000_000,
        icon: 'graduation-cap' as const,
        colorToken: 'blue' as const,
        isActive: true,
        sortOrder: 0,
      };
      expect(allocationBucketSchema.safeParse(catBucket).success).toBe(true);
      expect(getAllocationBucketMonthEndPolicy(catBucket)).toBe('rollover');
      expect(
        allocationBucketSchema.safeParse({ ...catBucket, monthEndPolicy: 'sweep_to_buffer' })
          .success,
      ).toBe(true);
      expect(
        getAllocationBucketMonthEndPolicy({
          kind: 'category',
          monthEndPolicy: 'sweep_to_buffer',
        }),
      ).toBe('sweep_to_buffer');
      expect(
        getAllocationBucketMonthEndPolicy({
          kind: 'standalone',
          monthEndPolicy: 'sweep_to_buffer',
        }),
      ).toBe('rollover');
      expect(
        allocationBucketSchema.safeParse({
          ...catBucket,
          kind: 'standalone',
          linkedCategoryId: null,
          monthEndPolicy: 'sweep_to_buffer',
        }).success,
      ).toBe(false);
    });

    it('validates all AllocationEntryKind variants and deterministic system IDs', () => {
      const baseEntry = {
        ...BASE,
        id: 'ae_1',
        bucketId: 'bkt_edu',
        monthKey: '2026-12',
        entryDate: '2026-12-31',
        transferGroupId: null,
        counterpartyBucketId: null,
        counterpartyBucketName: null,
        note: null,
      };

      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryKind: 'transfer_out',
          amountPaise: -500_000,
          transferGroupId: 'grp_1',
          counterpartyBucketId: 'bkt_buffer',
          counterpartyBucketName: 'Buffer',
        }).success,
      ).toBe(true);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          id: 'ae_2',
          bucketId: 'bkt_buffer',
          entryKind: 'transfer_in',
          amountPaise: 500_000,
          transferGroupId: 'grp_1',
          counterpartyBucketId: 'bkt_edu',
          counterpartyBucketName: 'Education',
        }).success,
      ).toBe(true);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryKind: 'adjustment',
          amountPaise: -25_000,
          note: 'Manual correction',
        }).success,
      ).toBe(true);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          id: buildMonthlyClosingEntryId('2026-12', 'bkt_edu'),
          entryKind: 'monthly_closing',
          amountPaise: 1_000_000,
        }).success,
      ).toBe(true);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          id: buildClosingSweepOutEntryId('2026-12', 'bkt_edu'),
          entryKind: 'closing_sweep_out',
          amountPaise: -1_000_000,
          transferGroupId: buildClosingSweepGroupId('2026-12', 'bkt_edu'),
          counterpartyBucketId: 'bkt_buffer',
          counterpartyBucketName: 'Buffer',
        }).success,
      ).toBe(true);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          id: buildClosingSweepInEntryId('2026-12', 'bkt_edu'),
          bucketId: 'bkt_buffer',
          entryKind: 'closing_sweep_in',
          amountPaise: 1_000_000,
          transferGroupId: buildClosingSweepGroupId('2026-12', 'bkt_edu'),
          counterpartyBucketId: 'bkt_edu',
          counterpartyBucketName: 'Education',
        }).success,
      ).toBe(true);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          id: buildSavingsSweepEntryId('2026-12'),
          bucketId: 'bkt_buffer',
          entryKind: 'savings_sweep',
          amountPaise: -150_000,
        }).success,
      ).toBe(true);

      // Reject invalid payloads
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryKind: 'adjustment',
          amountPaise: 0,
        }).success,
      ).toBe(false);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryKind: 'transfer_out',
          amountPaise: 500_000,
          transferGroupId: 'grp_bad',
          counterpartyBucketId: 'bkt_buffer',
        }).success,
      ).toBe(false);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryKind: 'transfer_in',
          amountPaise: -500_000,
          transferGroupId: 'grp_bad',
          counterpartyBucketId: 'bkt_buffer',
        }).success,
      ).toBe(false);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryKind: 'transfer_out',
          amountPaise: -100,
          transferGroupId: 'grp_self',
          counterpartyBucketId: 'bkt_edu',
        }).success,
      ).toBe(false);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryDate: '2026-11-30',
          entryKind: 'adjustment',
          amountPaise: 100,
        }).success,
      ).toBe(false);
      expect(
        allocationEntrySchema.safeParse({
          ...baseEntry,
          entryKind: 'adjustment',
          amountPaise: 100,
          transferGroupId: 'should_be_null',
        }).success,
      ).toBe(false);
    });
  });
});
