import { RepositoryError } from '@/core/domain';

import {
  type BudgetConfig,
  budgetConfigSchema,
  DISMISSED_SMS_MAX_HASHES,
  type Expense,
  type ExpenseCategory,
  expenseCategorySchema,
  expenseSchema,
  type MerchantAlias,
  merchantAliasSchema,
  type PaymentSource,
  paymentSourceSchema,
  type SmsDraft,
  smsDraftSchema,
} from '../domain';

import type { ExpenseListFilter, ExpensesRepository } from './expensesRepository';

interface SpaceStore {
  expenses: Map<string, Expense>;
  smsDrafts: Map<string, SmsDraft>;
  dismissedSmsHashes: string[];
  categories: Map<string, ExpenseCategory>;
  paymentSources: Map<string, PaymentSource>;
  aliases: Map<string, MerchantAlias>;
  budgets: BudgetConfig | null;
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
      };
      spaces.set(uid, store);
    }
    return store;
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
        .sort((a, b) => {
          const cmp = b.transactionDate.localeCompare(a.transactionDate);
          return cmp !== 0 ? cmp : b.createdAt.localeCompare(a.createdAt);
        })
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
      getSpace(spaceOwnerUid).expenses.set(valid.id, { ...valid });
      return { ...valid };
    },

    async updateExpense(spaceOwnerUid: string, input: Expense): Promise<Expense> {
      const valid = validateOrThrow(expenseSchema, input, 'expense');
      const store = getSpace(spaceOwnerUid);
      if (!store.expenses.has(valid.id)) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }
      store.expenses.set(valid.id, { ...valid });
      return { ...valid };
    },

    async removeExpense(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void> {
      const store = getSpace(spaceOwnerUid);
      const existing = store.expenses.get(id);
      if (!existing) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }
      store.expenses.set(id, { ...existing, deletedAt: updatedAt, updatedAt });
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
      store.expenses.set(valid.id, { ...valid });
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
  };
}
