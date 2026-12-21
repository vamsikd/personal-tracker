import { RepositoryError } from '@/core/domain';

import {
  type AllocationBucket,
  type AllocationEntry,
  type BudgetConfig,
  buildClosingSweepGroupId,
  buildClosingSweepInEntryId,
  buildClosingSweepOutEntryId,
  buildMonthlyClosingEntryId,
  buildSavingsSweepEntryId,
  buildTransaction,
  type BuildTransactionInput,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type ExpenseCategory,
  type MerchantAlias,
  type MonthlyBalanceSnapshot,
  type PaymentSource,
  type SmsDraft,
} from '../domain';

import type { ExpensesRepository } from './expensesRepository';

const NOW = '2026-12-06T10:00:00.000Z';
const LATER = '2026-12-06T12:00:00.000Z';

function buildExpense(
  uid: string,
  overrides: Partial<BuildTransactionInput> & { id: string },
): Expense {
  return buildTransaction({
    createdByUid: uid,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: EXPENSE_SCHEMA_VERSION,
    amountPaise: 249900,
    type: 'expense',
    categoryId: 'cat_shopping',
    categoryName: 'Shopping',
    merchant: 'Amazon',
    notes: 'Headphones',
    transactionDate: '2026-12-06',
    paymentSourceId: 'card_4521',
    paymentSourceName: 'HDFC Regalia',
    sourceType: 'credit_card',
    cardLastFour: '4521',
    entryMethod: 'manual',
    smsMessageHash: null,
    ...overrides,
  });
}

/**
 * Shared ExpensesRepository contract test suite (ADR-0002, SPEC-02).
 * Every adapter (in-memory, Firestore, and future Phase 2 HTTP) must pass this suite unchanged.
 */
export function runExpensesRepositoryContractTests(
  adapterName: string,
  createContext: () => Promise<{
    repo: ExpensesRepository;
    ownerUid: string;
    otherOwnerUid?: string;
    cleanup?: () => Promise<void>;
  }>,
): void {
  describe(`ExpensesRepository contract (${adapterName})`, () => {
    let repo: ExpensesRepository;
    let ownerUid: string;
    let otherOwnerUid: string | undefined;
    let cleanup: (() => Promise<void>) | undefined;

    beforeEach(async () => {
      const ctx = await createContext();
      repo = ctx.repo;
      ownerUid = ctx.ownerUid;
      otherOwnerUid = ctx.otherOwnerUid;
      cleanup = ctx.cleanup;
    });

    afterEach(async () => {
      if (cleanup) {
        await cleanup();
      }
    });

    it('creates, fetches, filters by date range, updates, and soft-deletes expenses', async () => {
      const dec1 = buildExpense(ownerUid, {
        id: 'exp-1',
        transactionDate: '2026-12-01',
        amountPaise: 10000,
        description: 'Weekly staples',
      });
      const dec6 = buildExpense(ownerUid, { id: 'exp-2', transactionDate: '2026-12-06', amountPaise: 25000 });
      const nov28 = buildExpense(ownerUid, { id: 'exp-3', transactionDate: '2026-11-28', amountPaise: 50000 });

      await repo.createExpense(ownerUid, dec1);
      await repo.createExpense(ownerUid, dec6);
      await repo.createExpense(ownerUid, nov28);

      const fetched = await repo.getExpenseById(ownerUid, 'exp-2');
      expect(fetched).toEqual(dec6);
      expect((await repo.getExpenseById(ownerUid, 'exp-1'))?.description).toBe('Weekly staples');

      const december = await repo.listExpenses(ownerUid, {
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      });
      expect(december.map((e) => e.id)).toEqual(['exp-2', 'exp-1']);

      const updated = buildExpense(ownerUid, {
        ...dec6,
        amountPaise: 30000,
        description: 'Updated memo',
        updatedAt: LATER,
      });
      await repo.updateExpense(ownerUid, updated);
      const fetchedUpdated = await repo.getExpenseById(ownerUid, 'exp-2');
      expect(fetchedUpdated?.amountPaise).toBe(30000);
      expect(fetchedUpdated?.description).toBe('Updated memo');

      await repo.removeExpense(ownerUid, 'exp-1', LATER);
      expect(await repo.getExpenseById(ownerUid, 'exp-1')).toBeNull();

      const activeDec = await repo.listExpenses(ownerUid, {
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      });
      expect(activeDec.map((e) => e.id)).toEqual(['exp-2']);

      const allDec = await repo.listExpenses(ownerUid, {
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        includeDeleted: true,
      });
      expect(allDec.map((e) => e.id)).toEqual(['exp-2', 'exp-1']);
    });

    it('detects duplicate SMS hashes and ignores soft-deleted records', async () => {
      const hash = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
      const entry = buildExpense(ownerUid, {
        id: 'exp-sms-1',
        entryMethod: 'sms_auto',
        smsMessageHash: hash,
      });
      await repo.createExpense(ownerUid, entry);

      expect((await repo.findBySmsHash(ownerUid, hash))?.id).toBe('exp-sms-1');

      await repo.removeExpense(ownerUid, 'exp-sms-1', LATER);
      expect(await repo.findBySmsHash(ownerUid, hash)).toBeNull();
    });

    it('rejects invalid payloads and missing targets with RepositoryError', async () => {
      const invalid = buildExpense(ownerUid, { id: 'exp-bad', amountPaise: -50 });
      await expect(repo.createExpense(ownerUid, invalid)).rejects.toMatchObject({
        name: 'RepositoryError',
        kind: 'validation',
      } satisfies Partial<RepositoryError>);

      await expect(repo.removeExpense(ownerUid, 'does-not-exist', LATER)).rejects.toMatchObject({
        name: 'RepositoryError',
        kind: 'not_found',
      } satisfies Partial<RepositoryError>);
    });

    it('manages categories, payment sources, merchant aliases, and budgets per spaceOwnerUid', async () => {
      const cat: ExpenseCategory = {
        id: 'cat_pets',
        name: 'Pets',
        kind: 'expense',
        icon: 'heart-pulse',
        colorToken: 'teal',
        isActive: true,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      const savedCat = await repo.upsertCategory(ownerUid, cat);
      expect('isDefault' in savedCat).toBe(false);
      expect((await repo.listCategories(ownerUid)).map((c) => c.id)).toContain('cat_pets');

      const source: PaymentSource = {
        id: 'card_4521',
        friendlyName: 'HDFC Regalia',
        institutionName: 'HDFC Bank',
        sourceType: 'credit_card',
        lastFourDigits: '4521',
        isActive: true,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      await repo.upsertPaymentSource(ownerUid, source);
      expect((await repo.listPaymentSources(ownerUid)).map((s) => s.id)).toContain('card_4521');

      const alias: MerchantAlias = {
        id: 'bb',
        alias: 'BB',
        normalizedAlias: 'bb',
        merchantName: 'BigBasket',
        categoryId: 'cat_groceries',
        usageCount: 2,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      await repo.upsertMerchantAlias(ownerUid, alias);
      expect((await repo.listMerchantAliases(ownerUid)).map((a) => a.normalizedAlias)).toEqual([
        'bb',
      ]);

      await repo.removeMerchantAlias(ownerUid, 'bb', LATER);
      expect(await repo.listMerchantAliases(ownerUid)).toEqual([]);

      const budgets: BudgetConfig = {
        id: 'budgets',
        monthlyLimitPaise: 10000000,
        monthlyInvestmentTargetPaise: 5000000,
        warningThresholdPct: 80,
        categoryLimits: { cat_groceries: 1200000 },
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      expect(await repo.getBudgetConfig(ownerUid)).toBeNull();
      await repo.saveBudgetConfig(ownerUid, budgets);
      expect(await repo.getBudgetConfig(ownerUid)).toEqual(budgets);

      const clearedTarget: BudgetConfig = {
        ...budgets,
        monthlyInvestmentTargetPaise: null,
        updatedAt: LATER,
      };
      await repo.saveBudgetConfig(ownerUid, clearedTarget);
      expect((await repo.getBudgetConfig(ownerUid))?.monthlyInvestmentTargetPaise).toBeNull();

      if (otherOwnerUid) {
        expect(await repo.listExpenses(otherOwnerUid)).toEqual([]);
        expect(await repo.getBudgetConfig(otherOwnerUid)).toBeNull();
      }
    });

    it('manages shared SMS review drafts with atomic approve/dismiss cleanup (ADR-0006)', async () => {
      const hashApprove = '11112222333344445555666677778888';
      const hashDismiss = 'aaaabbbbccccddddeeeeffff00001111';
      const makeDraft = (hash: string, receivedAt: string): SmsDraft => ({
        id: hash,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        amountPaise: 75000,
        type: 'expense',
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        merchant: 'Swiggy',
        notes: 'Swiggy',
        transactionDate: '2026-12-06',
        paymentSourceId: 'card_4521',
        paymentSourceName: 'HDFC Regalia',
        sourceType: 'credit_card',
        cardLastFour: '4521',
        entryMethod: 'sms_auto',
        smsMessageHash: hash,
        sourceSms: 'Rs. 750 spent on HDFC Card 4521 at SWIGGY on 06-Dec-2026.',
        sender: 'VM-HDFCBK',
        receivedAt,
        rawCounterparty: 'SWIGGY',
        accountSuffix: '4521',
        transferDirectionLabel: null,
      });

      await repo.upsertSmsDrafts(ownerUid, [
        makeDraft(hashApprove, '2026-12-06T11:00:00.000Z'),
        makeDraft(hashDismiss, '2026-12-06T12:00:00.000Z'),
      ]);

      const listed = await repo.listSmsDrafts(ownerUid);
      expect(listed.map((d) => d.smsMessageHash)).toEqual([hashDismiss, hashApprove]);

      // Approve atomically creates Expense and hard-deletes draft
      const approved = buildExpense(ownerUid, {
        id: 'exp-from-draft',
        entryMethod: 'sms_auto',
        smsMessageHash: hashApprove,
      });
      await repo.approveSmsDraft(ownerUid, hashApprove, approved);
      expect((await repo.getExpenseById(ownerUid, 'exp-from-draft'))?.smsMessageHash).toBe(
        hashApprove,
      );
      expect((await repo.listSmsDrafts(ownerUid)).map((d) => d.smsMessageHash)).toEqual([
        hashDismiss,
      ]);

      // Dismiss atomically records hash in dismissedSms and hard-deletes draft
      await repo.dismissSmsDraft(ownerUid, hashDismiss, ownerUid, LATER);
      expect(await repo.listSmsDrafts(ownerUid)).toEqual([]);
      expect(await repo.listDismissedSmsHashes(ownerUid)).toContain(hashDismiss);

      if (otherOwnerUid) {
        expect(await repo.listSmsDrafts(otherOwnerUid)).toEqual([]);
        expect(await repo.listDismissedSmsHashes(otherOwnerUid)).toEqual([]);
      }
    });

    it('atomically syncs linked Advance settlements, enforces guards, recalculates on edit/delete, and supports write-offs', async () => {
      const advA = buildExpense(ownerUid, {
        id: 'adv-a',
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 300_000, // ₹3,000
        categoryId: 'cat_advance',
        categoryName: 'Advance',
        receivable: {
          counterpartyName: 'Aarav',
          expectedAmountPaise: 300_000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      });
      const advB = buildExpense(ownerUid, {
        id: 'adv-b',
        type: 'advance',
        advanceDirection: 'given',
        amountPaise: 200_000, // ₹2,000
        categoryId: 'cat_advance',
        categoryName: 'Advance',
        receivable: {
          counterpartyName: 'Neha',
          expectedAmountPaise: 200_000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      });
      await repo.createExpense(ownerUid, advA);
      await repo.createExpense(ownerUid, advB);

      // Link partial repayment -> advA flips to partial
      const ret1 = buildExpense(ownerUid, {
        id: 'ret-1',
        type: 'advance',
        advanceDirection: 'received',
        amountPaise: 100_000,
        categoryId: 'cat_advance',
        categoryName: 'Advance',
        linkedTransactionId: 'adv-a',
      });
      await repo.createExpense(ownerUid, ret1);
      expect((await repo.getExpenseById(ownerUid, 'adv-a'))?.type).toBe('advance');
      const afterRet1 = await repo.getExpenseById(ownerUid, 'adv-a');
      expect(afterRet1?.type === 'advance' && afterRet1.receivable).toMatchObject({
        receivedAmountPaise: 100_000,
        status: 'partial',
      });

      // Over-repayment guard blocks approving an SMS draft exceeding remaining ₹2,000
      const hashOver = 'bbbbbbbbccccccccddddddddeeeeeeee';
      await repo.upsertSmsDrafts(ownerUid, [
        {
          id: hashOver,
          createdByUid: ownerUid,
          createdAt: NOW,
          updatedAt: NOW,
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
          amountPaise: 250_000,
          type: 'income',
          categoryId: null,
          categoryName: null,
          merchant: 'Aarav',
          notes: null,
          transactionDate: '2026-12-06',
          paymentSourceId: 'bank_1',
          paymentSourceName: 'ICICI',
          sourceType: 'bank_account',
          cardLastFour: null,
          entryMethod: 'sms_auto',
          smsMessageHash: hashOver,
          sourceSms: 'Credited Rs 2500',
          sender: 'VM-ICICIB',
          receivedAt: LATER,
          rawCounterparty: 'Aarav',
          accountSuffix: '1234',
          transferDirectionLabel: null,
        },
      ]);
      const overApproved = buildExpense(ownerUid, {
        id: 'ret-over',
        type: 'advance',
        advanceDirection: 'received',
        amountPaise: 250_000,
        categoryId: 'cat_advance',
        categoryName: 'Advance',
        linkedTransactionId: 'adv-a',
        entryMethod: 'sms_auto',
        smsMessageHash: hashOver,
      });
      await expect(repo.approveSmsDraft(ownerUid, hashOver, overApproved)).rejects.toMatchObject({
        kind: 'validation',
      });

      // Valid SMS draft approval atomically settles adv-a and clears the draft
      const validApproved = buildExpense(ownerUid, {
        ...overApproved,
        id: 'ret-2',
        amountPaise: 200_000,
      });
      await repo.approveSmsDraft(ownerUid, hashOver, validApproved);
      const settledA = await repo.getExpenseById(ownerUid, 'adv-a');
      expect(settledA?.type === 'advance' && settledA.receivable).toMatchObject({
        receivedAmountPaise: 300_000,
        status: 'settled',
      });
      expect(await repo.listSmsDrafts(ownerUid)).toEqual([]);

      // Parent deletion blocked while linked children exist
      await expect(repo.removeExpense(ownerUid, 'adv-a', LATER)).rejects.toMatchObject({
        kind: 'validation',
      });

      // Re-linking ret-2 from adv-a -> adv-b updates both parents atomically
      await repo.updateExpense(
        ownerUid,
        buildExpense(ownerUid, {
          ...validApproved,
          linkedTransactionId: 'adv-b',
          updatedAt: LATER,
        }),
      );
      const reopenedA = await repo.getExpenseById(ownerUid, 'adv-a');
      expect(reopenedA?.type === 'advance' && reopenedA.receivable).toMatchObject({
        receivedAmountPaise: 100_000,
        status: 'partial',
      });
      const settledB = await repo.getExpenseById(ownerUid, 'adv-b');
      expect(settledB?.type === 'advance' && settledB.receivable).toMatchObject({
        receivedAmountPaise: 200_000,
        status: 'settled',
      });

      // Deleting linked ret-2 reverts adv-b back to pending
      await repo.removeExpense(ownerUid, 'ret-2', LATER);
      const revertedB = await repo.getExpenseById(ownerUid, 'adv-b');
      expect(revertedB?.type === 'advance' && revertedB.receivable).toMatchObject({
        receivedAmountPaise: 0,
        status: 'pending',
      });

      // Writing off remaining balance on adv-a records audit fields and settles it
      const writtenOffA = await repo.writeOffReceivable(ownerUid, 'adv-a', ownerUid, LATER);
      expect(writtenOffA.type === 'advance' && writtenOffA.receivable).toMatchObject({
        receivedAmountPaise: 100_000,
        writtenOffAmountPaise: 200_000,
        writtenOffAt: LATER,
        writtenOffByUid: ownerUid,
        status: 'settled',
      });
    });

    it('tracks shared expense receivables, linked SMS refunds, write-offs, and soft-delete recalculations atomically', async () => {
      const sharedDinner = buildExpense(ownerUid, {
        id: 'shared-dinner',
        type: 'expense',
        amountPaise: 300_000,
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        receivable: {
          counterpartyName: 'Roommates',
          expectedAmountPaise: 200_000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 0,
          status: 'pending',
        },
      });
      await repo.createExpense(ownerUid, sharedDinner);

      const refundOne = buildExpense(ownerUid, {
        id: 'refund-1',
        type: 'refund',
        amountPaise: 100_000,
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        linkedTransactionId: 'shared-dinner',
      });
      await repo.createExpense(ownerUid, refundOne);

      const afterFirst = await repo.getExpenseById(ownerUid, 'shared-dinner');
      expect(afterFirst?.type === 'expense' && afterFirst.receivable).toMatchObject({
        receivedAmountPaise: 100_000,
        status: 'partial',
      });

      const refundHash = 'ffffffffffffffffffffffffffffffff';
      await repo.upsertSmsDrafts(ownerUid, [
        {
          id: refundHash,
          createdByUid: ownerUid,
          createdAt: NOW,
          updatedAt: NOW,
          deletedAt: null,
          schemaVersion: EXPENSE_SCHEMA_VERSION,
          amountPaise: 50_000,
          type: 'refund',
          categoryId: 'cat_food',
          categoryName: 'Food & Dining',
          merchant: 'Roommate',
          notes: 'Roommate',
          transactionDate: '2026-12-10',
          paymentSourceId: 'src_other',
          paymentSourceName: 'Other',
          sourceType: 'other',
          cardLastFour: null,
          entryMethod: 'sms_auto',
          smsMessageHash: refundHash,
          sourceSms: 'Credited Rs 500',
          sender: 'VM-ICICIB',
          receivedAt: LATER,
          rawCounterparty: 'Roommate',
          accountSuffix: '1234',
          transferDirectionLabel: null,
        },
      ]);

      const refundTwo = buildExpense(ownerUid, {
        id: 'refund-2',
        type: 'refund',
        amountPaise: 50_000,
        categoryId: 'cat_food',
        categoryName: 'Food & Dining',
        linkedTransactionId: 'shared-dinner',
        entryMethod: 'sms_auto',
        smsMessageHash: refundHash,
      });
      await repo.approveSmsDraft(ownerUid, refundHash, refundTwo);

      const afterSecond = await repo.getExpenseById(ownerUid, 'shared-dinner');
      expect(afterSecond?.type === 'expense' && afterSecond.receivable).toMatchObject({
        receivedAmountPaise: 150_000,
        status: 'partial',
      });

      // Soft-deleting refund-2 recalculates parent back down to 100_000
      await repo.removeExpense(ownerUid, 'refund-2', LATER);
      const afterDelete = await repo.getExpenseById(ownerUid, 'shared-dinner');
      expect(afterDelete?.type === 'expense' && afterDelete.receivable).toMatchObject({
        receivedAmountPaise: 100_000,
        status: 'partial',
      });

      // Parent deletion blocked while refund-1 remains linked
      await expect(repo.removeExpense(ownerUid, 'shared-dinner', LATER)).rejects.toMatchObject({
        kind: 'validation',
      });

      // Writing off remaining 100_000 settles shared-dinner with audit metadata
      const settledShared = await repo.writeOffReceivable(
        ownerUid,
        'shared-dinner',
        ownerUid,
        LATER,
      );
      expect(settledShared.type === 'expense' && settledShared.receivable).toMatchObject({
        receivedAmountPaise: 100_000,
        writtenOffAmountPaise: 100_000,
        writtenOffAt: LATER,
        writtenOffByUid: ownerUid,
        status: 'settled',
      });
    });

    it('persists creditLimitPaise, manages allocation buckets, and handles monthly snapshots & atomic carry-forward (BOW-14)', async () => {
      const creditCard: PaymentSource = {
        id: 'card_limit_1',
        friendlyName: 'Example Credit Card',
        institutionName: 'HDFC Bank',
        sourceType: 'credit_card',
        lastFourDigits: '4521',
        creditLimitPaise: 20_000_000,
        isActive: true,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      await repo.upsertPaymentSource(ownerUid, creditCard);
      const savedCard = (await repo.listPaymentSources(ownerUid)).find((s) => s.id === 'card_limit_1');
      expect(savedCard?.creditLimitPaise).toBe(20_000_000);

      const invalidCard: PaymentSource = {
        ...creditCard,
        id: 'bank_bad_limit',
        sourceType: 'bank_account',
      };
      await expect(repo.upsertPaymentSource(ownerUid, invalidCard)).rejects.toMatchObject({
        name: 'RepositoryError',
        kind: 'validation',
      } satisfies Partial<RepositoryError>);

      const bucketB: AllocationBucket = {
        id: 'bucket_buffer',
        name: 'Buffer Savings',
        kind: 'standalone',
        linkedCategoryId: null,
        defaultMonthlyAllocationPaise: 500_000,
        icon: 'wallet',
        colorToken: 'blue',
        isActive: true,
        sortOrder: 2,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      const bucketA: AllocationBucket = {
        id: 'bucket_groceries',
        name: 'Groceries Fund',
        kind: 'category',
        linkedCategoryId: 'cat_groceries',
        defaultMonthlyAllocationPaise: 1_500_000,
        icon: 'shopping-cart',
        colorToken: 'emerald',
        isActive: true,
        sortOrder: 1,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      const bucketDeleted: AllocationBucket = {
        ...bucketB,
        id: 'bucket_deleted',
        name: 'Old Bucket',
        deletedAt: LATER,
      };

      await repo.upsertAllocationBucket(ownerUid, bucketB);
      await repo.upsertAllocationBucket(ownerUid, bucketA);
      await repo.upsertAllocationBucket(ownerUid, bucketDeleted);
      expect((await repo.listAllocationBuckets(ownerUid)).map((b) => b.id)).toEqual([
        'bucket_groceries',
        'bucket_buffer',
      ]);

      await expect(
        repo.upsertAllocationBucket(ownerUid, {
          ...bucketA,
          id: 'bucket_bad',
          linkedCategoryId: null,
        }),
      ).rejects.toMatchObject({ kind: 'validation' });

      expect(await repo.getMonthlySnapshot(ownerUid, '2026-12')).toBeNull();
      await expect(repo.getMonthlySnapshot(ownerUid, '2026-13')).rejects.toMatchObject({
        kind: 'validation',
      });

      const novSnapshot: MonthlyBalanceSnapshot = {
        id: '2026-11',
        monthKey: '2026-11',
        accountOpeningsPaise: { bank_1: 4_000_000 },
        allocationOpeningsPaise: { bucket_buffer: 1_000_000 },
        allocationContributionOverridesPaise: {},
        allocationAdjustmentsPaise: {},
        closedAt: null,
        closedByUid: null,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      const decSnapshot: MonthlyBalanceSnapshot = {
        id: '2026-12',
        monthKey: '2026-12',
        accountOpeningsPaise: { bank_1: 5_000_000, card_limit_1: -500_000 },
        allocationOpeningsPaise: { bucket_groceries: 200_000, bucket_buffer: 1_500_000 },
        allocationContributionOverridesPaise: { bucket_groceries: 1_000_000 },
        allocationAdjustmentsPaise: { bucket_buffer: -50_000 },
        closedAt: null,
        closedByUid: null,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };

      await repo.saveMonthlySnapshot(ownerUid, novSnapshot);
      await repo.saveMonthlySnapshot(ownerUid, decSnapshot);
      expect(await repo.getMonthlySnapshot(ownerUid, '2026-12')).toEqual(decSnapshot);
      expect((await repo.listMonthlySnapshots(ownerUid)).map((s) => s.monthKey)).toEqual([
        '2026-12',
        '2026-11',
      ]);

      // Reject closeMonthAndCarryForward without closedAt/closedByUid
      const janSnapshot: MonthlyBalanceSnapshot = {
        id: '2027-01',
        monthKey: '2027-01',
        accountOpeningsPaise: { bank_1: 6_200_000, card_limit_1: -200_000 },
        allocationOpeningsPaise: { bucket_groceries: 400_000, bucket_buffer: 1_950_000 },
        allocationContributionOverridesPaise: {},
        allocationAdjustmentsPaise: {},
        closedAt: null,
        closedByUid: null,
        createdByUid: ownerUid,
        createdAt: LATER,
        updatedAt: LATER,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      await expect(
        repo.closeMonthAndCarryForward(ownerUid, decSnapshot, janSnapshot),
      ).rejects.toMatchObject({ kind: 'validation' });

      // Reject non-consecutive next month and ensure current month stays unclosed
      const closedDec: MonthlyBalanceSnapshot = {
        ...decSnapshot,
        closedAt: LATER,
        closedByUid: ownerUid,
        updatedAt: LATER,
      };
      const febSnapshot: MonthlyBalanceSnapshot = {
        ...janSnapshot,
        id: '2027-02',
        monthKey: '2027-02',
      };
      await expect(
        repo.closeMonthAndCarryForward(ownerUid, closedDec, febSnapshot),
      ).rejects.toMatchObject({ kind: 'validation' });
      expect((await repo.getMonthlySnapshot(ownerUid, '2026-12'))?.closedAt).toBeNull();
      expect(await repo.getMonthlySnapshot(ownerUid, '2027-02')).toBeNull();

      // Valid atomic carry-forward (including Dec -> Jan year rollover)
      const carried = await repo.closeMonthAndCarryForward(ownerUid, closedDec, janSnapshot);
      expect(carried.current).toEqual(closedDec);
      expect(carried.next).toEqual(janSnapshot);
      expect((await repo.getMonthlySnapshot(ownerUid, '2026-12'))?.closedAt).toBe(LATER);
      expect(await repo.getMonthlySnapshot(ownerUid, '2027-01')).toEqual(janSnapshot);

      if (otherOwnerUid) {
        expect(await repo.listAllocationBuckets(otherOwnerUid)).toEqual([]);
        expect(await repo.listMonthlySnapshots(otherOwnerUid)).toEqual([]);
        expect(await repo.getMonthlySnapshot(otherOwnerUid, '2026-12')).toBeNull();
      }
    });

    it('manages stateful allocationEntries, atomic transfer pairs, and atomic closing posts (BOW-15)', async () => {
      const makeEntry = (overrides: Partial<AllocationEntry> & { id: string }): AllocationEntry => ({
        bucketId: 'bucket_edu',
        monthKey: '2026-12',
        entryDate: '2026-12-15',
        entryKind: 'adjustment',
        amountPaise: 50_000,
        transferGroupId: null,
        counterpartyBucketId: null,
        counterpartyBucketName: null,
        note: null,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
        ...overrides,
      });

      // Single manual adjustment
      const adj = makeEntry({ id: 'adj_1', note: 'Initial bonus' });
      await repo.upsertAllocationEntry(ownerUid, adj);
      expect((await repo.listAllocationEntries(ownerUid)).map((e) => e.id)).toEqual(['adj_1']);

      // Reject saving paired kind via single upsert
      await expect(
        repo.upsertAllocationEntry(
          ownerUid,
          makeEntry({
            id: 'bad_leg',
            entryKind: 'transfer_out',
            amountPaise: -10_000,
            transferGroupId: 'grp_bad',
            counterpartyBucketId: 'bucket_buffer',
            counterpartyBucketName: 'Buffer',
          }),
        ),
      ).rejects.toMatchObject({ kind: 'validation' });

      // Atomic paired transfer
      const outLeg = makeEntry({
        id: 'tx_out_1',
        bucketId: 'bucket_buffer',
        entryDate: '2026-12-20',
        entryKind: 'transfer_out',
        amountPaise: -200_000,
        transferGroupId: 'grp_1',
        counterpartyBucketId: 'bucket_edu',
        counterpartyBucketName: 'Education',
        note: 'Refill education',
      });
      const inLeg = makeEntry({
        id: 'tx_in_1',
        bucketId: 'bucket_edu',
        entryDate: '2026-12-20',
        entryKind: 'transfer_in',
        amountPaise: 200_000,
        transferGroupId: 'grp_1',
        counterpartyBucketId: 'bucket_buffer',
        counterpartyBucketName: 'Buffer',
        note: 'Refill education',
      });
      await expect(
        repo.saveAllocationTransferPair(ownerUid, outLeg, { ...inLeg, amountPaise: 150_000 }),
      ).rejects.toMatchObject({ kind: 'validation' });

      await repo.saveAllocationTransferPair(ownerUid, outLeg, inLeg);
      expect(
        (await repo.listAllocationEntries(ownerUid, { bucketId: 'bucket_edu' })).map((e) => e.id),
      ).toEqual(['tx_in_1', 'adj_1']);

      // Reject removing paired leg via single remove
      await expect(repo.removeAllocationEntry(ownerUid, 'tx_out_1', LATER)).rejects.toMatchObject({
        kind: 'validation',
      });

      // Atomic remove both legs
      await repo.removeAllocationTransferPair(ownerUid, 'tx_out_1', 'tx_in_1', LATER);
      expect((await repo.listAllocationEntries(ownerUid)).map((e) => e.id)).toEqual(['adj_1']);
      expect(
        (await repo.listAllocationEntries(ownerUid, { includeDeleted: true })).map((e) => e.id),
      ).toHaveLength(3);

      // Soft-delete single adjustment
      await repo.removeAllocationEntry(ownerUid, 'adj_1', LATER);
      expect(await repo.listAllocationEntries(ownerUid)).toEqual([]);

      // Close month with deterministic closing + paired sweep + savings sweep, then Re-close
      const closedDec: MonthlyBalanceSnapshot = {
        id: '2026-12',
        monthKey: '2026-12',
        accountOpeningsPaise: {},
        allocationOpeningsPaise: { bucket_edu: 1_000_000 },
        allocationContributionOverridesPaise: {},
        allocationAdjustmentsPaise: {},
        closedAt: NOW,
        closedByUid: ownerUid,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      };
      const janSnapshot: MonthlyBalanceSnapshot = {
        ...closedDec,
        id: '2027-01',
        monthKey: '2027-01',
        closedAt: null,
        closedByUid: null,
      };
      const closingEdu = makeEntry({
        id: buildMonthlyClosingEntryId('2026-12', 'bucket_edu'),
        entryDate: '2026-12-31',
        entryKind: 'monthly_closing',
        amountPaise: 500_000,
      });
      const sweepGroup = buildClosingSweepGroupId('2026-12', 'bucket_food');
      const sweepOut = makeEntry({
        id: buildClosingSweepOutEntryId('2026-12', 'bucket_food'),
        bucketId: 'bucket_food',
        entryDate: '2026-12-31',
        entryKind: 'closing_sweep_out',
        amountPaise: -100_000,
        transferGroupId: sweepGroup,
        counterpartyBucketId: 'bucket_buffer',
        counterpartyBucketName: 'Buffer',
      });
      const sweepIn = makeEntry({
        id: buildClosingSweepInEntryId('2026-12', 'bucket_food'),
        bucketId: 'bucket_buffer',
        entryDate: '2026-12-31',
        entryKind: 'closing_sweep_in',
        amountPaise: 100_000,
        transferGroupId: sweepGroup,
        counterpartyBucketId: 'bucket_food',
        counterpartyBucketName: 'Food',
      });
      const savingsSweep = makeEntry({
        id: buildSavingsSweepEntryId('2026-12'),
        bucketId: 'bucket_buffer',
        entryDate: '2026-12-31',
        entryKind: 'savings_sweep',
        amountPaise: 300_000,
      });

      await repo.closeMonthAndCarryForward(ownerUid, closedDec, janSnapshot, {
        upsertEntries: [closingEdu, sweepOut, sweepIn, savingsSweep],
      });
      expect(
        (await repo.listAllocationEntries(ownerUid, { monthKey: '2026-12' })).length,
      ).toBe(4);

      // Re-close updates closingEdu preserving original createdByUid/createdAt and cleans obsolete sweeps
      const editorUid = 'editor-uid-99';
      await repo.closeMonthAndCarryForward(
        ownerUid,
        { ...closedDec, closedAt: LATER, closedByUid: editorUid, updatedAt: LATER },
        { ...janSnapshot, updatedAt: LATER },
        {
          upsertEntries: [
            { ...closingEdu, amountPaise: 450_000, createdByUid: editorUid, createdAt: LATER, updatedAt: LATER },
          ],
          obsoleteEntryIds: [sweepOut.id, sweepIn.id, savingsSweep.id],
        },
      );
      const afterReclose = await repo.listAllocationEntries(ownerUid, { monthKey: '2026-12' });
      expect(afterReclose).toHaveLength(1);
      expect(afterReclose[0]).toMatchObject({
        id: closingEdu.id,
        amountPaise: 450_000,
        createdByUid: ownerUid,
        createdAt: NOW,
        updatedAt: LATER,
      });

      if (otherOwnerUid) {
        expect(await repo.listAllocationEntries(otherOwnerUid)).toEqual([]);
      }
    });
  });
}
