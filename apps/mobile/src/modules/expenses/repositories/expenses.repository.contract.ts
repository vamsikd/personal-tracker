import { RepositoryError } from '@/core/domain';

import {
  type BudgetConfig,
  buildTransaction,
  type BuildTransactionInput,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type ExpenseCategory,
  type MerchantAlias,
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
      await repo.upsertCategory(ownerUid, cat);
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
  });
}
