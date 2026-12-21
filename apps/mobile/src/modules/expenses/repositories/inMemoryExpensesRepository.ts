import { RepositoryError } from '@/core/domain';

import {
  type AllocationBucket,
  allocationBucketSchema,
  type AllocationEntry,
  applyReceivableWriteOff,
  type BudgetConfig,
  budgetConfigSchema,
  compareExpensesByRecency,
  DISMISSED_SMS_MAX_HASHES,
  type Expense,
  type ExpenseCategory,
  expenseCategorySchema,
  expenseSchema,
  getLinkedTransactionId,
  getNextMonthKey,
  isPairedAllocationEntryKind,
  isReceivableParentTransaction,
  type MerchantAlias,
  merchantAliasSchema,
  MONTH_KEY_REGEX,
  type MonthlyBalanceSnapshot,
  monthlyBalanceSnapshotSchema,
  type PaymentSource,
  paymentSourceSchema,
  recomputeParentReceivable,
  type SmsDraft,
  smsDraftSchema,
} from '../domain';

import {
  compareAllocationEntriesDesc,
  preserveExistingBaseAudit,
  validateCloseMonthEntries,
  validateManualSingleAllocationEntry,
  validateTransferPair,
} from './allocationEntryHelpers';
import type {
  AllocationEntryListFilter,
  CloseMonthCarryForwardOptions,
  ExpenseListFilter,
  ExpensesRepository,
} from './expensesRepository';

interface SpaceStore {
  expenses: Map<string, Expense>;
  smsDrafts: Map<string, SmsDraft>;
  dismissedSmsHashes: string[];
  categories: Map<string, ExpenseCategory>;
  paymentSources: Map<string, PaymentSource>;
  aliases: Map<string, MerchantAlias>;
  budgets: BudgetConfig | null;
  allocationBuckets: Map<string, AllocationBucket>;
  allocationEntries: Map<string, AllocationEntry>;
  monthlySnapshots: Map<string, MonthlyBalanceSnapshot>;
}

function cloneSnapshot(snapshot: MonthlyBalanceSnapshot): MonthlyBalanceSnapshot {
  return {
    ...snapshot,
    accountOpeningsPaise: { ...snapshot.accountOpeningsPaise },
    allocationOpeningsPaise: { ...snapshot.allocationOpeningsPaise },
    allocationContributionOverridesPaise: { ...snapshot.allocationContributionOverridesPaise },
    allocationAdjustmentsPaise: { ...snapshot.allocationAdjustmentsPaise },
  };
}

function validateOrThrow<T>(
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } },
  input: unknown,
  label: string,
): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new RepositoryError('validation', parsed.error.issues[0]?.message ?? `Invalid ${label}.`);
  }
  return parsed.data;
}

/**
 * In-memory implementation of `ExpensesRepository` for fast unit and contract testing.
 */
export function createInMemoryExpensesRepository(): ExpensesRepository {
  const spaces = new Map<string, SpaceStore>();

  function getSpace(uid: string): SpaceStore {
    let store = spaces.get(uid);
    if (!store) {
      store = {
        expenses: new Map(),
        smsDrafts: new Map(),
        dismissedSmsHashes: [],
        categories: new Map(),
        paymentSources: new Map(),
        aliases: new Map(),
        budgets: null,
        allocationBuckets: new Map(),
        allocationEntries: new Map(),
        monthlySnapshots: new Map(),
      };
      spaces.set(uid, store);
    }
    return store;
  }

  function listActiveLinkedChildren(store: SpaceStore, parentId: string): Expense[] {
    const children: Expense[] = [];
    for (const item of store.expenses.values()) {
      if (item.deletedAt === null && getLinkedTransactionId(item) === parentId) {
        children.push({ ...item });
      }
    }
    return children;
  }

  function buildUpdatedParentForLink(
    store: SpaceStore,
    parentId: string,
    nextChildrenForParent: (existingChildren: Expense[]) => Expense[],
    nowIso: string,
  ): Expense {
    const parent = store.expenses.get(parentId);
    if (!parent || parent.deletedAt !== null) {
      throw new RepositoryError('not_found', 'Linked receivable transaction was not found.');
    }
    const existingChildren = listActiveLinkedChildren(store, parentId);
    try {
      const nextParent = recomputeParentReceivable(
        parent,
        nextChildrenForParent(existingChildren),
        nowIso,
      );
      return validateOrThrow(expenseSchema, nextParent, 'receivable parent');
    } catch (err) {
      if (err instanceof RepositoryError) {
        throw err;
      }
      throw new RepositoryError(
        'validation',
        err instanceof Error ? err.message : 'Unable to update linked receivable.',
        err,
      );
    }
  }

  return {
    async listExpenses(spaceOwnerUid: string, filter: ExpenseListFilter = {}): Promise<Expense[]> {
      const store = getSpace(spaceOwnerUid);
      return Array.from(store.expenses.values())
        .filter((item) => {
          if (!filter.includeDeleted && item.deletedAt !== null) {
            return false;
          }
          if (filter.startDate && item.transactionDate < filter.startDate) {
            return false;
          }
          if (filter.endDate && item.transactionDate > filter.endDate) {
            return false;
          }
          return true;
        })
        .sort(compareExpensesByRecency)
        .map((item) => ({ ...item }));
    },

    async getExpenseById(spaceOwnerUid: string, id: string): Promise<Expense | null> {
      const found = getSpace(spaceOwnerUid).expenses.get(id);
      if (!found || found.deletedAt !== null) {
        return null;
      }
      return { ...found };
    },

    async findBySmsHash(spaceOwnerUid: string, smsMessageHash: string): Promise<Expense | null> {
      const store = getSpace(spaceOwnerUid);
      for (const item of store.expenses.values()) {
        if (item.deletedAt === null && item.smsMessageHash === smsMessageHash) {
          return { ...item };
        }
      }
      return null;
    },

    async createExpense(spaceOwnerUid: string, input: Expense): Promise<Expense> {
      const valid = validateOrThrow(expenseSchema, input, 'expense');
      const store = getSpace(spaceOwnerUid);
      const linkedParentId = getLinkedTransactionId(valid);
      let updatedParent: Expense | null = null;
      if (linkedParentId) {
        if (linkedParentId === valid.id) {
          throw new RepositoryError('validation', 'A transaction cannot link to itself.');
        }
        updatedParent = buildUpdatedParentForLink(
          store,
          linkedParentId,
          (children) => [...children.filter((c) => c.id !== valid.id), valid],
          valid.updatedAt,
        );
      }
      store.expenses.set(valid.id, { ...valid });
      if (updatedParent) {
        store.expenses.set(updatedParent.id, { ...updatedParent });
      }
      return { ...valid };
    },

    async updateExpense(spaceOwnerUid: string, input: Expense): Promise<Expense> {
      const valid = validateOrThrow(expenseSchema, input, 'expense');
      const store = getSpace(spaceOwnerUid);
      const previous = store.expenses.get(valid.id);
      if (!previous) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }

      if (isReceivableParentTransaction(previous) && !isReceivableParentTransaction(valid)) {
        const linkedChildren = listActiveLinkedChildren(store, valid.id);
        if (linkedChildren.length > 0) {
          throw new RepositoryError(
            'validation',
            'Delete or unlink linked settlements before changing this transaction type.',
          );
        }
      }

      const oldParentId = getLinkedTransactionId(previous);
      const newParentId = getLinkedTransactionId(valid);
      if (newParentId === valid.id) {
        throw new RepositoryError('validation', 'A transaction cannot link to itself.');
      }

      const affectedParentIds = Array.from(
        new Set([oldParentId, newParentId].filter((pid): pid is string => Boolean(pid))),
      );
      const updatedParents: Expense[] = [];
      for (const parentId of affectedParentIds) {
        const nextParent = buildUpdatedParentForLink(
          store,
          parentId,
          (children) => {
            const withoutCurrent = children.filter((c) => c.id !== valid.id);
            return newParentId === parentId ? [...withoutCurrent, valid] : withoutCurrent;
          },
          valid.updatedAt,
        );
        updatedParents.push(nextParent);
      }

      store.expenses.set(valid.id, { ...valid });
      for (const parent of updatedParents) {
        store.expenses.set(parent.id, { ...parent });
      }
      return { ...valid };
    },

    async removeExpense(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void> {
      const store = getSpace(spaceOwnerUid);
      const existing = store.expenses.get(id);
      if (!existing) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }

      const linkedChildren = listActiveLinkedChildren(store, id);
      if (linkedChildren.length > 0) {
        throw new RepositoryError(
          'validation',
          `This transaction has ${linkedChildren.length} linked ${linkedChildren.length === 1 ? 'settlement' : 'settlements'}. Delete or unlink them first.`,
        );
      }

      const linkedParentId = existing.deletedAt === null ? getLinkedTransactionId(existing) : null;
      let updatedParent: Expense | null = null;
      if (linkedParentId) {
        const parent = store.expenses.get(linkedParentId);
        if (parent && isReceivableParentTransaction(parent)) {
          updatedParent = buildUpdatedParentForLink(
            store,
            linkedParentId,
            (children) => children.filter((c) => c.id !== id),
            updatedAt,
          );
        }
      }

      store.expenses.set(id, { ...existing, deletedAt: updatedAt, updatedAt });
      if (updatedParent) {
        store.expenses.set(updatedParent.id, { ...updatedParent });
      }
    },

    async writeOffReceivable(
      spaceOwnerUid: string,
      parentId: string,
      actorUid: string,
      nowIso: string,
    ): Promise<Expense> {
      const store = getSpace(spaceOwnerUid);
      const parent = store.expenses.get(parentId);
      if (!parent || parent.deletedAt !== null) {
        throw new RepositoryError('not_found', 'Receivable transaction not found.');
      }
      let nextParent: Expense;
      try {
        nextParent = validateOrThrow(
          expenseSchema,
          applyReceivableWriteOff(parent, actorUid, nowIso),
          'receivable write-off',
        );
      } catch (err) {
        if (err instanceof RepositoryError) {
          throw err;
        }
        throw new RepositoryError(
          'validation',
          err instanceof Error ? err.message : 'Unable to write off receivable.',
          err,
        );
      }
      store.expenses.set(nextParent.id, { ...nextParent });
      return { ...nextParent };
    },

    async listSmsDrafts(spaceOwnerUid: string): Promise<SmsDraft[]> {
      return Array.from(getSpace(spaceOwnerUid).smsDrafts.values())
        .filter((d) => d.deletedAt === null)
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
        .map((d) => ({ ...d }));
    },

    async upsertSmsDrafts(spaceOwnerUid: string, drafts: readonly SmsDraft[]): Promise<void> {
      const store = getSpace(spaceOwnerUid);
      for (const draft of drafts) {
        const valid = validateOrThrow(
          smsDraftSchema,
          { ...draft, id: draft.smsMessageHash },
          'SMS draft',
        );
        store.smsDrafts.set(valid.smsMessageHash, { ...valid });
      }
    },

    async approveSmsDraft(
      spaceOwnerUid: string,
      smsMessageHash: string,
      expense: Expense,
    ): Promise<Expense> {
      const valid = validateOrThrow(expenseSchema, expense, 'expense');
      const store = getSpace(spaceOwnerUid);
      const linkedParentId = getLinkedTransactionId(valid);
      let updatedParent: Expense | null = null;
      if (linkedParentId) {
        if (linkedParentId === valid.id) {
          throw new RepositoryError('validation', 'A transaction cannot link to itself.');
        }
        updatedParent = buildUpdatedParentForLink(
          store,
          linkedParentId,
          (children) => [...children.filter((c) => c.id !== valid.id), valid],
          valid.updatedAt,
        );
      }
      store.expenses.set(valid.id, { ...valid });
      if (updatedParent) {
        store.expenses.set(updatedParent.id, { ...updatedParent });
      }
      store.smsDrafts.delete(smsMessageHash);
      return { ...valid };
    },

    async dismissSmsDraft(
      spaceOwnerUid: string,
      smsMessageHash: string,
    ): Promise<void> {
      const store = getSpace(spaceOwnerUid);
      store.smsDrafts.delete(smsMessageHash);
      if (!store.dismissedSmsHashes.includes(smsMessageHash)) {
        store.dismissedSmsHashes = [...store.dismissedSmsHashes, smsMessageHash].slice(
          -DISMISSED_SMS_MAX_HASHES,
        );
      }
    },

    async listDismissedSmsHashes(spaceOwnerUid: string): Promise<string[]> {
      return [...getSpace(spaceOwnerUid).dismissedSmsHashes];
    },

    async listCategories(spaceOwnerUid: string): Promise<ExpenseCategory[]> {
      return Array.from(getSpace(spaceOwnerUid).categories.values())
        .filter((item) => item.deletedAt === null)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((item) => ({ ...item }));
    },

    async upsertCategory(spaceOwnerUid: string, category: ExpenseCategory): Promise<ExpenseCategory> {
      const valid = validateOrThrow(expenseCategorySchema, category, 'category');
      getSpace(spaceOwnerUid).categories.set(valid.id, { ...valid });
      return { ...valid };
    },

    async listPaymentSources(spaceOwnerUid: string): Promise<PaymentSource[]> {
      return Array.from(getSpace(spaceOwnerUid).paymentSources.values())
        .filter((item) => item.deletedAt === null)
        .sort((a, b) => a.friendlyName.localeCompare(b.friendlyName))
        .map((item) => ({ ...item }));
    },

    async upsertPaymentSource(
      spaceOwnerUid: string,
      source: PaymentSource,
    ): Promise<PaymentSource> {
      const valid = validateOrThrow(paymentSourceSchema, source, 'payment source');
      getSpace(spaceOwnerUid).paymentSources.set(valid.id, { ...valid });
      return { ...valid };
    },

    async listMerchantAliases(spaceOwnerUid: string): Promise<MerchantAlias[]> {
      return Array.from(getSpace(spaceOwnerUid).aliases.values())
        .filter((item) => item.deletedAt === null)
        .sort((a, b) => b.usageCount - a.usageCount || a.alias.localeCompare(b.alias))
        .map((item) => ({ ...item }));
    },

    async upsertMerchantAlias(spaceOwnerUid: string, alias: MerchantAlias): Promise<MerchantAlias> {
      const valid = validateOrThrow(merchantAliasSchema, alias, 'merchant alias');
      getSpace(spaceOwnerUid).aliases.set(valid.normalizedAlias, { ...valid });
      return { ...valid };
    },

    async removeMerchantAlias(
      spaceOwnerUid: string,
      normalizedAlias: string,
      updatedAt: string,
    ): Promise<void> {
      const store = getSpace(spaceOwnerUid);
      const existing = store.aliases.get(normalizedAlias);
      if (!existing) {
        throw new RepositoryError('not_found', 'Merchant alias not found.');
      }
      store.aliases.set(normalizedAlias, { ...existing, deletedAt: updatedAt, updatedAt });
    },

    async getBudgetConfig(spaceOwnerUid: string): Promise<BudgetConfig | null> {
      const found = getSpace(spaceOwnerUid).budgets;
      return found && found.deletedAt === null ? { ...found, categoryLimits: { ...found.categoryLimits } } : null;
    },

    async saveBudgetConfig(spaceOwnerUid: string, config: BudgetConfig): Promise<BudgetConfig> {
      const valid = validateOrThrow(budgetConfigSchema, { ...config, id: 'budgets' }, 'budget config');
      getSpace(spaceOwnerUid).budgets = {
        ...valid,
        categoryLimits: { ...valid.categoryLimits },
      };
      return { ...valid, categoryLimits: { ...valid.categoryLimits } };
    },

    async listAllocationBuckets(spaceOwnerUid: string): Promise<AllocationBucket[]> {
      return Array.from(getSpace(spaceOwnerUid).allocationBuckets.values())
        .filter((item) => item.deletedAt === null)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map((item) => ({ ...item }));
    },

    async upsertAllocationBucket(
      spaceOwnerUid: string,
      bucket: AllocationBucket,
    ): Promise<AllocationBucket> {
      const valid = validateOrThrow(allocationBucketSchema, bucket, 'allocation bucket');
      getSpace(spaceOwnerUid).allocationBuckets.set(valid.id, { ...valid });
      return { ...valid };
    },

    async listAllocationEntries(
      spaceOwnerUid: string,
      filter: AllocationEntryListFilter = {},
    ): Promise<AllocationEntry[]> {
      if (filter.monthKey && !MONTH_KEY_REGEX.test(filter.monthKey)) {
        throw new RepositoryError('validation', 'Month key must be YYYY-MM.');
      }
      return Array.from(getSpace(spaceOwnerUid).allocationEntries.values())
        .filter((item) => {
          if (!filter.includeDeleted && item.deletedAt !== null) {
            return false;
          }
          if (filter.monthKey && item.monthKey !== filter.monthKey) {
            return false;
          }
          if (filter.bucketId && item.bucketId !== filter.bucketId) {
            return false;
          }
          return true;
        })
        .sort(compareAllocationEntriesDesc)
        .map((item) => ({ ...item }));
    },

    async upsertAllocationEntry(
      spaceOwnerUid: string,
      entry: AllocationEntry,
    ): Promise<AllocationEntry> {
      const valid = validateManualSingleAllocationEntry(entry);
      const store = getSpace(spaceOwnerUid);
      const saved = preserveExistingBaseAudit(valid, store.allocationEntries.get(valid.id));
      store.allocationEntries.set(saved.id, { ...saved });
      return { ...saved };
    },

    async removeAllocationEntry(
      spaceOwnerUid: string,
      id: string,
      updatedAt: string,
    ): Promise<void> {
      const store = getSpace(spaceOwnerUid);
      const existing = store.allocationEntries.get(id);
      if (!existing) {
        throw new RepositoryError('not_found', 'Allocation entry not found.');
      }
      if (isPairedAllocationEntryKind(existing.entryKind)) {
        throw new RepositoryError(
          'validation',
          'Paired transfer entries must be removed with removeAllocationTransferPair.',
        );
      }
      store.allocationEntries.set(id, { ...existing, deletedAt: updatedAt, updatedAt });
    },

    async saveAllocationTransferPair(
      spaceOwnerUid: string,
      outEntry: AllocationEntry,
      inEntry: AllocationEntry,
    ): Promise<{ out: AllocationEntry; in: AllocationEntry }> {
      const { out: outValid, in: inValid } = validateTransferPair(outEntry, inEntry);
      const store = getSpace(spaceOwnerUid);
      const outSaved = preserveExistingBaseAudit(
        outValid,
        store.allocationEntries.get(outValid.id),
      );
      const inSaved = preserveExistingBaseAudit(inValid, store.allocationEntries.get(inValid.id));
      store.allocationEntries.set(outSaved.id, { ...outSaved });
      store.allocationEntries.set(inSaved.id, { ...inSaved });
      return { out: { ...outSaved }, in: { ...inSaved } };
    },

    async removeAllocationTransferPair(
      spaceOwnerUid: string,
      outId: string,
      inId: string,
      updatedAt: string,
    ): Promise<void> {
      const store = getSpace(spaceOwnerUid);
      if (outId === inId) {
        throw new RepositoryError('validation', 'Transfer legs must have distinct entry IDs.');
      }
      const outExisting = store.allocationEntries.get(outId);
      const inExisting = store.allocationEntries.get(inId);
      if (!outExisting || !inExisting) {
        throw new RepositoryError('not_found', 'Transfer leg not found.');
      }
      if (
        !outExisting.transferGroupId ||
        outExisting.transferGroupId !== inExisting.transferGroupId
      ) {
        throw new RepositoryError(
          'validation',
          'Transfer legs must belong to the same transferGroupId.',
        );
      }
      store.allocationEntries.set(outId, { ...outExisting, deletedAt: updatedAt, updatedAt });
      store.allocationEntries.set(inId, { ...inExisting, deletedAt: updatedAt, updatedAt });
    },

    async getMonthlySnapshot(
      spaceOwnerUid: string,
      monthKey: string,
    ): Promise<MonthlyBalanceSnapshot | null> {
      if (!MONTH_KEY_REGEX.test(monthKey)) {
        throw new RepositoryError('validation', 'Month key must be YYYY-MM.');
      }
      const found = getSpace(spaceOwnerUid).monthlySnapshots.get(monthKey);
      return found && found.deletedAt === null ? cloneSnapshot(found) : null;
    },

    async listMonthlySnapshots(spaceOwnerUid: string): Promise<MonthlyBalanceSnapshot[]> {
      return Array.from(getSpace(spaceOwnerUid).monthlySnapshots.values())
        .filter((item) => item.deletedAt === null)
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
        .map(cloneSnapshot);
    },

    async saveMonthlySnapshot(
      spaceOwnerUid: string,
      snapshot: MonthlyBalanceSnapshot,
    ): Promise<MonthlyBalanceSnapshot> {
      const valid = validateOrThrow(monthlyBalanceSnapshotSchema, snapshot, 'monthly snapshot');
      getSpace(spaceOwnerUid).monthlySnapshots.set(valid.monthKey, cloneSnapshot(valid));
      return cloneSnapshot(valid);
    },

    async closeMonthAndCarryForward(
      spaceOwnerUid: string,
      currentMonthSnapshot: MonthlyBalanceSnapshot,
      nextMonthSnapshot: MonthlyBalanceSnapshot,
      options?: CloseMonthCarryForwardOptions,
    ): Promise<{ current: MonthlyBalanceSnapshot; next: MonthlyBalanceSnapshot }> {
      const current = validateOrThrow(
        monthlyBalanceSnapshotSchema,
        currentMonthSnapshot,
        'current month snapshot',
      );
      const next = validateOrThrow(
        monthlyBalanceSnapshotSchema,
        nextMonthSnapshot,
        'next month snapshot',
      );
      if (current.closedAt === null || current.closedByUid === null) {
        throw new RepositoryError(
          'validation',
          'Current month snapshot must include closedAt and closedByUid.',
        );
      }
      if (next.monthKey !== getNextMonthKey(current.monthKey)) {
        throw new RepositoryError(
          'validation',
          'Next month snapshot must immediately follow current month.',
        );
      }
      const upsertEntries = options?.upsertEntries
        ? validateCloseMonthEntries(current.monthKey, options.upsertEntries)
        : [];
      const store = getSpace(spaceOwnerUid);
      const persistedUpserts = upsertEntries.map((entry) =>
        preserveExistingBaseAudit(entry, store.allocationEntries.get(entry.id)),
      );
      const upsertIdSet = new Set(persistedUpserts.map((e) => e.id));
      const obsoleteIds = Array.from(new Set(options?.obsoleteEntryIds ?? [])).filter(
        (id) => !upsertIdSet.has(id),
      );

      store.monthlySnapshots.set(current.monthKey, cloneSnapshot(current));
      store.monthlySnapshots.set(next.monthKey, cloneSnapshot(next));
      for (const entry of persistedUpserts) {
        store.allocationEntries.set(entry.id, { ...entry });
      }
      for (const obsoleteId of obsoleteIds) {
        const existing = store.allocationEntries.get(obsoleteId);
        if (existing && existing.deletedAt === null) {
          store.allocationEntries.set(obsoleteId, {
            ...existing,
            deletedAt: current.updatedAt,
            updatedAt: current.updatedAt,
          });
        }
      }
      return { current: cloneSnapshot(current), next: cloneSnapshot(next) };
    },
  };
}
